<script setup lang="ts">
// The nest in the summary tab: the issue keys, files and links of the last 7 days from every chat and meeting, newest first;
// a click opens the thing as Teams' links open, an issue in Jira. Text only, never HTML.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { invoke, errorText } from '../shared/bridge';
import { t, locale } from '../shared/i18n';
import type { JiraIssue, NestItem } from '../../src/shared/drafts';

const props = defineProps<{ jiraUrl: string }>();
const GROUPS = [['task', 'nest.tasks'], ['file', 'nest.files'], ['link', 'nest.links']] as const;
const items = ref<NestItem[] | null>(null), loading = ref(true), status = ref(t('nest.reading')), error = ref(false);
const issues = ref<Record<string, JiraIssue | undefined>>({}), copyLabel = ref(t('summary.copy'));
const say = (text: string, bad = false) => { status.value = text; error.value = bad; loading.value = false; };

// the arrow keys in the closed picker pick each item they pass: the read starts after a pause, and one that comes back
// after the nest is gone is dropped
let timer: ReturnType<typeof setTimeout> | undefined, gone = false;
onMounted(() => { timer = setTimeout(read, 300); });
onBeforeUnmount(() => { gone = true; clearTimeout(timer); });
async function read() {
  try {
    const got = await invoke('summary:nest');
    if (gone) return;
    items.value = got;
    if (!got) return say(t('nest.noData'), true);
    say(t(got.length ? 'nest.hint' : 'nest.empty'));
    if (props.jiraUrl) for (const i of got.filter(x => x.kind === 'task')) // the cards' cache answers repeats
      invoke('jira:issue', i.label).then(r => { issues.value[i.label] = r; }, () => {});
  } catch (e) { if (!gone) say(errorText(e), true); }
}

const label = (i: NestItem) => {
  const j = i.kind === 'task' ? issues.value[i.label] : undefined;
  return `${j && 'summary' in j && j.summary ? `${i.label} · ${j.status} · ${j.summary}` : i.label}${i.n > 1 ? ` ×${i.n}` : ''}`;
};
const date = (at: number) => new Date(at).toLocaleString(locale(), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
// who, unless the chat's name says it: a one-on-one's person, the self-chat «Марко (ви)» (2026-12-16: the name twice in a line)
const under = (i: NestItem) => `${i.chat} · ${date(i.at)}${i.author === i.chat || (i.mine && i.chat.startsWith(`${i.author} (`)) ? '' : ` · ${i.mine ? t('nest.you') : i.author}`}`;
const groups = computed(() => GROUPS.map(([kind, name]) => ({ name: t(name), list: (items.value ?? []).filter(i => i.kind === kind) })).filter(g => g.list.length));
const canOpen = (i: NestItem) => !!i.url || (i.kind === 'task' && !!props.jiraUrl);
const open = (i: NestItem) => (i.kind === 'task' && props.jiraUrl ? invoke('open:jira', i.label) : invoke('open:link', i.url));

async function copy() {
  await navigator.clipboard.writeText(groups.value.map(g => [g.name, ...g.list.map(i =>
    `• ${label(i)}${i.url && i.url !== i.label ? ` ${i.url}` : ''} — ${under(i)}`)].join('\n')).join('\n\n'));
  copyLabel.value = t('summary.copied'); setTimeout(() => { copyLabel.value = t('summary.copy'); }, 1500);
}
</script>

<template>
  <div class="statusline"><span class="spin" :hidden="!loading"></span><span id="status" :class="{ error }">{{ status }}</span></div>
  <div id="nest"><section v-for="g in groups" :key="g.name"><h3>{{ g.name }}</h3>
    <button v-for="i in g.list" :key="`${i.kind}|${i.label}|${i.url}`" type="button" class="item" :title="i.url || undefined" :disabled="!canOpen(i)" @click="open(i)">
      <span class="what">{{ label(i) }}</span><span class="where">{{ under(i) }}</span>
    </button>
  </section></div>
  <div class="row"><button id="copy" :hidden="!groups.length" @click="copy">{{ copyLabel }}</button></div>
</template>
