<script setup lang="ts">
// One card of "Replies": the message, Jira's issues in it, the AI's variants, quick replies, the field and the buttons.
// Message texts come from Teams and the AI: text only, never HTML.
// The field is the user's: the app's text replaces only its own older one, never what the user typed or picked, and not
// while the AI is at a new one — checked on every refresh (a refresh brings a new d). What the user types waits in the app
// too (draft:keep): the chat's next message, or the panel closed, does not lose it.
import { computed, nextTick, ref, watch } from 'vue';
import { invoke, errorText } from '../shared/bridge';
import { t, locale } from '../shared/i18n';
import Sending from '../shared/Sending.vue';
import { fileName, fileSize } from '../../src/shared/files';
import type { Card, JiraIssue } from '../../src/shared/drafts';

const props = defineProps<{ d: Card; ready: boolean; aiOff: boolean; phrases: string[]; jiraUrl: string }>();
const n = props.d.n;
const LATER = [['', 'drafts.later'], ['30', 'drafts.later30'], ['60', 'drafts.later60'], ['180', 'drafts.later180'], ['-1', 'drafts.laterTomorrow']] as const;

const field = ref<HTMLTextAreaElement>();
const text = ref(''), later = ref(''), quote = ref(!!props.d.quote), sending = ref(false);
const err = ref(''), errOk = ref(false); // errOk: a result, not an error («Open in AI chat» done)
const held = computed(() => [t('drafts.laterNew'), t('drafts.textNew'), t('drafts.quoteNew')].includes(err.value)); // Send held for new messages (src/later.ts), a changed text or a newer message to quote: a look, not a failure
let placed = '', keep: ReturnType<typeof setTimeout> | undefined; // placed: the text the app last put in the field
watch(() => props.d, d => {
  err.value = d.error || '';
  if (d.text && !d.busy && (!text.value || text.value === placed)) text.value = placed = d.text;
}, { immediate: true });
// locked while it goes, as the app says (a panel opened meanwhile too): that takes the focus, a failed send gives it back to the field
let typing = false;
watch(() => props.d.sending, on => {
  if (on) typing = document.activeElement === field.value;
  else if (typing) void nextTick(() => { if (document.activeElement === document.body) field.value?.focus(); });
});

const answersNoOne = computed(() => props.d.kind === 'improve' || props.d.kind === 'nudge'); // "Improve my text"; a nudge follows the user's own question
// an agent's question to a colleague (MCP ask_colleague): nothing that answers the chat — no variants, ✨, 😊, quote, quick replies, ↗
const asks = computed(() => !!props.d.ask);
// an agent's reply into a channel post's thread (src/channelPost.ts): no chat to quote, react to or ask variants for either
const noChat = computed(() => asks.value || !!props.d.post);
// where it goes: the chat itself, on an agent's card its kind too; what the agent says of its reply stands apart, never in its place
const goes = computed(() => props.d.to ?? (props.d.from === 'ai' ? props.d.title : props.d.note));
const noted = computed(() => (props.d.from !== 'ai' || !props.d.note || [goes.value, props.d.title].includes(props.d.note) ? '' : asks.value ? props.d.note : t('agent.note', { note: props.d.note })));
const quick = computed(() => (answersNoOne.value || noChat.value ? [] : props.phrases));
// an agent's reply into a one-on-one: sent, the agent may write there by itself till midnight (src/autoSend.ts)
const allowable = computed(() => props.d.from === 'ai' && !!props.d.direct && !!props.d.agent && !asks.value && !props.d.files); // never with files

// issue keys in the message or the variants open in Jira, with their name and status from Jira as the user; the same keys:
// Jira is not asked again (a sign-in asked for: asked again after it)
const keys = computed(() => (props.jiraUrl ? [...new Set([props.d.last, ...(props.d.variants ?? [])].join(' ').match(/\b[A-Z][A-Z0-9]{1,9}-\d{1,6}\b/g) ?? [])] : []));
const issues = ref<Record<string, JiraIssue | undefined>>({});
let asked = '';
watch([() => props.d, keys], () => {
  if (asked === keys.value.join()) return;
  asked = keys.value.join(); issues.value = {};
  for (const k of keys.value) invoke('jira:issue', k).then(i => { issues.value[k] = i; if (i && 'login' in i) asked = ''; }, () => {});
}, { immediate: true });
const found = (k: string) => { const i = issues.value[k]; return i && 'summary' in i && i.summary ? i : undefined; };
const login = (k: string) => { const i = issues.value[k]; return !!i && 'login' in i; };
const issueText = (k: string) => { const i = found(k); return i ? `${k} · ${i.status} · ${i.summary} ↗` : login(k) ? `${k} · ${t('jira.login')} ↗` : `${k} ↗`; };
const issueTitle = (k: string) => { const i = found(k); return i && `${k} · ${i.status}\n${i.summary}`; };
const openIssue = (k: string) => void (login(k) ? invoke('jira:login') : invoke('open:jira', k));

const quotedAt = computed(() => new Date(Number(props.d.quote?.id)).toLocaleString(locale(), { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }));

const keepNow = () => { clearTimeout(keep); keep = undefined; void invoke('draft:keep', n, text.value); };
// at the first key, then as the typing stops: an answer about to go by itself (takes.ts) is the user's from the first one
const typed = () => { if (!keep) keepNow(); clearTimeout(keep); keep = setTimeout(keepNow, 600); };
// copied or cut (the keys, the menu): put by the app with its table built, as Send would — the field itself gives the bars alone
const copied = (e: ClipboardEvent) => {
  const f = field.value!, part = f.value.slice(f.selectionStart, f.selectionEnd);
  if (!part) return;
  e.preventDefault(); void invoke('draft:copy', part);
  if (e.type === 'cut') document.execCommand('delete'); // Ctrl+Z brings it back
};
const pick = (v: string) => { text.value = v; field.value?.focus(); };
function suggest() {
  clearTimeout(keep);
  // kept: what is typed went to the app already (draft:keep), so it is the card's text now and still the user's own;
  // text of the user's own in the field is what the reply must say: the AI writes the variants after it
  const mine = text.value.trim(), d = props.d, hint = mine && (d.kept || mine !== d.text) && !(d.variants ?? []).includes(mine) ? mine : '';
  if (hint) text.value = '';
  void invoke('draft:suggest', n, hint);
}
// after a failure the buttons wait a moment: a double click would answer what the card has just said (a changed file) unread
async function act(fn: () => Promise<unknown>) {
  sending.value = true;
  try { await fn(); } catch (e) { err.value = errorText(e); setTimeout(() => { sending.value = false; }, 700); }
}
// typed a moment ago: kept first, or the app's older text comes back into the field with its next refresh
const send = (allow = false) => { if (keep) keepNow(); void act(() => invoke('draft:send', n, text.value, quote.value, allow, props.d.files?.map(f => ({ ...f })))); }; // the files it shows, plain copies
const enter = (e: KeyboardEvent) => { if (e.shiftKey) return; e.preventDefault(); if (!sending.value && !e.repeat) send(); }; // as in Teams: Shift+Enter is a new line
const handoff = () => invoke('draft:handoff', n).then(() => { err.value = t('summary.handoffDone'); errOk.value = true; }, e => { err.value = errorText(e); errOk.value = false; });
const snooze = () => { if (later.value) void invoke('draft:snooze', n, Number(later.value)); }; // the card leaves and comes back as a notification
</script>

<template>
  <article :class="{ whole: d.from === 'ai' }"><div class="all" :inert="d.sending">
    <div class="note"><span>{{ goes }}</span><span class="links">
      <select class="later" v-model="later" :aria-label="t('drafts.later')" :hidden="d.kind === 'improve'" @change="snooze"><option v-for="[v, k] in LATER" :key="v" :value="v">{{ t(k) }}</option></select>
      <button class="link" :title="t('summary.handoffTip')" :hidden="aiOff || noChat" @click="handoff">{{ t('summary.handoff') }}</button>
      <button class="link" @click="invoke('draft:open', n)">{{ t('act.openChat') }}</button>
    </span></div>
    <div class="aside" v-if="d.alike">{{ d.alike }}</div>
    <div class="aside" v-if="noted">{{ noted }}</div>
    <!-- what was written after the agent got the chat or the post (src/later.ts), before its reply goes -->
    <div class="newer" v-if="d.later?.length"><b>{{ t(d.post ? 'drafts.laterThread' : 'drafts.laterChat') }}</b>
      <p v-for="(m, i) in d.later" :key="i"><span class="who">{{ m.mine ? t('nest.you') : m.who }}:</span> {{ m.text }}</p></div>
    <blockquote :hidden="!d.last">{{ d.last }}</blockquote>
    <!-- an answer Soroka prepared by itself: what it looked at, who answered already; for the user, never sent -->
    <div class="aside" v-for="l in d.took" :key="l">{{ l }}</div>
    <div class="jira"><button v-for="k in keys" :key="k" :title="issueTitle(k)" @click="openIssue(k)">{{ issueText(k) }}</button></div>
    <div class="variants"><button v-for="v in noChat ? [] : d.variants ?? []" :key="v" :class="{ on: text === v }" @click="pick(v)">{{ v }}</button></div>
    <div class="quick"><button v-for="q in quick" :key="q" @click="pick(q)">{{ q }}</button></div>
    <div class="busy" :hidden="!d.busy"><span class="spin"></span>{{ t('drafts.busy') }}</div>
    <!-- what goes along with an agent's reply: the whole path, as the user must see what leaves the computer -->
    <ul class="files" v-if="d.files"><li v-for="f in d.files" :key="f.path">📎 <b>{{ fileName(f.path) }}</b> · {{ fileSize(f.size, locale()) }}<span>{{ f.path }}</span></li></ul>
    <!-- the message an agent's reply quotes, as over Teams' own compose box; taken off by ✕, the checkbox under the field brings it back -->
    <div class="quoted" v-if="d.quote && quote"><b>{{ d.quote.who }}</b><time>{{ quotedAt }}</time><button :disabled="sending" :title="t('drafts.quoteOff')" :aria-label="t('drafts.quoteOff')" @click="quote = false">✕</button><p>{{ d.quote.text }}</p></div>
    <textarea ref="field" v-model="text" :placeholder="t(noChat ? 'drafts.placeholderPost' : 'drafts.placeholder')" @input="typed" @keydown.enter="enter" @copy="copied" @cut="copied"></textarea>
    <label class="quote" :hidden="answersNoOne || noChat || (d.quote ? quote : !!d.files)"><input type="checkbox" v-model="quote">{{ t('drafts.quote') }}</label>
    <div :class="['err', { ok: errOk, warn: held }]">{{ err }}</div>
    <footer>
      <button class="suggest" :hidden="aiOff || noChat" :disabled="!!d.busy || !ready" :title="ready ? '' : t('ai.needed')" @click="suggest">{{ t(d.variants?.length ? 'drafts.more' : 'drafts.suggest') }}</button>
      <button class="react" :title="t('drafts.reactTip')" :hidden="answersNoOne || noChat" @click="invoke('react:open', n)">😊</button>
      <span class="decide"><button class="reject" :disabled="sending" @click="act(() => invoke('draft:reject', n))">{{ t('drafts.reject') }}</button>
        <!-- no answer in the code: the question goes to the agent, unless the user writes one here -->
        <button v-if="d.take && !text.trim()" class="send" :disabled="sending" @click="act(() => invoke('draft:agent', n, 'q'))">{{ t('card.agent') }}</button>
        <button v-else class="send" :disabled="sending" @click="send()">{{ t('drafts.send') }}</button></span>
    </footer>
    <div class="allow" v-if="allowable"><button class="link" :disabled="sending" :title="t('drafts.allowTip', { project: d.project ?? '' })" @click="send(true)">{{ t('drafts.allow') }}</button></div>
  </div><Sending v-if="d.sending" /></article>
</template>
