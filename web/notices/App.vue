<script setup lang="ts">
// The bell's list (src/notices.ts): what came in the last 7 days, newest first under its day; a click opens the letter, the chat
// or the meeting. The app sends the lines without their links and gets an id back.
import { computed, ref } from 'vue';
import type { Notice } from '../../src/shared/notices';
import { invoke, on } from '../shared/bridge';
import { dayLabel, dayOf, hm } from '../shared/day';
import { t } from '../shared/i18n';
import PanelHead from '../shared/PanelHead.vue';

const magpie = new URLSearchParams(location.search).get('magpie');
const list = ref<Notice[]>();
const mail = ref(false); // a mailbox is connected: the foot opens it whole
const load = async () => { [list.value, mail.value] = await Promise.all([invoke('notices:get'), invoke('mail:login').then(Boolean)]); };
on('notices', load);
void load();
const days = computed(() => {
  const by: Notice[][] = [];
  for (const n of list.value ?? []) { if (by.length && dayOf(by.at(-1)![0]!.at) === dayOf(n.at)) by.at(-1)!.push(n); else by.push([n]); }
  return by;
});
const clear = () => { list.value = []; void invoke('notices:clear'); };
const label = (n: Notice) => (n.fresh ? `${t('notices.new')}: ${[n.title, n.text, hm(n.at)].filter(Boolean).join(', ')}` : undefined);
</script>

<template>
  <PanelHead tab="notices" />
  <p class="hint">{{ t('notices.hint') }}</p>
  <div class="scroll">
    <p v-if="list && !list.length" class="empty"><img v-if="magpie" class="magpie" :src="magpie" alt="">{{ t('notices.empty') }}</p>
    <section v-for="day in days" :key="dayOf(day[0]!.at)">
      <h2 class="day">{{ dayLabel(day[0]!.at) }}</h2>
      <component :is="n.opens ? 'button' : 'div'" v-for="n in day" :key="n.id" :class="['line', { fresh: n.fresh }]" :aria-label="label(n)" @click="n.opens && invoke('notices:open', n.id)">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <template v-if="n.kind === 'letter'"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3.5 6.5 12 13l8.5-6.5" /></template>
          <template v-else-if="n.kind === 'meeting'"><rect x="3.5" y="5" width="17" height="15" rx="2" /><path d="M3.5 10h17M8 3v4M16 3v4" /></template>
          <path v-else-if="n.kind === 'call'" d="M6.5 4 9 9l-2 1.6a12 12 0 0 0 6.4 6.4L15 15l5 2.5c0 1.6-1 2.5-2.5 2.5C10.5 20 4 13.5 4 6.5 4 5 4.9 4 6.5 4z" />
          <path v-else d="M4 5h16v11H10l-4 3.5V16H4z" />
        </svg>
        <span class="row"><span class="who">{{ n.title }}</span><time>{{ hm(n.at) }}</time></span>
        <span v-if="n.text" class="what">{{ n.text }}</span>
      </component>
    </section>
  </div>
  <footer v-if="list && (list.length || mail)" class="foot">
    <span>{{ t('notices.days') }}</span><button v-if="mail" @click="invoke('mail:open')">{{ t('mail.openBox') }}</button><button v-if="list.length" @click="clear">{{ t('notices.clear') }}</button>
  </footer>
</template>

<style>
/* The bell's list, on the right of the Teams page: its line on the left, its head (PanelHead.vue) on top */
html, body { height: 100%; }
body { margin: 0; display: flex; flex-direction: column; background: var(--bg); color: var(--fg); font: 14px/1.4 "Segoe UI", system-ui, sans-serif; border-left: 1px solid var(--line); box-sizing: border-box; }
.hint { color: var(--muted); font-size: 12px; margin: 8px 14px; }
.scroll { flex: 1; overflow-y: auto; padding: 0 6px 6px; scrollbar-width: thin; }
.empty { color: var(--muted); text-align: center; margin: 40px 20px; }
.day { color: var(--muted); font-size: 12px; font-weight: 600; margin: 10px 8px 4px; }
.line { display: block; width: 100%; box-sizing: border-box; position: relative; padding: 7px 8px 8px 38px; border: 0; border-radius: 6px; background: none; color: var(--muted); font: inherit; text-align: left; }
button.line { cursor: pointer; }
button.line:hover { background: var(--chip); }
.line svg { position: absolute; left: 10px; top: 9px; width: 18px; height: 18px; fill: none; stroke: var(--muted); stroke-width: 1.6; stroke-linejoin: round; stroke-linecap: round; }
.row { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
.row time { flex: none; font-size: 12px; }
.who, .what { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.what { display: block; font-size: 13px; }
.line.fresh { color: var(--fg); } /* came since the list was last looked at */
.line.fresh .who { font-weight: 600; }
.line.fresh time { color: var(--muted); }
.line.fresh svg { stroke: var(--accent); }
.foot { flex: none; display: flex; gap: 16px; border-top: 1px solid var(--line); padding: 8px 14px; color: var(--muted); font-size: 12px; }
.foot span { flex: 1; }
.foot button { border: 0; padding: 0; background: none; color: var(--accent); font: inherit; cursor: pointer; }
.foot button:hover { text-decoration: underline; }
</style>
