<script setup lang="ts">
// The panel's "Summary" tab: a chat (or today's, the unread, several ticked) and a period; the AI's summary or the one
// without AI, a question about it, AI chat and the agent. The summary is text about Teams messages: text only, never HTML.
// One component: every part follows the same run (what is disabled, what the buttons say), so it stays in one place.
import { computed, nextTick, ref, watch } from 'vue';
import { invoke, errorText } from '../shared/bridge';
import { t, plural, locale } from '../shared/i18n';
import PanelHead from '../shared/PanelHead.vue';
import Nest from './Nest.vue';
import { preset } from './preset';
import type { ChatItem, Summary, SummaryAsk, Talk } from '../../src/shared/drafts';

const props = defineProps<{ jiraUrl: string; summaryBackground: boolean }>();
const magpie = new URLSearchParams(location.search).get('magpie') ?? undefined; // the empty screen's picture, from main
type Choice = Pick<ChatItem, 'id' | 'title'>;
const DIGEST = { id: '*', title: t('summary.digest') }; // every chat with a message today
const MISSED = { id: '!', title: t('summary.missed') }; // the unread chats, each since the user's last message
const SEVERAL = { id: '+', title: t('summary.several') }; // the chats ticked below
const NEST = { id: '#', title: t('summary.nest') }; // the links, files and issues of the week (Nest.vue)
const PERIODS = ['d0', 'd1', 'd7', 'd30', 'n20', 'n50', 'n100', 'me', 'q'];
const stored = () => { try { return localStorage.getItem('period') || 'd7'; } catch { return 'd7'; } }; // storage unavailable: the default

const list = ref<ChatItem[]>([]), chats = ref<Choice[]>([]), chat = ref(''), period = ref(stored()), ticked = ref<string[]>([]);
const running = ref(false), mine = ref<'go' | 'plain' | null>(null), spin = ref(false);
// talk: the questions asked about this chat and period, and the answers; a follow-up goes with them. Another chat, another
// period or a summary starts it over.
const talk = ref<Talk[]>([]), talkShown = ref(false), outText = ref(''), outEl = ref<HTMLElement>();
const status = ref(t('summary.hint')), statusError = ref(false), jiraText = ref(''), copyShown = ref(false), agentHot = ref(false);
const ready = ref(true), aiOff = ref(false), agentsFound = ref(false), agentBusy = ref(false), handoffBusy = ref(false);
const question = ref(''), copyLabel = ref(t('summary.copy'));
const calm = ref(false); // nothing missed, nothing today: the magpie on watch over the result
// «дивитись код»: the question goes to Claude Code with the project's code (not remembered between openings); resume: the
// session of the last code answer, for «Продовжити в Claude»
const code = ref(false), codeOk = ref(false), resume = ref('');

const plainTalk = () => talk.value.map(({ q, a }) => ({ q, a })); // to the app: plain objects, not Vue's
const say = (text: string, error = false) => { status.value = text; statusError.value = error; };
const setOut = (text: string, nothing = false) => { outText.value = text; talkShown.value = false; calm.value = nothing; };
const showTalk = () => { talkShown.value = true; calm.value = false; void nextTick(() => { if (outEl.value) outEl.value.scrollTop = outEl.value.scrollHeight; }); };
// Issue keys in the summary open in Jira (only when its address is set)
const jiraKeys = computed(() => (props.jiraUrl ? [...new Set(jiraText.value.match(/\b[A-Z][A-Z0-9]{1,9}-\d{1,6}\b/g) ?? [])] : []));
// several chats at once: today's and the unread ones have their own period; the ticked ones show their list
const goDisabled = computed(() => (running.value ? mine.value !== 'go' : !ready.value));
const askDisabled = computed(() => running.value || goDisabled.value);
const agentHidden = computed(() => aiOff.value || !agentsFound.value || chat.value.length < 2); // one chat only
const codeShown = computed(() => codeOk.value && ready.value && chat.value.length > 1); // one chat, as the agent

const picked = () => list.value.filter(c => ticked.value.includes(c.id)).map(({ id, title }) => ({ id, title }));
function tick(e: Event, id: string) { // the app reads at most 10
  const box = e.target as HTMLInputElement;
  if (!box.checked) ticked.value = ticked.value.filter(x => x !== id);
  else if (ticked.value.length >= 10) box.checked = false;
  else ticked.value = [...ticked.value, id];
}

void invoke('chats:list').then(l => {
  list.value = l; chats.value = [DIGEST, MISSED, SEVERAL, NEST, ...l];
  chat.value = l.length ? l[0].id : '*';
  if (!apply()) void showLast();
});
watch(preset, apply);
// another chat: the user's own period again, not "by question" a card's question left
const chatChanged = () => { talk.value = []; resume.value = ''; period.value = stored(); void showLast(); };
const periodChanged = () => {
  if (talk.value.length) { talk.value = []; resume.value = ''; setOut(''); }
  try { localStorage.setItem('period', period.value); } catch { /* not remembered */ }
};
// The last summary of the picked chat, kept by the app: one that finished while the window was out of sight is not lost
async function showLast() {
  const c = chats.value.find(x => x.id === chat.value);
  const r = c && c.id !== '+' ? await invoke('summary:last', c.id) : undefined;
  if (running.value || c?.id !== chat.value) return; // a run started, or another chat was picked meanwhile
  if (!r) { setOut(''); jiraText.value = ''; copyShown.value = false; agentHot.value = false; say(t(c?.id === '!' ? 'summary.missedHint' : 'summary.hint')); return; }
  show(r, c);
  const at = new Date(r.at).toLocaleString(locale(), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  say(`${t('summary.lastAt', { time: at })} ${status.value}`);
}
// Opened for a chat: pick it; the user chooses the period and starts. With a result: one made already (the daily digest, or a
// summary that went on after its window was closed). A card's question: its period and the talk so far.
function apply() {
  if (!preset.value || !chats.value.length) return false;
  if (running.value) return true; // a run is on screen: the preset waits for it to end (run's finally)
  const p = preset.value; preset.value = null;
  if (p.chatId) chat.value = p.chatId;
  if (p.period) period.value = p.period; // by question, not remembered as the user's choice
  talk.value = p.history ?? [];
  resume.value = p.resume ?? '';
  if (p.result) show(p.result, chats.value.find(c => c.id === p.chatId) ?? DIGEST);
  else if (talk.value.length) { showTalk(); say(t('summary.talkHead')); copyShown.value = true; }
  else void showLast();
  return true;
}
function show(r: Summary, c: Choice, asked?: string) {
  if (asked) { talk.value.push({ q: asked, a: r.text }); showTalk(); resume.value = r.resume ?? ''; } else setOut(r.text, (c.id === '*' || c.id === '!') && !r.count);
  jiraText.value = r.text;
  say(asked ? t('summary.answer', { title: c.title })
    : c.id === '*' ? t('summary.digestDone', { n: r.count || '' }).replace(/:\s*$/, '')
    : c.id.length === 1 ? (r.count ? t('summary.chatsDone', { title: c.title.replace(/^★\s*|…$/g, ''), n: r.count }) : '')
    : r.count ? t('summary.done', { title: c.title, count: plural(r.count), from: r.from }) : t('summary.quoted', { title: c.title }));
  copyShown.value = !!r.text;
  agentHot.value = !!r.marks?.length;
}
// The picked chat, or the ticked ones under "Several chats" (their names make the title of the toast and the status line)
function target(): (Choice & { ask: SummaryAsk }) | undefined {
  const c = chats.value.find(x => x.id === chat.value);
  if (c?.id !== '+') return c && { id: c.id, title: c.title, ask: {} };
  const several = picked();
  if (!several.length) { say(t('summary.pickNone'), true); return; }
  return { id: c.id, title: several.map(x => x.title).join(', ').slice(0, 80), ask: { chats: several } };
}
// plain: the summary without AI (what waits for the user, issues, links, dates) instead of the AI's
async function run(asked?: string, plain = false) {
  const c = target();
  if (!c) return;
  mine.value = plain ? 'plain' : 'go'; spin.value = true; running.value = true; copyShown.value = false; jiraText.value = ''; // the one clicked turns into «Stop»
  if (!asked) { talk.value = []; resume.value = ''; setOut(''); } // a question adds to the talk on screen
  const coded = !!asked && code.value && codeShown.value;
  say(t(plain ? 'summary.reading' : coded ? 'summary.askingCode' : asked ? 'summary.asking' : 'summary.running', { title: c.title }) + (props.summaryBackground ? ` ${t('summary.canClose')}` : ''));
  try {
    show(await invoke('summary:run', c.id, c.title, period.value, { ...c.ask, question: asked, plain, history: asked ? plainTalk() : undefined, code: coded || undefined }), c, asked);
    if (asked) question.value = '';
  } catch (e) { say(errorText(e), true); }
  finally { running.value = false; spin.value = false; mine.value = null; void checkAi(); apply(); }
}
// Without AI the summary without AI is the main button, and the question and the AI's own summary go
async function checkAi() {
  const s = await invoke('status:get');
  aiOff.value = !!s.aiOff;
  codeOk.value = !s.aiOff && s.ai.some(a => a.id === 'claude' && a.ready);
  if (!running.value) ready.value = s.ready;
}
void checkAi();
void invoke('agents:list').then(l => { agentsFound.value = l.length > 0; });
addEventListener('focus', checkAi);
const go = (plain: boolean) => (running.value ? invoke('summary:stop') : run(undefined, plain));
// «Ask»: a question about the same chat and period instead of a summary
const ask = () => { const q = question.value.trim(); if (q && !running.value && !askDisabled.value) void run(q); };
// Without AI: the same request (with the question, if one is typed) goes to the clipboard and the AI chat site opens
async function handoff() {
  const c = target();
  if (!c) return;
  handoffBusy.value = spin.value = true; say(t('summary.reading', { title: c.title }));
  try { await invoke('summary:handoff', c.id, c.title, period.value, { ...c.ask, question: question.value.trim() || undefined }); say(t('summary.handoffDone')); }
  catch (e) { say(errorText(e), true); }
  finally { handoffBusy.value = spin.value = false; }
}
// "Look into it in the agent": this chat and period, with the talk so far, to the user's AI agent in the project folder
async function agent() {
  const c = target();
  if (!c || c.id.length < 2) return;
  agentBusy.value = spin.value = true; say(t('summary.reading', { title: c.title }));
  try { say(t('card.agentDone', { name: await invoke('summary:agent', c.id, c.title, period.value, { history: plainTalk(), question: question.value.trim() || undefined }) })); }
  catch (e) { say(errorText(e), true); }
  finally { agentBusy.value = spin.value = false; }
}
// «Продовжити в Claude»: the code answer's session in a terminal, in the project folder
async function carryOn() { try { await invoke('summary:resume', resume.value); } catch (e) { say(errorText(e), true); } }
// «Відповісти в чат»: the last answer about this one chat becomes reply variants in «Відповіді»
const replyShown = computed(() => talkShown.value && talk.value.length > 0 && chat.value.length > 1 && !aiOff.value);
const replyBusy = ref(false); // one run at a time: a second click would make a second card or a second AI run
async function reply() {
  if (replyBusy.value) return;
  const c = chats.value.find(x => x.id === chat.value), title = c?.title ?? '';
  replyBusy.value = spin.value = true; say(t('summary.replying', { title }));
  try { await invoke('summary:reply', chat.value, title, talk.value.at(-1)!.a); say(t('summary.answer', { title })); }
  catch (e) { say(errorText(e), true); }
  finally { replyBusy.value = spin.value = false; }
}
async function copy() {
  await navigator.clipboard.writeText(talk.value.length ? talk.value.map(x => `${x.q}\n${x.a}`).join('\n\n') : outText.value);
  copyLabel.value = t('summary.copied'); setTimeout(() => { copyLabel.value = t('summary.copy'); }, 1500);
}
</script>

<template>
  <PanelHead tab="summary" />
  <main>
    <div class="row">
      <select id="chat" :aria-label="t('summary.chat')" v-model="chat" :disabled="running" @change="chatChanged">
        <option v-if="!chats.length" value="">{{ t('summary.loading') }}</option>
        <option v-for="c in chats" :key="c.id" :value="c.id">{{ c.title }}</option>
      </select>
      <select id="period" :title="t('summary.period')" v-model="period" :disabled="running || chat === '*' || chat === '!' || chat === '#'" @change="periodChanged">
        <option v-for="p in PERIODS" :key="p" :value="p">{{ t(`summary.${p}`) }}</option>
      </select>
    </div>
    <Nest v-if="chat === '#'" :jira-url="jiraUrl" />
    <template v-else>
    <fieldset id="pick" :hidden="chat !== '+'" :disabled="running"><p>{{ t('summary.pickHint') }}</p><div id="picklist">
      <label v-for="c in list" :key="c.id"><input type="checkbox" :value="c.id" :checked="ticked.includes(c.id)" @change="tick($event, c.id)">{{ c.title }}</label>
    </div></fieldset>
    <div class="row">
      <button :class="['go', { running: mine === 'go' }]" id="go" :disabled="goDisabled" :hidden="!ready" @click="go(false)"><span>{{ t('summary.go') }}</span><span>{{ t('summary.stop') }}</span></button>
      <button id="plain" :class="{ go: !ready, running: mine === 'plain' }" :title="t('summary.plainTip')" :disabled="running && mine !== 'plain'" @click="go(true)"><span>{{ t('summary.plain') }}</span><span>{{ t('summary.stop') }}</span></button>
      <button id="handoff" :title="t('summary.handoffTip')" :hidden="aiOff" :disabled="handoffBusy" @click="handoff">{{ t('summary.handoff') }}</button>
      <button id="agent" :class="{ hot: agentHot }" :title="t('card.agentTip')" :hidden="agentHidden" :disabled="running || agentBusy" @click="agent">{{ t('summary.agent') }}</button>
    </div>
    <div class="row" :hidden="!ready"><input id="question" maxlength="500" :placeholder="t('summary.askPh')" v-model="question" @keydown.enter="ask"><label id="codeBox" :hidden="!codeShown" :title="t('summary.codeTip')"><input type="checkbox" id="code" v-model="code" :disabled="running">{{ t('summary.code') }}</label><button id="ask" :disabled="askDisabled" @click="ask">{{ t('summary.ask') }}</button></div>
    <div class="statusline"><span class="spin" id="spin" :hidden="!spin"></span><span id="status" :class="{ error: statusError }">{{ status }}</span></div>
    <div id="out" ref="outEl" :class="{ calm }"><template v-if="talkShown"><template v-for="(x, i) in talk" :key="i"><div class="q">{{ x.q }}</div><div class="a">{{ x.a }}</div></template></template><template v-else><img v-if="calm && magpie" class="magpie" :src="magpie" alt=""><b v-if="calm">{{ t('teams.pickTitle') }}</b>{{ outText }}</template></div>
    <div class="row" id="jira"><button v-for="k in jiraKeys" :key="k" class="chip" @click="invoke('open:jira', k)">{{ k }} ↗</button></div>
    <div class="row"><button id="copy" :hidden="!copyShown" @click="copy">{{ copyLabel }}</button><button id="resume" :hidden="!resume" :title="t('summary.resumeTip')" @click="carryOn">{{ t('summary.resume') }}</button><button id="reply" :hidden="!replyShown" :disabled="running || replyBusy" :title="t('summary.replyTip')" @click="reply">{{ t('summary.reply') }}</button></div>
    </template>
  </main>
</template>
