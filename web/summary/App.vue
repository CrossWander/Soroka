<script setup lang="ts">
// The panel's "Summary" tab: a chat or a channel (or today's, the unread, several ticked) and a period; the AI's summary or the one
// without AI, a question about it, AI chat and the agent. The summary is text about Teams messages: text only, never HTML.
// Or a question alone over every chat and channel (askAll.ts).
// One component: every part follows the picked chat's run (what is disabled, what the buttons say), so it stays in one place. Each chat has
// a state of its own (State): its run goes on in it while another chat is picked, three at once.
import { computed, nextTick, reactive, ref, watch } from 'vue';
import { invoke, on, errorText } from '../shared/bridge';
import { t, plural, locale } from '../shared/i18n';
import PanelHead from '../shared/PanelHead.vue';
import Nest from './Nest.vue';
import Decisions from './Decisions.vue';
import Cited from './Cited.vue';
import { preset } from './preset';
import type { ChatItem, Found, Preset, Ref, Summary, SummaryAsk, Talk } from '../../src/shared/drafts';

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
const ready = ref(true), aiOff = ref(false), agentsFound = ref(false), outEl = ref<HTMLElement>(), copyLabel = ref(t('summary.copy'));
// id: the chat's; at: when the result shown was made, 0 with none; old: the status line says so; loading: its last summary is on the way (v)
// asked: the question being asked, or one that failed unseen; running, mine: its summary or question, and the button that started it; side: AI chat, the agent, a reply being made (one of each at a time)
// talk: the questions asked about this chat and period, and the answers; a follow-up goes with them. Another period or a summary starts it over
// calm: nothing missed, nothing today: the magpie on watch over the result
// resume: the session of the last code answer, for «Продовжити в Claude»; held: a side run's error, said once the summary is done;
// later: a card's talk that came for this chat during its run
type State = { id: string; at: number; old: boolean; loading: boolean; period: string; asked: string; running: boolean; mine: 'go' | 'plain' | null; side: Record<'handoff' | 'agent' | 'reply', boolean>; talk: Talk[]; talkShown: boolean; outText: string; outRefs?: Ref[]; calm: boolean;
  status: string; statusError: boolean; jiraText: string; copyShown: boolean; agentHot: boolean; resume: string; held: string; later?: Preset };
const fresh = (id: string): State => ({ id, at: 0, old: false, loading: false, period: stored(), asked: '', running: false, mine: null, side: { handoff: false, agent: false, reply: false }, talk: [], talkShown: false, outText: '', calm: false,
  status: hint(id), statusError: false, jiraText: '', copyShown: false, agentHot: false, resume: '', held: '' });
const states = reactive<Record<string, State>>({});
const s = computed(() => states[chat.value]!); // the picked chat's; what waits for the app keeps the one it started with
// What is drawn, the status line and the result: another chat's until the picked one's last summary is there, so that they change once
let drawn: State | undefined;
const v = computed(() => (s.value.loading && drawn) || s.value);
// The question's field: what is typed goes along to another chat; a question being asked stays with its own
const typed = ref('');
const question = computed({ get: () => s.value.asked || typed.value, set: q => { if (s.value.asked) s.value.asked = q; else typed.value = q; } });
const working = (st: State) => st.running || Object.values(st.side).some(Boolean); // the spinner too: a side run ending during a summary put it out (2026-12-16)
// status:get answered: the buttons and the question are drawn after it — drawn before, they changed then, and all under
// them jumped (2026-12-16)
const known = ref(false);
// «дивитись код»: the question goes to Claude Code with the project's code (not remembered between openings)
const code = ref(false), codeOk = ref(false);

const plainTalk = (st: State) => st.talk.map(({ q, a }) => ({ q, a })); // to the app: plain objects, not Vue's
const say = (st: State, text: string, error = false) => { st.status = text; st.statusError = error; st.old = false; st.loading = false; };
const full = computed(() => Object.values(states).filter(x => x.running).length >= 3), refused = ref(false); // three at once: the AI's plan has limits
watch([chat, full], () => { refused.value = false; });
const stamp = (at: number) => new Date(at).toLocaleString(locale(), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const statusLine = computed(() => { const { old, talkShown, statusError, at, status } = v.value; return refused.value ? t('summary.three') : old && !talkShown && !statusError ? `${t('summary.lastAt', { time: stamp(at) })} ${status}` : status; });
// a side run leaves a summary's status be (2026-12-16); its error is said once the summary is done
const aside = (st: State, text: string, error = false) => { if (!st.running) say(st, text, error); else if (error) st.held = text; };
const failed = (st: State, e: unknown) => { aside(st, errorText(e), true); if (st !== s.value) aside(s.value, `${choice(st.id).title}: ${errorText(e)}`, true); }; // another chat is picked: said there too
const choice = (id: string) => chats.value.find(c => c.id === id)!;
const setOut = (st: State, text: string, nothing = false, refs?: Ref[]) => { st.outText = text; st.outRefs = refs; st.talkShown = false; st.calm = nothing; };
const toEnd = () => { if (outEl.value) outEl.value.scrollTop = outEl.value.scrollHeight; };
const showTalk = (st: State) => { st.talkShown = true; st.calm = false; if (st === s.value) void nextTick(toEnd); };
// Issue keys in the summary open in Jira (only when its address is set)
const jiraKeys = computed(() => (props.jiraUrl ? [...new Set(v.value.jiraText.match(/\b[A-Z][A-Z0-9]{1,9}-\d{1,6}\b/g) ?? [])] : []));
// several chats at once: today's and the unread ones have their own period; the ticked ones show their list
const goDisabled = computed(() => (s.value.running ? s.value.mine !== 'go' : !ready.value));
const askDisabled = computed(() => s.value.running || goDisabled.value);
const agentHidden = computed(() => aiOff.value || !agentsFound.value || chat.value.length < 2 || channel.value); // one chat only
const codeShown = computed(() => codeOk.value && ready.value && chat.value.length > 1 && !channel.value); // one chat, as the agent

const named = (c: Choice) => (states[c.id]?.running && c.id !== chat.value ? `${c.title} ⏳` : c.title); // in the list; the picked one's run is under it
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
  apply();
});
watch(preset, apply);
// The tab pressed again, its page kept: another chat opened in Teams meanwhile is picked
on('summary:shown', () => { dated(s.value); void toOpen(); });
async function toOpen(pressed = false) { // pressed: on screen already, so whatever was picked by hand
  const was = chat.value, now = (await invoke('chats:list')).find(c => c.open);
  if (!now || (now.id === openAt && !pressed)) return;
  openAt = now.id;
  if (was === chat.value && was !== now.id) preset.value = { chatId: now.id, title: now.title };
}
const hint = (id?: string) => t(id === '?' ? (ready.value ? 'summary.allHint' : 'summary.allNoAi') : id === '!' ? 'summary.missedHint' : channel.value ? 'summary.channelHint' : 'summary.hint');
// Another chat: one with a run or a talk, or whose run ended unseen, as it was left; any other anew, with its last summary and the user's own period.
// At once (sync): the page never draws a chat without its state
states[''] = fresh('');
const dated = (st: State) => { if (st.at && !working(st)) st.old = true; }; // looked at again: hours may have passed
const anew = (id: string) => { states[id] = { ...fresh(id), loading: true }; void showLast(states[id]!); };
watch(chat, (id, was) => {
  const left = states[was]!, st = states[id];
  if (!left.loading) drawn = left;
  if (st) dated(st); else anew(id);
  if (!working(left) && !left.talk.length && !left.asked) delete states[was];
  void invoke('summary:at', id);
}, { flush: 'sync' });
watch(() => v.value.id, () => { if (v.value.talkShown) toEnd(); }, { flush: 'post' });
const periodChanged = () => {
  if (s.value.talk.length) { s.value.talk = []; s.value.resume = ''; s.value.at = 0; setOut(s.value, ''); }
  try { localStorage.setItem(periodKey(), s.value.period); } catch { /* not remembered */ }
};
watch(ready, () => { if (chat.value === '?' && !s.value.talk.length && !s.value.running) say(s.value, hint('?')); }); // an AI signed in, or gone, meanwhile
// What a question over all the chats found and where; found nothing: where it looked
function foundLine(f: Found) {
  const where = [f.chats && plural(f.chats, 'inChat'), f.channels && plural(f.channels, 'inChannel')].filter(Boolean).join(t('summary.and')) || plural(0, 'inChat');
  return [f.talks ? t('summary.found', { talks: plural(f.talks, 'talk'), where }) : t('summary.foundNone', { where }), f.read < f.talks && t('summary.foundRead', { n: f.read }),
    f.days && t('summary.foundDays', { days: plural(f.days, 'days') }), f.skipped && t('summary.foundSkipped', { n: f.skipped }), t('summary.foundWords', { words: f.words })].filter(Boolean).join(' ');
}
// The last summary of the picked chat, kept by the app: one that finished while the window was out of sight is not lost
async function showLast(st: State) {
  const r = st.id === '+' ? undefined : await invoke('summary:last', st.id).catch(() => undefined);
  if (r && r.at > st.at && !st.running && !st.talk.length) { show(st, r, choice(st.id)); dated(st); } // unless a run started, or it was opened with something newer meanwhile
  st.loading = false;
}
// Opened for a chat: pick it; the user chooses the period and starts. With a result: one made already (the daily digest, or a
// summary that went on after its window was closed). A card's question: its period and the talk so far.
function apply() {
  if (!preset.value || !chats.value.length) return;
  const p = preset.value; preset.value = null;
  // a chat the list has not (older than its 14 days, the self-chat, new since the page loaded) joins it: unpicked, every
  // button did nothing (2026-12-16)
  if (p.chatId && !chats.value.some(c => c.id === p.chatId)) chats.value.push({ id: p.chatId, title: p.title || p.chatId, ...(/@thread\.(tacv2|skype)$/.test(p.chatId) ? { type: 'channel' } : {}) });
  if (!p.chatId) return void toOpen();
  const again = p.chatId === chat.value;
  chat.value = p.chatId;
  const st = s.value;
  if (p.result || p.history?.length) return bring(st, p);
  // already picked: what is there may be hours old, so its last summary anew
  if (again && st.at && !st.statusError && !st.talk.length && !working(st)) { drawn = st; anew(st.id); }
}
// What it was opened with. A toast's click comes late (the tray's «Recent»): it does not take the place of anything newer
function bring(st: State, p: Preset, waited = false) {
  const { result, history = [] } = p, last = history.at(-1);
  if (st.running) { if (last) st.later = p; return; } // a newer result is on its way; a talk waits for its end (run's finally)
  if (result) {
    if (!result.at || result.at > st.at) { st.talk = []; st.resume = ''; show(st, result, choice(st.id)); }
    if (result.at) dated(st);
  }
  if (!last || st.talk.some(x => x.q === last.q && x.a.startsWith(last.a))) return;
  if (p.period) st.period = p.period; // by question, not remembered as the user's choice
  // the talk as the app gives it back has the last answer's links alone, and long answers cut: the page's own are whole
  st.talk = [...history.map(x => (x.refs ? x : st.talk.find(o => o.q === x.q && o.a.startsWith(x.a)) ?? x)), ...(waited ? st.talk : [])];
  st.resume = p.resume ?? '';
  st.at = Date.now();
  const { found } = st.talk.at(-1)!;
  showTalk(st); say(st, found ? foundLine(found) : t('summary.talkHead')); st.copyShown = true;
}
function show(st: State, r: Summary & { at?: number }, c: Choice, asked?: string) {
  st.at = r.at ?? Date.now();
  if (asked) { st.talk.push({ q: asked, a: r.text, refs: r.refs }); showTalk(st); st.resume = r.resume ?? ''; } else setOut(st, r.text, (c.id === '*' || c.id === '!') && !r.count, r.refs);
  st.jiraText = r.text;
  say(st, r.found ? foundLine(r.found) : asked ? t('summary.answer', { title: c.title })
    : c.id === '*' ? t('summary.digestDone', { n: r.count || '' }).replace(/:\s*$/, '')
    : c.id.length === 1 ? (r.count ? t('summary.chatsDone', { title: c.title.replace(/^★\s*|…$/g, ''), n: r.count }) : '')
    : r.posts ? t('summary.channelDone', { title: c.title, count: plural(r.count), from: r.from, posts: r.posts.read < r.posts.of ? t('summary.channelRead', r.posts) : plural(r.posts.of, 'posts') }) + (r.posts.cut ? ` · ${t('summary.channelCut', { n: r.posts.cut })}` : '')
    : r.count ? t('summary.done', { title: c.title, count: plural(r.count), from: r.from }) : t('summary.quoted', { title: c.title }));
  st.copyShown = !!r.text && !st.calm; // the magpie on watch: only «nothing missed» to copy (2026-12-16)
  st.agentHot = !!r.marks?.length;
}
// The picked chat, or the ticked ones under "Several chats" (their names make the title of the toast and the status line)
function target(): (Choice & { ask: SummaryAsk }) | undefined {
  const c = chats.value.find(x => x.id === chat.value);
  if (c?.id !== '+') return c && { id: c.id, title: c.title, ask: channel.value ? { channel: true } : {} };
  const several = picked();
  if (!several.length) { say(s.value, t('summary.pickNone'), true); return; }
  return { id: c.id, title: several.map(x => x.title).join(', ').slice(0, 80), ask: { chats: several } };
}
// plain: the summary without AI (what waits for the user, issues, links, dates) instead of the AI's
async function run(asked?: string, plain = false) {
  const c = target(), st = s.value;
  if (!c) return;
  if (full.value) { refused.value = true; return; }
  st.mine = plain ? 'plain' : 'go'; st.running = true; st.copyShown = false; st.jiraText = ''; // the one clicked turns into «Stop»
  if (asked) { st.asked = asked; if (typed.value.trim() === asked) typed.value = ''; } // a question adds to the talk on screen
  else { st.talk = []; st.resume = ''; st.at = 0; setOut(st, ''); }
  const coded = !!asked && code.value && codeShown.value;
  const all = c.id === '?';
  say(st, t(all ? 'summary.searching' : plain ? 'summary.reading' : coded ? 'summary.askingCode' : asked ? 'summary.asking' : 'summary.running', { title: c.title }) + (props.summaryBackground ? ` ${t('summary.canClose')}` : ''));
  try {
    const r = await invoke('summary:run', c.id, all ? asked!.slice(0, 80) : c.title, st.period, { ...c.ask, question: asked, plain, history: asked ? plainTalk(st) : undefined, code: coded || undefined });
    show(st, r, c, asked);
    st.asked = '';
  } catch (e) {
    say(st, errorText(e), true);
    if (st === s.value && !typed.value) { typed.value = st.asked; st.asked = ''; } // to ask again, or elsewhere
  }
  finally {
    st.running = false; st.mine = null; void checkAi();
    const p = st.later; st.later = undefined;
    if (p) bring(st, p, true);
    if (st.held) { say(st, st.held, true); st.held = ''; }
  }
}
// Without AI the summary without AI is the main button, and the question and the AI's own summary go
async function checkAi() {
  const now = await invoke('status:get');
  aiOff.value = !!now.aiOff;
  codeOk.value = !now.aiOff && now.ai.some(a => a.id === 'claude' && a.ready);
  agentsFound.value = now.agent; // as the cards: one only sending at once, not chosen, is no agent there (2026-12-16)
  if (!Object.values(states).some(x => x.running)) ready.value = now.ready;
  known.value = true;
}
void checkAi();
addEventListener('focus', checkAi);
const stop = () => invoke('summary:stop', chat.value);
const go = (plain: boolean) => (s.value.running ? stop() : run(undefined, plain));
// «Ask»: a question about the same chat and period instead of a summary; over all the chats it is the only button, so it turns into «Stop»
const askStops = computed(() => s.value.running && chat.value === '?');
const ask = () => { const q = question.value.trim(); if (q && !askDisabled.value) void run(q); };
const handing = computed(() => Object.values(states).some(x => x.side.handoff)); // one at a time: they share the clipboard
// Without AI: the same request (with the question, if one is typed) goes to the clipboard and the AI chat site opens
async function handoff() {
  const c = target(), st = s.value;
  if (!c) return;
  st.side.handoff = true; aside(st, t('summary.reading', { title: c.title }));
  try { await invoke('summary:handoff', c.id, c.title, st.period, { ...c.ask, question: question.value.trim() || undefined }); aside(st, t('summary.handoffDone')); }
  catch (e) { failed(st, e); }
  finally { st.side.handoff = false; }
}
// "Look into it in the agent": this chat and period, with the talk so far, to the user's AI agent in the project folder
async function agent() {
  const c = target(), st = s.value;
  if (!c || c.id.length < 2) return;
  st.side.agent = true; aside(st, t('summary.reading', { title: c.title }));
  try { aside(st, t('card.agentDone', { name: await invoke('summary:agent', c.id, c.title, st.period, { history: plainTalk(st), question: question.value.trim() || undefined }) })); }
  catch (e) { failed(st, e); }
  finally { st.side.agent = false; }
}
// «Продовжити в Claude»: the code answer's session in a terminal, in the project folder
async function carryOn() { const st = s.value; try { await invoke('summary:resume', st.resume); } catch (e) { say(st, errorText(e), true); } }
// «Відповісти в чат»: the last answer about this one chat becomes reply variants in «Відповіді»
const replyShown = computed(() => s.value.talkShown && s.value.talk.length > 0 && chat.value.length > 1 && !channel.value && !aiOff.value);
async function reply() {
  const st = s.value, { title } = choice(st.id);
  if (st.side.reply) return; // one at a time: a second click would make a second card or a second AI run
  st.side.reply = true; aside(st, t('summary.replying', { title }));
  try { await invoke('summary:reply', chat.value, title, st.talk.at(-1)!.a); aside(st, t('summary.answer', { title })); }
  catch (e) { failed(st, e); }
  finally { st.side.reply = false; }
}
async function copy() {
  await navigator.clipboard.writeText(v.value.talk.length ? v.value.talk.map(x => `${x.q}\n${x.a}`).join('\n\n') : v.value.outText);
  copyLabel.value = t('summary.copied'); setTimeout(() => { copyLabel.value = t('summary.copy'); }, 1500);
}
// «Очистити»: the result or the talk on screen, and the summary the app keeps for this chat
const clearShown = computed(() => !working(v.value) && !!(v.value.outText || v.value.talk.length));
function clear() { const { id, period, asked } = v.value; states[id] = { ...fresh(id), period, asked }; void invoke('summary:clear', id); }
</script>

<template>
  <PanelHead tab="summary" @again="toOpen(true)" />
  <main>
    <div class="row">
      <select id="chat" :aria-label="t('summary.chat')" v-model="chat">
        <option v-if="!chats.length" value="">{{ t('summary.loading') }}</option>
        <option v-for="c in chats.filter(x => x.type !== 'channel')" :key="c.id" :value="c.id">{{ named(c) }}</option>
        <optgroup v-if="chats.some(x => x.type === 'channel')" :label="t('summary.channels')"><option v-for="c in chats.filter(x => x.type === 'channel')" :key="c.id" :value="c.id">{{ named(c) }}</option></optgroup>
      </select>
      <select id="period" :hidden="chat === '?' || chat === '='" :title="t('summary.period')" v-model="s.period" :disabled="s.running || chat === '*' || chat === '!' || chat === '#'" @change="periodChanged">
        <option v-for="p in periods" :key="p" :value="p">{{ t(`summary.${p}`) }}</option>
      </select>
    </div>
    <Nest v-if="chat === '#'" :jira-url="jiraUrl" />
    <Decisions v-else-if="chat === '='" />
    <template v-else-if="known && chats.length">
    <fieldset id="pick" :hidden="chat !== '+'" :disabled="s.running"><p>{{ t('summary.pickHint') }}</p><div id="picklist">
      <label v-for="c in list" :key="c.id"><input type="checkbox" :value="c.id" :checked="ticked.includes(c.id)" @change="tick($event, c.id)">{{ c.title }}</label>
    </div></fieldset>
    <div class="row" :hidden="chat === '?'">
      <button :class="['go', { running: s.mine === 'go' }]" id="go" :disabled="goDisabled" :hidden="!ready" @click="go(false)"><span>{{ t('summary.go') }}</span><span>{{ t('summary.stop') }}</span></button>
      <button id="plain" :class="{ go: !ready, running: s.mine === 'plain' }" :title="t('summary.plainTip')" :disabled="s.running && s.mine !== 'plain'" @click="go(true)"><span>{{ t('summary.plain') }}</span><span>{{ t('summary.stop') }}</span></button>
      <button id="handoff" :title="t('summary.handoffTip')" :hidden="aiOff" :disabled="handing" @click="handoff">{{ t('summary.handoff') }}</button>
      <button id="agent" :class="{ hot: s.agentHot }" :title="t('card.agentTip')" :hidden="agentHidden" :disabled="s.running || s.side.agent" @click="agent">{{ t('summary.agent') }}</button>
    </div>
    <div class="row" :hidden="!ready"><input id="question" maxlength="500" :placeholder="t(chat === '?' ? 'summary.allPh' : 'summary.askPh')" v-model="question" @keydown.enter="ask"><label id="codeBox" :hidden="!codeShown" :title="t('summary.codeTip')"><input type="checkbox" id="code" v-model="code" :disabled="s.running">{{ t('summary.code') }}</label><button id="ask" :class="{ running: askStops }" :disabled="askDisabled && !askStops" @click="askStops ? stop() : ask()"><span>{{ t('summary.ask') }}</span><span>{{ t('summary.stop') }}</span></button></div>
    <div class="statusline"><span class="spin" id="spin" :hidden="!working(v)"></span><span id="status" :class="{ error: refused || v.statusError }">{{ statusLine }}</span></div>
    <div id="out" :key="v.id" ref="outEl" :class="{ calm: v.calm }"><template v-if="v.talkShown"><template v-for="(x, i) in v.talk" :key="i"><div class="q">{{ x.q }}</div><div class="a"><Cited :text="x.a" :refs="x.refs" /></div></template></template><template v-else><img v-if="v.calm && magpie" class="magpie" :src="magpie" alt=""><b v-if="v.calm">{{ t('teams.pickTitle') }}</b><Cited :text="v.outText" :refs="v.outRefs" /></template></div>
    <div class="row" id="jira"><button v-for="k in jiraKeys" :key="k" class="chip" @click="invoke('open:jira', k)">{{ k }} ↗</button></div>
    <div class="row"><button id="copy" :hidden="!v.copyShown" @click="copy">{{ copyLabel }}</button><button id="clear" :hidden="!clearShown" :title="t('summary.clearTip')" @click="clear">{{ t('summary.clear') }}</button><button id="resume" :hidden="!s.resume" :title="t('summary.resumeTip')" @click="carryOn">{{ t('summary.resume') }}</button><button id="reply" :hidden="!replyShown" :disabled="s.running || s.side.reply" :title="t('summary.replyTip')" @click="reply">{{ t('summary.reply') }}</button></div>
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
