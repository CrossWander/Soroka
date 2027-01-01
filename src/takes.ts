// "Takes questions itself" (docs/superpowers/specs/2026-12-31-takes-questions-design.md): a question about the code in a channel or a chat the user chose gets
// its answer looked up by Claude Code, and the answer waits on a card for the user's «Надіслати». Where the user set it so (settings.ts TakeChannel does),
// Soroka also writes «Взяв у роботу» by itself, and there or where it answers by itself, that answer after a minute on a card. Both go by Teams' own command
// alone (sendDirect.ts), each once, saved before it goes; nothing is opened or marked read. Somebody else took it first: Soroka steps aside. The rules are in takeRules.ts, the look in takeLook.ts. The log
// has counts, limits and seconds, no name and no word.
import fs from 'node:fs';
import { powerMonitor } from 'electron';
import * as teams from './teams';
import * as store from './store';
import { t } from './i18n';
import { errorText, log, saveState, settings, state, waiting, type Draft } from './base';
import { aiSkipped, forAi, lastHidden, listed, quiet, requestDone, screenBusy, skippedAuthor, teamsNote } from './filters';
import { bySoroka, isHanded, isMark, itsMark, newer } from './later';
import { chatKey, postKey } from './channelPost';
import { byQuestion } from './handoff';
import { aiInfo, askAi, when } from './aiuse';
import { line, other } from './cite';
import { about, aboutCode, begunToday, checkRequest, checkVerdict, claimed, GIVE_UP, isAnswer, LATE, next, others, overLimit, promised, sortRequest, tookBefore, type Item, type Line, type Place } from './takeRules';
import { lookInto, type Look } from './takeLook';
import { addDraft, agentCard, draftsChanged, dropCard, isSending, minuteCard, minuteEnds, sendTaken } from './drafts';
import { sendDirect, takeBack } from './sendDirect';
import { quoteBy } from './quotes';
import { callHere, status } from './pageLoad';
import { takeKind, takeLimit, takeWait } from './shared/settings';
import type { StoreMessage } from './storePage';
import type { Take, TakeWhy } from './shared/drafts';

type Msg = teams.Message & { subject?: string };
const TALK = 2 * 3_600_000, ASKED = 10 * 60_000, SHOWN = 400; // the talk Claude reads and the question on the card: messages no further apart; its characters there
const SETTLE = 5000; // after its mark went, till Teams' data has what others wrote at that moment
const WORDS = 15, BUSY = 20; // in a group chat: what is shorter is not worth an AI's look («Привіт»); how many an hour are given one
let stop: AbortController | undefined, doing = ''; // the run going on, and the channel or the chat it is at
let atWork = 0; // when it last could work: a while ago means a call, an absence, quiet hours
let chats: teams.Chat[] = []; // as the last look had them

const sources = () => (settings.aiOff ? [] : settings.takeChannels.map(c => c.id));
const setFor = (conv: string) => settings.takeChannels.find(c => c.id === conv);
const placeOf = (conv: string): Place => setFor(conv)?.does ?? 'common';
const todo = (i: Item, thread: Line[] | null) => next(i, thread, Date.now(), takeWait(setFor(i.conv)) * 1000);
const may = (i: Item, what: 'mark' | 'own') => sources().includes(i.conv) && [what, 'own'].includes(placeOf(i.conv)); // written with no click only while the setting still says so
const postOf = (i: Item) => (takeKind(i.conv) === 'channel' ? i.post ?? i.mid : undefined); // the post whose thread it is in
const free = async () => status === 'ready' && settings.presenceDays.includes(new Date().getDay()) && !quiet() && powerMonitor.getSystemIdleState(60) === 'active'
  && aiInfo.some(i => i.id === 'claude' && i.ready) && fs.existsSync(settings.projectDir) && !(await callHere());
const over = (i: Item) => {
  const limit = overLimit(state.takes.items, i, Number(settings.takePerDay), takeLimit({ id: i.conv, ...setFor(i.conv) }), Date.now());
  if (limit) log(`takes: a ${kindOf(i.conv)} left, over the limit (${limit})`);
  return !!limit;
};
// How many questions today, by the channel's or the chat's id
export const takenToday = () => begunToday(state.takes.items, Date.now()).reduce<Record<string, number>>((n, i) => ({ ...n, [i.conv]: (n[i.conv] ?? 0) + 1 }), {});

const kindOf = (conv: string) => ({ channel: 'post', group: 'group message' } as Record<string, string>)[takeKind(conv)] ?? 'personal message';
type Count = 'seen' | 'in' | 'marked' | 'back' | 'late' | 'others' | 'looks' | 'cards' | 'own' | 'stopped' | 'sent' | 'changed' | 'dismissed' | 'handed' | 'answered';
// A line of the log for each thing that happens, with the day's counts of its kind
function tell(conv: string, what: string, ...counts: (Count | '' | false | undefined)[]) {
  const { takes } = state, day = new Date().toDateString(), kind = kindOf(conv);
  if (takes.day !== day) Object.assign(takes, { day, count: {} });
  for (const c of counts) if (c) takes.count[`${kind} ${c}`] = (takes.count[`${kind} ${c}`] ?? 0) + 1;
  log(`takes: a ${kind} ${what}; today ${Object.entries(takes.count).filter(([k]) => k.startsWith(kind)).map(([k, n]) => `${k.slice(kind.length + 1)} ${n}`).join(', ')}`);
  saveState();
}

// At each look of the watcher at the chats, and at once when the setting changes. One run at a time: a look may take 5 minutes, what comes meanwhile waits
export async function takeQuestions(): Promise<void> {
  const { takes } = state, now = Date.now(), on = sources();
  const gone = Object.keys(takes.on).filter(k => !on.includes(k)), fresh = on.filter(k => !takes.on[k]);
  for (const k of gone) delete takes.on[k]; // on again, it starts from then
  for (const i of takes.items) if (!on.includes(i.conv)) i.step = 'done';
  for (const k of fresh) takes.on[k] = now;
  if (gone.length || fresh.length) saveState();
  if (gone.some(k => !doing || k === doing)) stop?.abort(); // a look for another goes on
  for (const m of [...minutes]) if (!m.going) { if (!intact(m)) end(m); else if (!may(m.i, 'own')) unset(m); }
  if (!on.length) { atWork = 0; return; }
  try {
    if (!(await free())) return minutes.forEach(down);
    const held = atWork ? now - atWork : 0, late = held > 2 * 60_000;
    if (!stop || !late) atWork = now; // a run still going on: the next one takes up what came while it was held
    for (const i of takes.items) if (i.step === 'minute' && !minutes.some(m => m.i === i)) forUser(i, 'restart');
    await nextMinute();
    if (stop) return;
    const { signal } = stop = new AbortController();
    const each = async (source: string, work: () => Promise<unknown>) => { if (!signal.aborted && takes.on[source]) { doing = source; await work(); doing = ''; } };
    try {
      if (late) log(`takes: at work again after ${Math.round(held / 60_000)} min`);
      await closePosts();
      for (const i of takes.items) if (i.step === 'busy') i.step = 'wait'; // its look was cut short: turn() has the card
      takes.items = takes.items.filter(i => now - i.at < 86_400_000 || i.step !== 'done'); // an answer promised is still to come
      const from = now - (late ? LATE : GIVE_UP);
      chats = (await store.chats()) ?? [];
      for (const c of chats) await each(c.id, async () => {
        const since = Math.max(takes.on[c.id]!, from);
        if (fits(c)) { if (c.lastAt! >= since && !covered(c.id, c.lastId!)) await sort(c, signal); }
        else if (['group', 'meeting'].includes(c.type) && (c.lastAt ?? 0) >= since) await sortTalk(c.id, (await store.history(c, 100))?.msgs ?? [], since, signal);
      });
      for (const { conv, root, msgs } of await threads(from)) await each(conv, () => sortThread(conv, root, msgs, from, signal));
      const marks = async () => { for (const i of takes.items.filter(x => x.step === 'wait')) await each(i.conv, () => (i.marked ? yields(i) : mark(i))); };
      await marks(); // before the looks and after each, as they take minutes
      for (let i: Item | undefined; !signal.aborted && (i = takes.items.find(x => x.step === 'look')) && await free();) { await each(i.conv, () => look(i!, signal)); await marks(); }
      for (const i of takes.items.filter(x => x.step === 'wait')) { await each(i.conv, () => turn(i, signal)); if (i.step !== 'wait') await marks(); }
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
const THEIRS = 'is left: somebody is at it', MEANWHILE = 'somebody took it meanwhile';
// One word of an AI without tools; '' when it gives none
const word = (req: ReturnType<typeof sortRequest>, signal: AbortSignal, what: string) => askAi(req, 'triageModel', AbortSignal.any([signal, AbortSignal.timeout(60_000)]), true)
  .catch(e => { log(`takes: ${what}:`, errorText(e)); return ''; });
const isQuestion = async (req: ReturnType<typeof sortRequest>, signal: AbortSignal) => aboutCode(await word(req, signal, 'not sorted'));
function sorted(i: Item, theirs?: boolean) {
  state.takes.items.push(i);
  if (theirs) { i.theirs = true; return tell(i.conv, THEIRS, 'seen', 'others'); }
  tell(i.conv, i.step === 'done' ? 'is not taken' : 'is a question about the code', 'seen', i.step !== 'done' && 'in');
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
const NOTHING: Look = { answer: '', files: [], branch: '', adds: true, why: 'failed' };
// The look itself and what comes of it: a card, unless it is needless by then, or the minute before the answer goes by itself. asked: the question, whose pictures
// are counted; lines: all Claude reads. thread: the question and what came after, before the look, with others' answers in it when there are any; barred:
// no look, though an answer was promised: someone wrote there whose words start nothing, or the look was cut short by a restart
async function study(i: Item, { title, asked, lines, thread, answers, barred }: { title: string; asked: Msg[]; lines: Msg[]; thread?: Msg[]; answers?: Msg[]; barred?: boolean },
  card: Pick<Draft, 'to' | 'last' | 'preview' | 'post' | 'quote'> & { since: number }, signal: AbortSignal) {
  const at = i.looked = Date.now(), pictures = asked.reduce((n, m) => n + (m.images?.length ?? 0), 0), second = !!answers?.length, question = thread && card.post !== i.mid ? i.mid : undefined;
  saveState();
  const got = barred ? NOTHING : await lookInto({ title, pictures, second, question, lines: lines.map(m => ({ ...(m.id === question && { id: m.id }), author: m.mine ? 'Me' : other(m.author) || 'Other', mine: m.mine, time: when(m.id), text: m.text, images: (m.images ?? []).map(() => '') })) }, signal);
  const later = (await newer({ chatId: i.conv, post: card.post }, card.since).catch(() => null))?.filter(m => !bySoroka(m)), now = thread && await threadOf(i);
  if (later?.length) i[thread ? 'upto' : 'mid'] = String(later.at(-1)!.at); // on this card: no question of its own
  const gone = () => (signal.aborted ? 'switched off' : later?.some(m => m.mine) || now?.some(m => m.mine) ? 'the user wrote meanwhile' : isHanded(i.key) ? 'given to the agent meanwhile'
    : now && now[0]?.id !== i.mid ? 'deleted meanwhile' : !promised(i) && !!now && claimed(i, now) && MEANWHILE);
  const less = !promised(i) && (!got.adds ? 'nothing to add' : got.why === 'none' ? 'the code does not tell' : got.why === 'failed' && 'it failed'); // after a mark there is always a card: an answer was promised
  let why: Take['why'] = got.why || (!got.adds ? 'answered' : now && changed(thread, now) ? 'written' : undefined);
  const itself = !gone() && i.place === 'own' && !!i.marked && !!got.answer && !second && !pictures && may(i, 'own') && (!now || await mayTake(i, now)); // of pictures not seen the usual card tells
  if (itself && !why) why = !now || i.unmarked ? 'command' : later?.length || now.length !== thread.length || others(now).length ? 'written' : !got.files.length ? 'files' : /https?:\/\//i.test(got.answer) ? 'link' : await checked(asked, got.answer, signal);
  const none = gone() || less, late = !!i.marked && !i.unmarked && !!now && others(now).some(m => Number(m.id) < i.marked!);
  i.step = 'done';
  if (none === MEANWHILE) i.theirs = true;
  tell(i.conv, `had a look of ${Math.round((Date.now() - at) / 1000)} s, ${none ? `no card: ${none}` : `a card${itself && !why ? ' for a minute' : got.answer ? '' : ' with no answer'}, ${got.files.length} files${why ? `: ${why}` : ''}`}`, 'looks', second && 'others', !none && 'cards', late && 'late');
  if (none) return;
  const n = addDraft({ chatId: i.conv, title, note: title, text: got.answer, kind: 'request', from: 'ai', project: 'Claude', ...card, ...(later?.length && { later }),
    take: { files: got.files, branch: got.branch, ...(pictures && { pictures }), ...(i.unmarked ? { unmarked: i.unmarked } : i.marked && { marked: i.marked }), ...(second && got.adds && { adds: true }),
      ...(second && { others: answers.map(m => ({ who: m.author, at: Number(m.id) })) }), ...(why && { why }) } });
  if (!itself || why) return show(n);
  Object.assign(i, { step: 'minute', draft: n });
  minutes.push({ i, n, text: got.answer, words: `${t('take.head', { branch: got.branch && t('take.branch', { branch: got.branch }) })}\n${got.answer}`, thread: now! });
  saveState();
  await nextMinute();
}
const show = (n: string) => { if (quiet() || screenBusy()) { state.drafts[n].hushed = true; saveState(); } else agentCard(n); }; // held: the watcher shows it after them
const changed = (was: Msg[], now: Msg[]) => was.some(m => { const n = now.find(x => x.id === m.id); return n?.text !== m.text || n.subject !== m.subject; });
// The second look at an answer before it goes with no click; undefined: it may
async function checked(asked: Msg[], answer: string, signal: AbortSignal): Promise<TakeWhy | undefined> {
  const verdict = checkVerdict(await word(checkRequest(forAi(asked).map(m => m.text).join('\n'), answer), signal, 'not checked'));
  return verdict === 'ok' ? undefined : verdict;
}

// ---------- channels and group chats ----------
const nameOf = (conv: string) => store.places()[conv] || chats.find(c => c.id === conv)?.title || (setFor(conv)?.title ?? '');
const plain = ({ reactions, ...m }: StoreMessage | teams.Message): Msg => m;
const whole = (m: Msg): Msg => ({ ...m, text: [m.subject, m.text].filter(Boolean).join('\n\n') });
// The question first, then what came after it; null: not to be read now
async function allOf(i: Item) {
  const post = postOf(i), all: (StoreMessage | teams.Message)[] | null | undefined = post ? await store.thread(i.conv, post) : (await store.history({ id: i.conv }, 2000, { since: Number(i.mid) }))?.msgs;
  return all ? all.slice(all.findIndex(m => m.id === i.mid)).map(plain) : null;
}
// The same but for what Soroka wrote there by itself
async function threadOf(i: Item) {
  const all = await allOf(i), byHand = (m: Msg) => !promised(i) && isMark(m) && (!m.replyTo || marksIt(i, all!, m)); // Soroka did not mark it: a mark there is the user's, but for one that quotes another question
  return all?.filter(m => !bySoroka(m) || byHand(m)) ?? null;
}
// Is it a «taken» mark of this question: under a post any is, in a group chat one that quotes the asker's words
const marksIt = (i: Item, all: Msg[], m: Msg) => isMark(m) && (!!postOf(i) || all.some(x => !x.mine && x.from === all[0]!.from && m.replyTo === x.author && teams.isShown(m.quote ?? '', x.text)));
// The threads with something new in them. A channel nobody wrote in since is not read at all
async function threads(from: number) {
  const { on } = state.takes, ids = Object.keys(on).filter(k => takeKind(k) === 'channel' && (store.newest(k) || Infinity) >= Math.max(on[k]!, from)), got = ids.length ? await store.channelThreads(ids, from) : null;
  return ids.flatMap(conv => (got?.read[conv]?.threads ?? []).map(({ root, msgs }) => ({ conv, root, msgs: msgs.map(plain) })));
}
// Nobody there is on «Не в ШІ» or from outside, and the user has not given it to the agent with «↗»
async function mayTake(i: Item, msgs: Msg[]) {
  if (isHanded(i.key) || aiSkipped(nameOf(i.conv), i.conv) || msgs.some(m => !m.mine && skippedAuthor(m.author, m.from))) return false;
  const known = await store.known([...new Set(msgs.map(m => m.from ?? ''))]);
  return !!known && msgs.every(m => known.has(m.from ?? ''));
}
// Nobody from outside is in that group chat, as far as Teams' data tells: they would read what Soroka writes there by itself.
// Of a chat Teams has not loaded the people of, its data names the user alone: who reads there is not known, so no
async function ours(conv: string) {
  if (takeKind(conv) !== 'group') return true;
  const people = store.members(conv), all = (await store.history({ id: conv }, 100))?.msgs, ids = all && [...new Set([...people, ...all.flatMap(m => m.from ?? [])])], known = ids && await store.known(ids);
  return people.length > 1 && !!known && ids.every(id => known.has(id));
}
// A post that is new, or what is asked further under one that Soroka answered by itself
async function sortThread(conv: string, root: string, msgs: Msg[], from: number, signal: AbortSignal) {
  const since = Math.max(state.takes.on[conv]!, from), [m] = msgs, had = state.takes.items.find(i => i.conv === conv && i.mid === root && !i.post);
  if (had) return had.answered ? sortTalk(conv, msgs, Math.max(since, Number(had.upto) + 1), signal, root) : undefined;
  if (m?.id !== root || m.mine || Number(root) < since) return;
  const theirs = others(msgs as (Msg & { from?: string })[]);
  await sortNew({ key: postKey(conv, root), place: placeOf(conv), conv, mid: root, at: Number(root), from: m.from ?? '', step: 'done' }, whole(m).text, msgs, msgs.filter(x => !theirs.includes(x)).map(whole), signal);
}
// What people wrote since then in a group chat, or in that post's thread, cut into questions: one person's messages no more than 10 minutes apart, from
// the first that no question covers yet. While one of theirs waits, what they add belongs to it
async function sortTalk(conv: string, msgs: Msg[], since: number, signal: AbortSignal, post?: string) {
  const { items } = state.takes, had = items.filter(i => i.conv === conv && i.post === post), asked: Msg[][] = [];
  for (const m of msgs) {
    if (m.mine || !m.from || Number(m.id) < since || had.some(i => i.from === m.from && (i.step !== 'done' || Number(i.upto ?? i.mid) >= Number(m.id)))) continue;
    const left = had.findLast(i => i.from === m.from && i.theirs && Number(m.id) - Number(i.upto ?? i.mid) < ASKED);
    if (left) { left.upto = m.id; continue; } // more of what somebody else took
    const same = asked.findLast(q => q[0]!.from === m.from);
    if (same && Number(m.id) - Number(same.at(-1)!.id) < ASKED) same.push(m); else asked.push([m]);
  }
  for (const q of asked) {
    const from = q[0]!.from!, mid = q[0]!.id, upto = q.at(-1)!.id, said = q.map(m => m.text).join('\n'), now = Date.now();
    if (signal.aborted || teams.plain(said).length < WORDS) continue;
    // written to by itself once, then by the user, or left to who took it: what the same person asks within an hour of it is most likely about it
    const place = post || had.some(i => i.from === from && now - (i.answered ?? i.marked ?? (i.theirs ? i.at : 0)) < 60 * 60_000) ? 'common' : placeOf(conv);
    const i: Item = { key: post ? postKey(conv, post) : chatKey(conv), place, conv, mid, upto, at: Number(upto), from, step: 'done', ...(post && { post }) };
    await sortNew(i, said, msgs.slice(msgs.findIndex(m => m.id === mid)).filter(m => !bySoroka(m)), msgs.slice(0, msgs.findIndex(m => m.id === upto) + 1).slice(-8), signal);
  }
}
// thread: the question and what came after it; lines: what the AI that sorts reads
async function sortNew(i: Item, said: string, thread: Msg[], lines: Msg[], signal: AbortSignal) {
  const title = nameOf(i.conv), like = { title, type: 'group', preview: `${thread[0]!.author}: ${said}` } as teams.Chat; // as its card's in watcher.ts: the people muted, «Лише від»
  // ponytail: a chat livelier than that is mostly talk; past it nothing is sorted till the hour is over
  const busy = state.takes.items.filter(x => x.conv === i.conv && Date.now() - x.at < 60 * 60_000).length >= BUSY;
  if (said && !busy && listed(like) && todo(i, thread) !== 'stop' && await mayTake(i, thread) && !over(i)) {
    if (await isQuestion(sortRequest(title, forAi(lines).map(line), takeKind(i.conv) === 'channel'), signal)) i.step = 'wait';
    if (signal.aborted) return;
  }
  sorted(i, claimed(i, thread));
}
// The message of a question in a group chat that an answer quotes: the first that asks, else the longest
const quoteOf = (i: Item, asked: Msg[]) => (postOf(i) ? undefined : quoteBy(i.conv, (asked.find(m => m.text.includes('?')) ?? asked.reduce((a, b) => (b.text.length > a.text.length ? b : a))).id));
// «Взяв у роботу», where Soroka takes questions by itself and nobody else took this one in the time set. Once, and only by Teams' own command
async function mark(i: Item) {
  if (i.marked || (i.place !== 'mark' && i.place !== 'own')) return;
  const ready = async () => {
    const msgs = await threadOf(i);
    if (!msgs || todo(i, msgs) !== 'mark' || !(await free())) return;
    const taken = Date.now() - i.at <= LATE && await mayTake(i, msgs), all = taken && await ours(i.conv), set = may(i, 'mark');
    if (!set || (taken && !all)) { // set otherwise since, or outsiders read there
      if (set) log(`takes: a ${kindOf(i.conv)} gets a card only: somebody from outside is there, or Teams has not loaded its people`);
      i.place = 'common';
      return saveState();
    }
    if (taken && !over(i)) return msgs;
    i.step = 'done';
    tell(i.conv, 'is left');
  };
  const msgs = await ready();
  if (!msgs) return;
  const post = postOf(i), theirs = others(msgs), quote = await quoteOf(i, msgs.filter(m => !theirs.includes(m)));
  let still = true;
  const begin = async () => { still = !!(await ready()); if (still) { i.marked = Date.now(); saveState(); } return still; };
  // in a group chat without the quote nobody would know what is taken
  const how = !post && !quote ? 'no' : await sendDirect({ id: i.conv, title: nameOf(i.conv) }, itsMark(!post), [], quote, post, begin).then(sent => !sent && 'no', e => { log('takes: the mark:', errorText(e)); return e.unsure ? 'unsure' : 'no'; });
  if (!still) return; // something came up while it waited for its turn with Teams
  i.marked ??= Date.now();
  if (how) i.unmarked = how;
  tell(i.conv, how === 'unsure' ? 'may be marked as taken: Teams did not say' : how ? 'is not marked as taken: Teams gave no way to' : 'is marked as taken', !how && 'marked');
  if (!how) setTimeout(() => void takeQuestions(), SETTLE + 1000);
}
// Whether a question Soroka marked is to wait yet, or is not its own any more: a «taken» of somebody else came before that mark, and Teams' data did not have
// it as the mark went. Then Soroka takes its mark back and leaves the question to them; to a later one it does not. Its mark is the only message that can be it, written
// within a minute of that time: the user may have typed the same words. None or several: nothing is deleted. Tried once; gone after all, it was taken back
async function yields(i: Item) {
  if (!i.marked || i.unmarked) return false;
  if (Date.now() - i.marked < SETTLE) return true;
  const all = await allOf(i);
  if (all?.[0]?.id !== i.mid) return false;
  const own = all.filter(m => marksIt(i, all, m) && Math.abs(Number(m.id) - i.marked!) < 60_000);
  if (i.theirs ? own.length : own.length !== 1 || !tookBefore(i, all, own[0]!.id)) return false;
  if (!i.theirs) {
    const done = await takeBack(i.conv, own[0]!.id);
    i.theirs = true;
    if (!done) return false;
  }
  Object.assign(i, { step: 'done', upto: all.at(-1)!.id });
  tell(i.conv, 'has its mark taken back: somebody took it first', 'back', 'others');
  return true;
}
// A question that waits: for somebody else to take it, or after the mark for the asker's last word
async function turn(i: Item, signal: AbortSignal) {
  if (await yields(i)) return;
  const msgs = await threadOf(i), now = Date.now(), then = todo(i, msgs), theirs = msgs ? others(msgs) : [];
  if (then === 'wait' || then === 'mark' || (then !== 'stop' && !(await free()))) return; // a call has begun: after it
  i.step = 'done';
  const barred = !!msgs && then !== 'stop' && !(await mayTake(i, msgs));
  if (!msgs || then === 'stop' || (barred && (!i.marked || isHanded(i.key))) || (!i.marked && (now - i.at > LATE || over(i)))) {
    const took = msgs?.[0]?.id === i.mid && !promised(i) && claimed(i, msgs);
    if (took) Object.assign(i, { theirs: true, upto: msgs.at(-1)!.id });
    return tell(i.conv, took ? THEIRS : 'is left', !!theirs.length && 'others');
  }
  if (i.marked) i.step = 'busy';
  i.upto = msgs.at(-1)!.id;
  const [m] = msgs, title = nameOf(i.conv), post = postOf(i), root = post === i.mid, asked = msgs.filter(x => !theirs.includes(x)).map(whole);
  const said = root ? cut([m!.subject, m!.text].filter(Boolean).join(' — '), 200) : cut(asked.map(x => x.text).join('\n'), SHOWN);
  const answers = about(i, msgs).filter(x => isAnswer(x.text)).filter((x, n, all) => all.findIndex(y => y.author === x.author) === n), quote = await quoteOf(i, asked);
  await study(i, { title, asked, lines: forAi((root ? msgs : await talkOf(i, msgs)).map(whole)), thread: msgs, answers, barred: barred || !!i.looked },
    { ...(post ? { post } : { quote, preview: chats.find(c => c.id === i.conv)?.preview }), to: t(post ? 'drafts.thread' : 'agent.toMany', { title }), last: `${m!.author}: ${said}`, since: Number(i.upto) }, signal);
}
// The talk a question in a group chat, or under a post, is in: before it too. Nobody's words from outside are in it
async function talkOf(i: Item, msgs: Msg[]) {
  const all = i.post ? (await store.thread(i.conv, i.post))?.map(plain) : byQuestion((await store.history({ id: i.conv }, 100))?.msgs ?? [], TALK).map(plain);
  const known = all && await store.known([...new Set(all.map(m => m.from ?? ''))]);
  return all?.some(m => m.id === i.mid) ? all.filter(m => m.mine || known?.has(m.from ?? '')) : msgs;
}
// A post's card goes once the user has answered in its thread themselves, or after a day untouched, as those of chats do (watcher.ts closeAnswered)
async function closePosts() {
  for (const [n, d] of waiting()) if (d.take && d.post) {
    const mine = !!(await store.thread(d.chatId, d.post))?.some(m => m.mine && Number(m.id) > (d.since ?? 0) && !bySoroka(m)), done = requestDone(d, '', mine, Date.now());
    if (!done || d.status !== 'pending' || isSending(n)) continue;
    d.status = done;
    takeEnded(d, done === 'answered' ? 'answered' : 'dismissed');
    draftsChanged();
  }
}

// ---------- the minute before an answer goes by itself ----------
// n: its card in «Відповіді»; text: the answer there, words: all that goes; thread: the question and what came after, as the answer was looked up for.
// up: its card is on screen or next; going: the minute is over, the last checks and the send; sent: past them, not to be stopped any more
type Minute = { i: Item; n: string; text: string; words: string; thread: Msg[]; up?: object; going?: Promise<void>; sent?: true; timer?: NodeJS.Timeout };
let minutes: Minute[] = []; // one card at a time, the rest wait. In memory: after a restart the user sends
const drop = (m: Minute) => { if (!m.up) return; m.up = undefined; clearTimeout(m.timer); dropCard(m.n); };
const down = (m: Minute) => { if (!m.going) drop(m); }; // for a while: the minute begins anew
function end(m: Minute) {
  minutes = minutes.filter(x => x !== m);
  drop(m);
  m.i.step = 'done';
  saveState();
  void nextMinute().catch(e => log('takes:', errorText(e)));
}
async function nextMinute(): Promise<void> {
  if (!minutes.length || !(await free()) || screenBusy() || minutes.some(m => m.up)) return;
  const m = minutes[0], up = {};
  if (!m) return;
  if (!intact(m)) return end(m);
  if (Date.now() - m.i.at > LATE) return forUser(m.i, 'late');
  m.up = up;
  // from when the user can see it; under the mouse it stands still, and begins anew. Forgotten there, it lets the other cards come
  const count = (on: boolean) => {
    if (m.up !== up || m.going) return;
    const due = Date.now() + 60_000;
    clearTimeout(m.timer);
    m.timer = setTimeout(on ? () => { if (Date.now() < due + 5000) void goes(m); else down(m); } : () => down(m), on ? 60_000 : 10 * 60_000); // late: the computer slept, nobody saw it
    minuteEnds(m.n, on ? due : null);
  };
  const stopped = () => { if (m.up !== up || m.sent) return; end(m); tell(m.i.conv, 'had its answer stopped by the user', 'stopped'); };
  minuteCard(m.n, m.words, { up: () => count(true), held: on => count(!on), now: () => goes(m, true), stop: stopped });
}
const intact = (m: Minute) => { const d = state.drafts[m.n]; return d?.status === 'pending' && d.text === m.text && !d.remindAt && !d.busy && !d.variants?.length && !isSending(m.n); }; // the user has not taken it up in «Відповіді»
// The answer stays with the user, on its usual card, with why it did not go
function forUser(i: Item, why?: TakeWhy) {
  const m = minutes.find(x => x.i === i), d = state.drafts[i.draft!];
  if (m) end(m); else i.step = 'done';
  if (d?.status === 'pending') { if (why) d.take!.why = why; draftsChanged(); show(i.draft!); }
  tell(i.conv, `waits for the user's click${why ? `: ${why}` : ''}`);
}
const unset = (m: Minute) => (sources().includes(m.i.conv) ? forUser(m.i) : end(m)); // no longer by itself there: the user's click, or nothing at all
// What is done instead of the send, when something stands in its way now
async function hindered(m: Minute, clicked: boolean): Promise<(() => void) | undefined> {
  const { i } = m;
  if (!clicked && (!(await free()) || screenBusy())) return () => drop(m); // after the call or the absence, a minute anew
  const now = await threadOf(i), clear = !!now && await mayTake(i, now) && await ours(i.conv);
  if (!minutes.includes(m)) return () => {}; // stopped meanwhile
  if (!intact(m) || now?.some(x => x.mine) || isHanded(i.key)) return () => end(m); // the user is at it, their word closes the card, as any; or the agent
  if (!may(i, 'own')) return () => unset(m);
  if (!now || now.length !== m.thread.length || changed(m.thread, now)) return () => forUser(i, now ? 'written' : 'command');
  if (Date.now() - i.at > LATE && !clicked) return () => forUser(i, 'late');
  return clear ? undefined : () => forUser(i);
}
// The minute is over, or the user pressed «Надіслати зараз» (clicked): the last look, then the one send
const goes = (m: Minute, clicked = false) => (m.going ??= last(m, clicked).finally(() => { m.going = undefined; }));
async function last(m: Minute, clicked: boolean) {
  const { i, n } = m;
  clearTimeout(m.timer);
  try {
    let instead = await hindered(m, clicked);
    // once more as its turn with Teams comes: a long send, or a chat being opened, may be before it
    const begin = async () => {
      if ((instead = await hindered(m, clicked))) return false;
      m.sent = true;
      i.step = 'done'; i.answered = Date.now();
      saveState();
      return true;
    };
    if (instead || !(await sendTaken(n, m.words, begin))) { delete i.answered; return (instead ?? (() => forUser(i, 'command')))(); }
    tell(i.conv, clicked ? 'was answered on the user\'s click in its minute' : 'was answered by itself', 'own');
  } catch (e) { log('takes: the answer:', errorText(e as Error)); } // its card says it: drafts.ts sendTaken
  if (minutes.includes(m)) end(m);
}

// How such a card ended (drafts.ts, watcher.ts)
export const takeEnded = (d: Pick<Draft, 'chatId'>, how: 'sent' | 'changed' | 'dismissed' | 'handed' | 'answered') => tell(d.chatId, `had its card ${how}`, how);
