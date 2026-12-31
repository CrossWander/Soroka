// "Takes questions itself" (docs/superpowers/specs/2026-12-31-takes-questions-design.md): a new personal message, or a post of a chosen channel, that asks
// about the code gets its answer looked up by Claude Code, and the answer waits on a card for the user's «Надіслати». Nothing is written to a chat or a
// thread, opened or marked read here: this file has no way to send. The rules are in takeRules.ts, the look in takeLook.ts. The log has counts, limits
// and seconds, no name and no word.
import fs from 'node:fs';
import { powerMonitor } from 'electron';
import type * as teams from './teams';
import * as store from './store';
import { t } from './i18n';
import { errorText, log, saveState, settings, state, waiting, type Draft } from './base';
import { aiSkipped, forAi, lastHidden, listed, quiet, requestDone, screenBusy, skippedAuthor, teamsNote } from './filters';
import { isHanded, isMark, newer } from './later';
import { chatKey, postKey } from './channelPost';
import { byQuestion } from './handoff';
import { aiInfo, askAi, when } from './aiuse';
import { line, other } from './cite';
import { aboutCode, begunToday, GIVE_UP, isAnswer, LATE, next, others, overLimit, sortRequest, type Item, type Place } from './takeRules';
import { lookInto } from './takeLook';
import { addDraft, agentCard, draftsChanged, isSending } from './drafts';
import { callHere, status } from './pageLoad';
import type { StoreMessage } from './storePage';
import type { Take } from './shared/drafts';

const TALK = 2 * 3_600_000, ASKED = 10 * 60_000, SHOWN = 400; // the talk Claude reads and the question on the card: messages no further apart; its characters there
let stop: AbortController | undefined, doing = ''; // the run going on, and what it is at: «direct» or a channel's id
let atWork = 0; // when it last could work: a while ago means a call, an absence, quiet hours

const sources = () => (settings.aiOff ? [] : [...(settings.takeDirect ? ['direct'] : []), ...settings.takeChannels.map(c => c.id)]);
const sourceOf = (i: Item) => (i.place === 'direct' ? 'direct' : i.conv);
const free = async () => status === 'ready' && settings.presenceDays.includes(new Date().getDay()) && !quiet() && powerMonitor.getSystemIdleState(60) === 'active'
  && aiInfo.some(i => i.id === 'claude' && i.ready) && fs.existsSync(settings.projectDir) && !(await callHere());
const over = (i: Item) => {
  const limit = overLimit(state.takes.items, i, Number(settings.takePerDay), Date.now());
  if (limit) log(`takes: a ${KIND[i.place]} left, over the limit (${limit})`);
  return !!limit;
};
export const takenToday = () => begunToday(state.takes.items, Date.now()).length;

const KIND = { direct: 'personal message', common: 'post', own: 'post' };
type Count = 'seen' | 'in' | 'due' | 'under' | 'others' | 'looks' | 'cards' | 'sent' | 'changed' | 'dismissed' | 'handed' | 'answered';
// A line of the log for each thing that happens, with the day's counts of its kind: the trial is read by them (the design, «The trial»)
function tell(place: Place, what: string, ...counts: (Count | '' | false)[]) {
  const { takes } = state, day = new Date().toDateString();
  if (takes.day !== day) Object.assign(takes, { day, count: {} });
  for (const c of counts) if (c) takes.count[`${place} ${c}`] = (takes.count[`${place} ${c}`] ?? 0) + 1;
  log(`takes: a ${KIND[place]} ${what}; today ${Object.entries(takes.count).filter(([k]) => k.startsWith(place)).map(([k, n]) => `${k.slice(place.length + 1)} ${n}`).join(', ')}`);
  saveState();
}

// At each look of the watcher at the chats, and at once when the setting changes. One run at a time: a look may take 5 minutes, what comes meanwhile waits
export async function takeQuestions(): Promise<void> {
  const { takes } = state, now = Date.now(), on = sources();
  const gone = Object.keys(takes.on).filter(k => !on.includes(k)), fresh = on.filter(k => !takes.on[k]);
  for (const k of gone) { delete takes.on[k]; for (const i of takes.items) if (sourceOf(i) === k) i.step = 'done'; } // on again, it starts from then
  for (const k of fresh) takes.on[k] = now;
  if (gone.length || fresh.length) saveState();
  if (gone.some(k => !doing || k === doing)) stop?.abort(); // a look for another goes on
  if (!on.length) { atWork = 0; return; }
  try {
    if (!(await free())) return;
    const held = atWork ? now - atWork : 0, late = held > 2 * 60_000;
    if (!stop || !late) atWork = now; // a run still going on: the next one takes up what came while it was held
    if (stop) return;
    const { signal } = stop = new AbortController();
    const each = async (source: string, work: () => Promise<unknown>) => { if (!signal.aborted && takes.on[source]) { doing = source; await work(); doing = ''; } };
    try {
      if (late) log(`takes: at work again after ${Math.round(held / 60_000)} min`);
      await marksDue(now);
      await closePosts();
      takes.items = takes.items.filter(i => now - i.at < 86_400_000);
      const from = now - (late ? LATE : GIVE_UP);
      for (const c of (await store.chats()) ?? []) await each('direct', async () => { if (fits(c) && c.lastAt! >= Math.max(takes.on.direct, from) && !covered(c.id, c.lastId!)) await sort(c, signal); });
      for (const { conv, msgs } of await posts(from)) await each(conv, () => sortPost(conv, msgs, signal));
      for (let i: Item | undefined; !signal.aborted && (i = takes.items.find(x => x.step === 'look')) && await free();) await each('direct', () => look(i!, signal));
      for (const i of takes.items.filter(x => x.step === 'wait')) await each(i.conv, () => turn(i, signal));
    } finally { stop = undefined; doing = ''; }
  } catch (e) { log('takes:', errorText(e as Error)); }
}

// A one-on-one whose last word is a colleague's, by what the user set: «Не в ШІ», the people muted, «Лише від». One given to the agent with «↗» is the agent's
const fits = (c: teams.Chat) => c.type === 'direct' && !!c.lastId && !!c.lastAt && !c.lastMine && !teamsNote(c) && listed(c) && !aiSkipped(c.title, c.id) && !lastHidden(c) && !isHanded(chatKey(c.id));
const covered = (conv: string, mid: string) => state.takes.items.some(i => i.conv === conv && Number(i.mid) >= Number(mid));

// Is the newest message a question about the code? Every one gets its item, a «no» too: it is asked about once
async function sort(c: teams.Chat, signal: AbortSignal) {
  const msgs = (await store.history(c, 15))?.msgs, m = msgs?.at(-1);
  if (!msgs || m?.id !== c.lastId) return; // the list is ahead of the messages: the next look has it
  const i: Item = { key: chatKey(c.id), place: 'direct', conv: c.id, mid: m!.id, at: Number(m!.id), from: m!.from ?? '', step: 'done' };
  if (i.from && (await store.known([i.from]))?.has(i.from) && !over(i)) {
    if (await isQuestion(sortRequest(c.title, forAi(msgs).slice(-6).map(line), false), signal)) i.step = 'look';
    if (signal.aborted) return;
  }
  sorted(i);
}
const isQuestion = async (req: ReturnType<typeof sortRequest>, signal: AbortSignal) => aboutCode(await askAi(req, 'triageModel', AbortSignal.any([signal, AbortSignal.timeout(60_000)]), true)
  .catch(e => { log('takes: not sorted:', errorText(e)); return ''; }));
function sorted(i: Item) {
  state.takes.items.push(i);
  tell(i.place, i.step === 'done' ? 'is not taken' : 'is a question about the code', 'seen', i.step !== 'done' && 'in');
}

async function look(i: Item, signal: AbortSignal) {
  i.step = 'done'; // saved before the look begins: whatever stops it, it does not begin again
  const c = (await store.chats())?.find(x => x.id === i.conv), all = c && (await store.history(c, 100))?.msgs;
  const theirs = all?.slice(all.findLastIndex(m => m.mine) + 1) ?? [], mid = theirs.at(-1)?.id;
  if (!c || !mid || !fits(c) || Date.now() - i.at > LATE || over(i)) return saveState(); // answered, given to the agent or too old while it waited
  const before = Math.max(0, ...state.takes.items.filter(x => x !== i && x.conv === i.conv).map(x => Number(x.mid)));
  i.mid = mid; // what came after the sorting is in this look
  const asked = forAi(byQuestion(theirs, ASKED)), said = asked.filter(m => Number(m.id) > before).map(m => m.text).join('\n');
  await study(i, { title: c.title, asked, lines: forAi(byQuestion(all!, TALK)) }, { to: t('agent.toOne', { title: c.title }), last: cut(said, SHOWN), preview: c.preview, since: Number(mid) }, signal);
}

const cut = (s: string, max: number) => (s.length > max ? `${s.slice(0, max)}…` : s);
// The look itself and the card of what came out, unless it is needless by then. asked: the question, whose pictures are counted; lines: all Claude reads.
// thread: a post's as it was before the look, with others' answers in it when there are any
async function study(i: Item, { title, asked, lines, thread, answers }: { title: string; asked: teams.Message[]; lines: teams.Message[]; thread?: StoreMessage[]; answers?: StoreMessage[] },
  card: Pick<Draft, 'to' | 'last' | 'preview' | 'post'> & { since: number }, signal: AbortSignal) {
  const at = i.looked = Date.now(), pictures = asked.reduce((n, m) => n + (m.images?.length ?? 0), 0), second = !!answers?.length;
  saveState();
  const got = await lookInto({ title, pictures, second, lines: lines.map(m => ({ author: m.mine ? 'Me' : other(m.author) || 'Other', mine: m.mine, time: when(m.id), text: m.text, images: (m.images ?? []).map(() => '') })) }, signal);
  const later = await newer({ chatId: i.conv, post: card.post }, card.since).catch(() => null), now = thread && await store.thread(i.conv, i.mid);
  if (!thread && later?.length) i.mid = String(later.at(-1)!.at); // on this card: no question of its own
  const none = signal.aborted ? 'switched off' : later?.some(m => m.mine) ? 'the user wrote meanwhile' : isHanded(i.key) ? 'given to the agent meanwhile' : now && now[0]?.id !== i.mid ? 'deleted meanwhile'
    : !got.adds ? 'nothing to add' : got.why === 'none' ? 'the code does not tell' : got.why === 'failed' && 'it failed';
  const edited = now && thread.some(m => { const n = now.find(x => x.id === m.id); return n?.text !== m.text || n.subject !== m.subject; });
  const why: Take['why'] = got.why || (edited ? 'written' : undefined);
  tell(i.place, `had a look of ${Math.round((Date.now() - at) / 1000)} s, ${none ? `no card: ${none}` : `a card${got.answer ? '' : ' with no answer'}, ${got.files.length} files${why ? `: ${why}` : ''}`}`, 'looks', second && 'others', !none && 'cards');
  if (none) return;
  const n = addDraft({ chatId: i.conv, title, note: title, text: got.answer, kind: 'request', from: 'ai', project: 'Claude', ...card, ...(later?.length && { later }),
    take: { files: got.files, branch: got.branch, ...(pictures && { pictures }), ...(second && { adds: true, others: answers.map(m => ({ who: m.author, at: m.at })) }), ...(why && { why }) } });
  if (quiet() || screenBusy()) { state.drafts[n].hushed = true; saveState(); } else agentCard(n); // held: the watcher shows it after them
}

// ---------- posts of the chosen channels ----------
const nameOf = (conv: string) => store.places()[conv] || (settings.takeChannels.find(c => c.id === conv)?.title ?? '');
const whole = ({ reactions, ...m }: StoreMessage): teams.Message => ({ ...m, text: [m.subject, m.text].filter(Boolean).join('\n\n') });
// The threads whose post is new and has no item yet. A channel nobody wrote in since is not read at all
async function posts(from: number) {
  const { on, items } = state.takes, since = (id: string) => Math.max(on[id], from);
  const ids = Object.keys(on).filter(k => k !== 'direct' && (store.newest(k) || Infinity) >= since(k)), got = ids.length ? await store.channelThreads(ids, from) : null;
  return ids.flatMap(conv => (got?.read[conv]?.threads ?? []).filter(({ root, msgs: [m] }) => m?.id === root && !m.mine && Number(root) >= since(conv) && !items.some(i => i.conv === conv && i.mid === root))
    .map(({ msgs }) => ({ conv, msgs })));
}
// Nobody in the thread is on «Не в ШІ» or from outside, and the user has not given it to the agent with «↗»
async function mayTake(i: Item, msgs: StoreMessage[]) {
  if (isHanded(i.key) || aiSkipped(nameOf(i.conv), i.conv) || msgs.some(m => !m.mine && skippedAuthor(m.author, m.from))) return false;
  const known = await store.known([...new Set(msgs.map(m => m.from))]);
  return !!known && msgs.every(m => known.has(m.from));
}
async function sortPost(conv: string, msgs: StoreMessage[], signal: AbortSignal) {
  const [m] = msgs, title = nameOf(conv), i: Item = { key: postKey(conv, m.id), place: 'common', conv, mid: m.id, at: Number(m.id), from: m.from, step: 'done' };
  const like = { title, type: 'group', preview: `${m.author}: ${whole(m).text}` } as teams.Chat; // as its card's in watcher.ts: the people muted, «Лише від»
  if (whole(m).text && listed(like) && next(i, msgs, Date.now()) !== 'stop' && await mayTake(i, msgs) && !over(i)) {
    const theirs = others(msgs);
    if (await isQuestion(sortRequest(title, forAi(msgs.filter(x => !theirs.includes(x)).map(whole)).map(line), true), signal)) i.step = 'wait';
    if (signal.aborted) return;
  }
  sorted(i);
}
// A post that waits: for its 5 minutes, or for the answer of the one who took it
async function turn(i: Item, signal: AbortSignal) {
  const msgs = await store.thread(i.conv, i.mid), now = Date.now();
  if (msgs && i.due === undefined) { // the trial: Soroka's «taken» would be written now
    i.due = next({ ...i, place: 'own' }, msgs, now) === 'mark' ? now : 0;
    if (i.due) tell(i.place, 'would have been marked as taken', 'due');
  }
  const todo = next(i, msgs, now), theirs = msgs ? others(msgs) : [];
  if (todo === 'wait' || (todo !== 'stop' && !(await free()))) return; // a call has begun: after it
  i.step = 'done';
  if (todo === 'stop' || !msgs || now - i.at > LATE || !(await mayTake(i, msgs)) || over(i)) return tell(i.place, 'is left', !!theirs.length && 'others');
  const [m] = msgs, title = nameOf(i.conv), said = cut([m.subject, m.text].filter(Boolean).join(' — '), 200), lines = forAi(msgs.map(whole));
  const answers = theirs.filter(x => isAnswer(x.text)).filter((x, n, all) => all.findIndex(y => y.author === x.author) === n);
  await study(i, { title, asked: lines.slice(0, 1), lines, thread: msgs, answers }, { post: i.mid, to: t('drafts.thread', { title }), last: `${m.author}: ${said}`, since: Number(msgs.at(-1)!.id) }, signal);
}
// The trial: an hour after a mark would have been written, had somebody replied before it, whose reply had not come to this computer yet?
async function marksDue(now: number) {
  for (const i of state.takes.items) if (i.due && now - i.due >= 60 * 60_000) {
    const { due } = i, msgs = await store.thread(i.conv, i.mid);
    i.due = 0;
    if (msgs?.length && others(msgs).some(m => m.at < due)) tell(i.place, 'had a reply before the mark that came here after it', 'under'); else saveState();
  }
}
// A post's card goes once the user has answered in its thread themselves, or after a day untouched, as those of chats do (watcher.ts closeAnswered)
async function closePosts() {
  for (const [n, d] of waiting()) if (d.take && d.post) {
    const mine = !!(await store.thread(d.chatId, d.post))?.some(m => m.mine && Number(m.id) > (d.since ?? 0) && !isMark(m)), done = requestDone(d, '', mine, Date.now());
    if (!done || d.status !== 'pending' || isSending(n)) continue;
    d.status = done;
    takeEnded(d, done === 'answered' ? 'answered' : 'dismissed');
    draftsChanged();
  }
}

// How such a card ended (drafts.ts, watcher.ts)
export const takeEnded = (d: Pick<Draft, 'post'>, how: 'sent' | 'changed' | 'dismissed' | 'handed' | 'answered') => tell(d.post ? 'common' : 'direct', `had its card ${how}`, how);
