<script setup lang="ts">
// The panel's "Summary" tab: a chat or a channel (or today's, the unread, several ticked) and a period; the AI's summary or the one
// without AI, a question about it, AI chat and the agent. The summary is text about Teams messages: text only, never HTML.
// Or a question alone over every chat and channel (askAll.ts).
// One component: every part follows the same run (what is disabled, what the buttons say), so it stays in one place.
import { computed, nextTick, ref, watch } from 'vue';
import { invoke, on, errorText } from '../shared/bridge';
import { t, plural, locale } from '../shared/i18n';
import PanelHead from '../shared/PanelHead.vue';
import Nest from './Nest.vue';
import Decisions from './Decisions.vue';
import Cited from './Cited.vue';
import { preset } from './preset';
import type { ChatItem, Found, Ref, Summary, SummaryAsk, Talk } from '../../src/shared/drafts';

const props = defineProps<{ jiraUrl: string; summaryBackground: boolean }>();
const magpie = new URLSearchParams(location.search).get('magpie') ?? undefined; // the empty screen's picture, from main
type Choice = Pick<ChatItem, 'id' | 'title'> & { type?: string };
const DIGEST = { id: '*', title: t('summary.digest') }; // every chat with a message today
const MISSED = { id: '!', title: t('summary.missed') }; // the unread chats, each since the user's last message
const SEVERAL = { id: '+', title: t('summary.several') }; // the chats ticked below
const ALL = { id: '?', title: t('summary.all') }; // a question over every chat and channel: no period, no summary
const DECIDED = { id: '=', title: t('summary.decisions') }; // what the summaries decided (Decisions.vue)
const NEST = { id: '#', title: t('summary.nest') }; // the links, files and issues of the week (Nest.vue)
const PERIODS = ['d0', 'd1', 'd7', 'd30', 'n20', 'n50', 'n100', 'me', 'q'];
const list = ref<ChatItem[]>([]), chats = ref<Choice[]>([]), chat = ref(''), ticked = ref<string[]>([]);
// A channel is posts, each with a talk of its own: periods by days alone, the one picked for channels kept apart; an agent gets a post by its
// own «↗», and an answer belongs into a thread
const channel = computed(() => chats.value.find(c => c.id === chat.value)?.type === 'channel');
const periods = computed(() => (channel.value ? PERIODS.filter(p => p.startsWith('d')) : PERIODS));
const periodKey = () => (channel.value ? 'channelPeriod' : 'period');
const stored = () => { try { return localStorage.getItem(periodKey()) || 'd7'; } catch { return 'd7'; } }; // storage unavailable: the default
const period = ref(stored());
const running = ref(false), mine = ref<'go' | 'plain' | null>(null);
// the spinner: while any run is on — a side one (AI chat, the agent, a reply) ending during a summary put it out (2026-12-16)
const spin = computed(() => running.value || handoffBusy.value || agentBusy.value || replyBusy.value);
// talk: the questions asked about this chat and period, and the answers; a follow-up goes with them. Another chat, another
// period or a summary starts it over.
const talk = ref<Talk[]>([]), talkShown = ref(false), outText = ref(''), outRefs = ref<Ref[]>(), outEl = ref<HTMLElement>();
const status = ref(t('summary.hint')), statusError = ref(false), jiraText = ref(''), copyShown = ref(false), agentHot = ref(false);
const ready = ref(true), aiOff = ref(false), agentsFound = ref(false), agentBusy = ref(false), handoffBusy = ref(false);
const question = ref(''), copyLabel = ref(t('summary.copy'));
const calm = ref(false); // nothing missed, nothing today: the magpie on watch over the result
// status:get answered: the buttons and the question are drawn after it — drawn before, they changed then, and all under
// them jumped (2026-12-16)
const known = ref(false);
// «дивитись код»: the question goes to Claude Code with the project's code (not remembered between openings); resume: the
// session of the last code answer, for «Продовжити в Claude»
const code = ref(false), codeOk = ref(false), resume = ref('');

const plainTalk = () => talk.value.map(({ q, a }) => ({ q, a })); // to the app: plain objects, not Vue's
const say = (text: string, error = false) => { status.value = text; statusError.value = error; };
// a side run leaves a summary's status be (2026-12-16); its error is said once the summary is done
let heldError = '';
const aside = (text: string, error = false) => { if (!running.value) say(text, error); else if (error) heldError = text; };
const setOut = (text: string, nothing = false, refs?: Ref[]) => { outText.value = text; outRefs.value = refs; talkShown.value = false; calm.value = nothing; };
const showTalk = () => { talkShown.value = true; calm.value = false; void nextTick(() => { if (outEl.value) outEl.value.scrollTop = outEl.value.scrollHeight; }); };
// Issue keys in the summary open in Jira (only when its address is set)
const jiraKeys = computed(() => (props.jiraUrl ? [...new Set(jiraText.value.match(/\b[A-Z][A-Z0-9]{1,9}-\d{1,6}\b/g) ?? [])] : []));
// several chats at once: today's and the unread ones have their own period; the ticked ones show their list
const goDisabled = computed(() => (running.value ? mine.value !== 'go' : !ready.value));
const askDisabled = computed(() => running.value || goDisabled.value);
const agentHidden = computed(() => aiOff.value || !agentsFound.value || chat.value.length < 2 || channel.value); // one chat only
const codeShown = computed(() => codeOk.value && ready.value && chat.value.length > 1 && !channel.value); // one chat, as the agent

const picked = () => list.value.filter(c => ticked.value.includes(c.id)).map(({ id, title }) => ({ id, title }));
function tick(e: Event, id: string) { // the app reads at most 10
  const box = e.target as HTMLInputElement;
  if (!box.checked) ticked.value = ticked.value.filter(x => x !== id);
  else if (ticked.value.length >= 10) box.checked = false;
  else ticked.value = [...ticked.value, id];
}

let openAt: string | undefined; // what was open in Teams when the tab last came up: it is picked
void invoke('chats:list').then(l => {
  list.value = l.filter(c => c.type !== 'channel'); chats.value = [DIGEST, MISSED, SEVERAL, ALL, DECIDED, NEST, ...l];
  openAt = l.find(c => c.open)?.id;
  chat.value = openAt ?? list.value[0]?.id ?? '*';
  period.value = stored(); // a channel has its own
  if (!apply()) void showLast();
});
watch(preset, apply);
// The tab pressed again, its page kept: another chat opened in Teams meanwhile is picked. Not over a run, a talk or the ticked chats: they would be lost
on('summary:shown', async () => {
  const was = chat.value, now = (await invoke('chats:list')).find(c => c.open);
  if (!now || now.id === openAt) return;
  openAt = now.id;
  if (!running.value && !talk.value.length && was !== '+' && was !== now.id && was === chat.value) preset.value = { chatId: now.id, title: now.title };
});
// another chat: the user's own period again, not "by question" a card's question left
const chatChanged = () => { talk.value = []; resume.value = ''; period.value = stored(); void showLast(); };
const periodChanged = () => {
  if (talk.value.length) { talk.value = []; resume.value = ''; setOut(''); }
  try { localStorage.setItem(periodKey(), period.value); } catch { /* not remembered */ }
};
const hint = (id?: string) => t(id === '?' ? (ready.value ? 'summary.allHint' : 'summary.allNoAi') : id === '!' ? 'summary.missedHint' : channel.value ? 'summary.channelHint' : 'summary.hint');
watch(ready, () => { if (chat.value === '?' && !talk.value.length && !running.value) say(hint('?')); }); // an AI signed in, or gone, meanwhile
// What a question over all the chats found and where; found nothing: where it looked
function foundLine(f: Found) {
  const where = [f.chats && plural(f.chats, 'inChat'), f.channels && plural(f.channels, 'inChannel')].filter(Boolean).join(t('summary.and')) || plural(0, 'inChat');
  return [f.talks ? t('summary.found', { talks: plural(f.talks, 'talk'), where }) : t('summary.foundNone', { where }), f.read < f.talks && t('summary.foundRead', { n: f.read }),
    f.days && t('summary.foundDays', { days: plural(f.days, 'days') }), f.skipped && t('summary.foundSkipped', { n: f.skipped }), t('summary.foundWords', { words: f.words })].filter(Boolean).join(' ');
}
// The last summary of the picked chat, kept by the app: one that finished while the window was out of sight is not lost
async function showLast() {
  const c = chats.value.find(x => x.id === chat.value);
  const r = c && c.id !== '+' ? await invoke('summary:last', c.id) : undefined;
  if (running.value || c?.id !== chat.value) return; // a run started, or another chat was picked meanwhile
  if (!r) { setOut(''); jiraText.value = ''; copyShown.value = false; agentHot.value = false; say(hint(c?.id)); return; }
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
  // a chat the list has not (older than its 14 days, the self-chat, new since the page loaded) joins it: unpicked, every
  // button did nothing (2026-12-16)
  if (p.chatId && !chats.value.some(c => c.id === p.chatId)) chats.value.push({ id: p.chatId, title: p.title || p.chatId, ...(/@thread\.(tacv2|skype)$/.test(p.chatId) ? { type: 'channel' } : {}) });
  const was = channel.value;
  if (p.chatId) chat.value = p.chatId;
  if (p.period) period.value = p.period; // by question, not remembered as the user's choice
  else if (channel.value !== was) period.value = stored(); // each kind has its own
  // the talk as the app gives it back has the last answer's links alone, and long answers cut: the page's own are whole
  talk.value = (p.history ?? []).map(x => (x.refs ? x : talk.value.find(o => o.q === x.q && o.a.startsWith(x.a)) ?? x));
  resume.value = p.resume ?? '';
  if (p.result) show(p.result, chats.value.find(c => c.id === p.chatId) ?? DIGEST);
  else if (talk.value.length) { const { found } = talk.value.at(-1)!; showTalk(); say(found ? foundLine(found) : t('summary.talkHead')); copyShown.value = true; }
  else void showLast();
  return true;
}
function show(r: Summary, c: Choice, asked?: string) {
  if (asked) { talk.value.push({ q: asked, a: r.text, refs: r.refs }); showTalk(); resume.value = r.resume ?? ''; } else setOut(r.text, (c.id === '*' || c.id === '!') && !r.count, r.refs);
  jiraText.value = r.text;
  say(r.found ? foundLine(r.found) : asked ? t('summary.answer', { title: c.title })
    : c.id === '*' ? t('summary.digestDone', { n: r.count || '' }).replace(/:\s*$/, '')
    : c.id.length === 1 ? (r.count ? t('summary.chatsDone', { title: c.title.replace(/^★\s*|…$/g, ''), n: r.count }) : '')
    : r.posts ? t('summary.channelDone', { title: c.title, count: plural(r.count), from: r.from, posts: r.posts.read < r.posts.of ? t('summary.channelRead', r.posts) : plural(r.posts.of, 'posts') }) + (r.posts.cut ? ` · ${t('summary.channelCut', { n: r.posts.cut })}` : '')
    : r.count ? t('summary.done', { title: c.title, count: plural(r.count), from: r.from }) : t('summary.quoted', { title: c.title }));
  copyShown.value = !!r.text && !calm.value; // the magpie on watch: only «nothing missed» to copy (2026-12-16)
  agentHot.value = !!r.marks?.length;
}
// The picked chat, or the ticked ones under "Several chats" (their names make the title of the toast and the status line)
function target(): (Choice & { ask: SummaryAsk }) | undefined {
  const c = chats.value.find(x => x.id === chat.value);
  if (c?.id !== '+') return c && { id: c.id, title: c.title, ask: channel.value ? { channel: true } : {} };
  const several = picked();
  if (!several.length) { say(t('summary.pickNone'), true); return; }
  return { id: c.id, title: several.map(x => x.title).join(', ').slice(0, 80), ask: { chats: several } };
}
// plain: the summary without AI (what waits for the user, issues, links, dates) instead of the AI's
async function run(asked?: string, plain = false) {
  const c = target();
  if (!c) return;
  mine.value = plain ? 'plain' : 'go'; running.value = true; copyShown.value = false; jiraText.value = ''; // the one clicked turns into «Stop»
  if (!asked) { talk.value = []; resume.value = ''; setOut(''); } // a question adds to the talk on screen
  const coded = !!asked && code.value && codeShown.value;
  const all = c.id === '?';
  say(t(all ? 'summary.searching' : plain ? 'summary.reading' : coded ? 'summary.askingCode' : asked ? 'summary.asking' : 'summary.running', { title: c.title }) + (props.summaryBackground ? ` ${t('summary.canClose')}` : ''));
  try {
    show(await invoke('summary:run', c.id, all ? asked!.slice(0, 80) : c.title, period.value, { ...c.ask, question: asked, plain, history: asked ? plainTalk() : undefined, code: coded || undefined }), c, asked);
    if (asked) question.value = '';
  } catch (e) { say(errorText(e), true); }
  finally { running.value = false; mine.value = null; void checkAi(); apply(); if (heldError) { say(heldError, true); heldError = ''; } }
}
// Without AI the summary without AI is the main button, and the question and the AI's own summary go
async function checkAi() {
  const s = await invoke('status:get');
  aiOff.value = !!s.aiOff;
  codeOk.value = !s.aiOff && s.ai.some(a => a.id === 'claude' && a.ready);
  agentsFound.value = s.agent; // as the cards: one only sending at once, not chosen, is no agent there (2026-12-16)
  if (!running.value) ready.value = s.ready;
  known.value = true;
}
void checkAi();
addEventListener('focus', checkAi);
const go = (plain: boolean) => (running.value ? invoke('summary:stop') : run(undefined, plain));
// «Ask»: a question about the same chat and period instead of a summary; over all the chats it is the only button, so it turns into «Stop»
const askStops = computed(() => running.value && chat.value === '?');
const ask = () => { const q = question.value.trim(); if (q && !running.value && !askDisabled.value) void run(q); };
// Without AI: the same request (with the question, if one is typed) goes to the clipboard and the AI chat site opens
async function handoff() {
  const c = target();
  if (!c) return;
  handoffBusy.value = true; aside(t('summary.reading', { title: c.title }));
  try { await invoke('summary:handoff', c.id, c.title, period.value, { ...c.ask, question: question.value.trim() || undefined }); aside(t('summary.handoffDone')); }
  catch (e) { aside(errorText(e), true); }
  finally { handoffBusy.value = false; }
}
// "Look into it in the agent": this chat and period, with the talk so far, to the user's AI agent in the project folder
async function agent() {
  const c = target();
  if (!c || c.id.length < 2) return;
  agentBusy.value = true; aside(t('summary.reading', { title: c.title }));
  try { aside(t('card.agentDone', { name: await invoke('summary:agent', c.id, c.title, period.value, { history: plainTalk(), question: question.value.trim() || undefined }) })); }
  catch (e) { aside(errorText(e), true); }
  finally { agentBusy.value = false; }
}
// «Продовжити в Claude»: the code answer's session in a terminal, in the project folder
async function carryOn() { try { await invoke('summary:resume', resume.value); } catch (e) { say(errorText(e), true); } }
// «Відповісти в чат»: the last answer about this one chat becomes reply variants in «Відповіді»
const replyShown = computed(() => talkShown.value && talk.value.length > 0 && chat.value.length > 1 && !channel.value && !aiOff.value);
const replyBusy = ref(false); // one run at a time: a second click would make a second card or a second AI run
async function reply() {
  if (replyBusy.value) return;
  const c = chats.value.find(x => x.id === chat.value), title = c?.title ?? '';
  replyBusy.value = true; aside(t('summary.replying', { title }));
  try { await invoke('summary:reply', chat.value, title, talk.value.at(-1)!.a); aside(t('summary.answer', { title })); }
  catch (e) { aside(errorText(e), true); }
  finally { replyBusy.value = false; }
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
        <option v-for="c in chats.filter(x => x.type !== 'channel')" :key="c.id" :value="c.id">{{ c.title }}</option>
        <optgroup v-if="chats.some(x => x.type === 'channel')" :label="t('summary.channels')"><option v-for="c in chats.filter(x => x.type === 'channel')" :key="c.id" :value="c.id">{{ c.title }}</option></optgroup>
      </select>
      <select id="period" :hidden="chat === '?' || chat === '='" :title="t('summary.period')" v-model="period" :disabled="running || chat === '*' || chat === '!' || chat === '#'" @change="periodChanged">
        <option v-for="p in periods" :key="p" :value="p">{{ t(`summary.${p}`) }}</option>
      </select>
    </div>
    <Nest v-if="chat === '#'" :jira-url="jiraUrl" />
    <Decisions v-else-if="chat === '='" />
    <template v-else-if="known && chats.length">
    <fieldset id="pick" :hidden="chat !== '+'" :disabled="running"><p>{{ t('summary.pickHint') }}</p><div id="picklist">
      <label v-for="c in list" :key="c.id"><input type="checkbox" :value="c.id" :checked="ticked.includes(c.id)" @change="tick($event, c.id)">{{ c.title }}</label>
    </div></fieldset>
    <div class="row" :hidden="chat === '?'">
      <button :class="['go', { running: mine === 'go' }]" id="go" :disabled="goDisabled" :hidden="!ready" @click="go(false)"><span>{{ t('summary.go') }}</span><span>{{ t('summary.stop') }}</span></button>
      <button id="plain" :class="{ go: !ready, running: mine === 'plain' }" :title="t('summary.plainTip')" :disabled="running && mine !== 'plain'" @click="go(true)"><span>{{ t('summary.plain') }}</span><span>{{ t('summary.stop') }}</span></button>
      <button id="handoff" :title="t('summary.handoffTip')" :hidden="aiOff" :disabled="handoffBusy" @click="handoff">{{ t('summary.handoff') }}</button>
      <button id="agent" :class="{ hot: agentHot }" :title="t('card.agentTip')" :hidden="agentHidden" :disabled="running || agentBusy" @click="agent">{{ t('summary.agent') }}</button>
    </div>
    <div class="row" :hidden="!ready"><input id="question" maxlength="500" :placeholder="t(chat === '?' ? 'summary.allPh' : 'summary.askPh')" v-model="question" @keydown.enter="ask"><label id="codeBox" :hidden="!codeShown" :title="t('summary.codeTip')"><input type="checkbox" id="code" v-model="code" :disabled="running">{{ t('summary.code') }}</label><button id="ask" :class="{ running: askStops }" :disabled="askDisabled && !askStops" @click="askStops ? invoke('summary:stop') : ask()"><span>{{ t('summary.ask') }}</span><span>{{ t('summary.stop') }}</span></button></div>
    <div class="statusline"><span class="spin" id="spin" :hidden="!spin"></span><span id="status" :class="{ error: statusError }">{{ status }}</span></div>
    <div id="out" ref="outEl" :class="{ calm }"><template v-if="talkShown"><template v-for="(x, i) in talk" :key="i"><div class="q">{{ x.q }}</div><div class="a"><Cited :text="x.a" :refs="x.refs" /></div></template></template><template v-else><img v-if="calm && magpie" class="magpie" :src="magpie" alt=""><b v-if="calm">{{ t('teams.pickTitle') }}</b><Cited :text="outText" :refs="outRefs" /></template></div>
    <div class="row" id="jira"><button v-for="k in jiraKeys" :key="k" class="chip" @click="invoke('open:jira', k)">{{ k }} ↗</button></div>
    <div class="row"><button id="copy" :hidden="!copyShown" @click="copy">{{ copyLabel }}</button><button id="resume" :hidden="!resume" :title="t('summary.resumeTip')" @click="carryOn">{{ t('summary.resume') }}</button><button id="reply" :hidden="!replyShown" :disabled="running || replyBusy" :title="t('summary.replyTip')" @click="reply">{{ t('summary.reply') }}</button></div>
    </template>
  </main>
</template>

<style>
/* the panel's "Summary" tab, on the right of the Teams page: its line on the left, its head (PanelHead.vue) on top */
body { margin: 0; height: 100vh; display: flex; flex-direction: column; background: var(--bg); color: var(--fg); font: 14px/1.5 "Segoe UI", system-ui, sans-serif; border-left: 1px solid var(--line); box-sizing: border-box; }
main { flex: 1; min-height: 0; padding: 12px; display: flex; flex-direction: column; gap: 12px; }
.row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
select, button, input { font: inherit; padding: 5px 8px; border-radius: 6px; border: 1px solid var(--line); background: var(--card); color: var(--fg); }
#chat, #question, #find { flex: 1; min-width: 220px; }
#pick { margin: 0; padding: 6px 10px; border: 1px solid var(--line); border-radius: 8px; background: var(--card); max-height: 168px; overflow-y: auto; }
#pick label { display: flex; gap: 8px; align-items: center; padding: 1px 0; }
#pick p { margin: 0 0 4px; color: var(--muted); font-size: 12px; }
button.go { background: var(--accent); border-color: var(--accent); color: var(--on-accent); cursor: pointer; }
/* both labels take the same cell: the button keeps its width when "Summarize" turns into "Stop" */
:is(#go, #plain, #ask) { display: inline-grid; } :is(#go, #plain, #ask) > span { grid-area: 1 / 1; }
:is(#go, #plain, #ask) > span + span, :is(#go, #plain, #ask).running > span:first-child { visibility: hidden; } :is(#go, #plain, #ask).running > span + span { visibility: visible; }
button:disabled { opacity: .5; }
.statusline { display: flex; align-items: center; gap: 8px; min-height: 1.4em; color: var(--muted); }
#status.error { color: var(--error); }
#out { flex: 1; overflow-y: auto; white-space: pre-wrap; overflow-wrap: anywhere; background: var(--card); border: 1px solid var(--line); border-radius: 8px; padding: 12px 14px; }
#out:empty { display: none; }
#out.calm { text-align: center; color: var(--muted); }
#out.calm b { display: block; color: var(--fg); margin-bottom: 4px; }
/* the talk: the user's question on the right, the AI's answer under it */
#out .q { justify-self: end; margin: 8px 0 4px auto; width: fit-content; max-width: 85%; background: color-mix(in srgb, var(--accent) 14%, transparent); border-radius: 10px 10px 3px 10px; padding: 4px 10px; }
#out .q:first-child { margin-top: 0; }
/* a point's message (Cited.vue): who wrote it and when; not in what the user selects and copies */
.src { font-size: 12px; line-height: 1.35; padding: 0 6px; margin-left: 4px; border: 0; background: color-mix(in srgb, var(--accent) 10%, transparent); color: var(--accent); cursor: pointer; white-space: nowrap; user-select: none; }
.src:hover, .src:focus-visible { background: color-mix(in srgb, var(--accent) 28%, transparent); color: var(--fg); }
.chip { font-size: 12px; padding: 2px 8px; cursor: pointer; }
#jira:empty { display: none; }
#agent.hot { border-color: var(--accent); color: var(--accent); } /* the messages carry ray-ids, stack traces, issue keys, file names */
/* the nest: a group's name, then a line per thing — what it is (a click opens it) and, under it, the chat, the time, who */
#nest { flex: 1; overflow-y: auto; display: flex; flex-direction: column; gap: 2px; }
#nest:empty { display: none; }
#nest h3 { margin: 8px 0 2px; font-size: 12px; font-weight: 600; color: var(--muted); text-transform: uppercase; }
#nest .item { display: flex; flex-direction: column; align-items: flex-start; text-align: left; border-color: transparent; background: none; padding: 4px 8px; cursor: pointer; }
#nest .item:hover:not(:disabled) { background: var(--chip); }
#nest .what { overflow-wrap: anywhere; }
#nest .where { font-size: 12px; color: var(--muted); }
#codeBox { display: flex; align-items: center; gap: 4px; color: var(--muted); font-size: 13px; white-space: nowrap; } /* «дивитись код», by «Запитати» */
</style>
