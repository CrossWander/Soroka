// Soroka's reads from Teams' own local data (storePage.ts) instead of the screen: no chat opened, no view switched, the
// user's window left alone. One path per page load: the first call after reset() decides; any failure turns the store off
// until the next load, and every reader answers null, which means "read the screen as before".
import * as teams from './teams';
import { log, errorText } from './base';
import { toChats, toMessages, toActivity, compareChats, disputeKey, mergeChats } from './storeMap';
import type { StoreChat, StoreMessage, StoreThread, StoreTalk, StoreEnd, StoreActivity, StoreCallEvent, StoreCall } from './storePage';
import type { Words } from './words';
import { takeKind } from './shared/settings';

export type StoreState = 'unknown' | 'ok' | 'off';
let st: StoreState = 'unknown', why = '';
let last: { suffix: string; me: string; chats: StoreChat[]; places: Record<string, string>; reads: Record<string, number>; newest: Record<string, number> } | null = null;

export const state = () => st;
export const reason = () => why;
export function reset() { st = 'unknown'; why = ''; last = null; }
// the meeting chats of the last read, with their series (calls.ts meeting card); none while the store is off
export const meetings = (): StoreChat[] => (st === 'ok' && last ? last.chats.filter(c => c.meeting) : []);

async function call<T>(fn: () => Promise<T>): Promise<T | null> {
  if (st === 'off') return null;
  try {
    const r = await fn();
    st = 'ok';
    return r;
  } catch (e) {
    st = 'off'; why = errorText(e);
    log(`store off: ${why}`);
    return null;
  }
}
const conversations = async () => (last = await teams.storeRun({ op: 'conversations' }));
// the signed-in organisation: the second part of the suffix of Teams' databases (client, tenant, user, UI language: checked
// against the page's own tenant 2026-12-14); null while the store cannot read them (linkHandler.ts: then foreign)
export async function signedTenant() {
  if (!last) await call(conversations);
  return last?.suffix.split(':')[1] || null;
}

export const chats = (): Promise<teams.Chat[] | null> => call(async () => toChats(await conversations(), Date.now()));

// The chats every reader works from: Teams' local data, all of them (not only the 25 the list draws), a chat it disagrees on
// with the drawn list (unread, a mention) as drawn; no data: the drawn list. The two update a moment apart, either first: a
// new disagreement is logged once; the watcher (onDiffer: one more look soon) gets LOOKS of them while it lasts, whoever read
// it first, and then only the count goes on (self-check line), so a chat that stays apart (seen 2026-12-04: one group,
// 6 hours) no longer brings a look every 2 s.
const LOOKS = 3;
let disagree = 0, logged = '', looked = '', looks = 0;
export const disagreements = () => disagree;
export async function readChats(onDiffer?: () => void): Promise<teams.Chat[]> {
  const screen = await teams.chatList(), data = await chats();
  const key = data ? disputeKey(screen, data) : '';
  if (!key) { logged = looked = ''; return data ?? screen; }
  disagree++;
  if (key !== logged) { logged = key; log(`store disagrees: ${compareChats(screen, data!).join(', ')}`); }
  if (onDiffer) {
    if (key !== looked) { looked = key; looks = 0; }
    if (looks++ < LOOKS) onDiffer();
  }
  return mergeChats(screen, data!);
}

// up to n latest messages newer than since, or after the user's own last one; cacheFrom: Teams keeps no older ones here and
// fewer than asked were found, so what came may not reach back as far as asked
export const history = (c: Pick<teams.Chat, 'id'>, n: number, { since = 0, afterMine = false } = {}) => call(async () => {
  const { suffix } = last ?? await conversations();
  const { msgs, oldest } = await teams.storeRun({ op: 'messages', suffix, id: c.id, since, max: 2000 }) as { msgs: StoreMessage[]; oldest: number | null };
  const mine = Math.max(0, ...msgs.filter(m => m.mine).map(m => m.at));
  const from = Math.max(since, afterMine ? mine + 1 : 0);
  const got = msgs.filter(m => m.at >= from).slice(-n);
  const short = got.length < n && oldest !== null && oldest > since && !(afterMine && mine);
  return { msgs: toMessages(got, msgs), ...(short ? { cacheFrom: oldest } : {}) };
});

// A chat's latest n messages as Teams stored them, its files' names too (rich): the quick view during a call (quickView.ts)
export const latest = (id: string, n: number) => call(async () => {
  const { suffix } = last ?? await conversations();
  return (await teams.storeRun({ op: 'messages', suffix, id, since: 0, max: n, rich: true }) as { msgs: StoreMessage[] }).msgs;
});

// The user's own messages in the channels Teams keeps here, each with its channel's name as the cards give it, oldest first
// (aiuse.ts learnStyle); null: no local data
export const ownInChannels = () => call(async () => {
  const { suffix, places } = last ?? await conversations(), own: { id: string; title: string; at: number; mine: boolean; text: string; ai?: true }[] = [];
  for (const [id, title] of Object.entries<string>(places)) {
    const { msgs } = await teams.storeRun({ op: 'messages', suffix, id, since: 0, max: 2000 }) as { msgs: StoreMessage[] };
    own.push(...msgs.filter(m => m.mine).map(m => ({ id, title, at: m.at, mine: true, text: m.text, ...(m.ai ? { ai: m.ai } : {}) })));
  }
  return own.sort((a, b) => a.at - b.at);
});

// The nest's read: every chat, meeting and the self-chat with a message since then, each read rich, only its messages since
// then. null = no local data: the nest never reads the screen. A chat's failure (a huge chain, a timeout) is that chat's,
// counted in skipped — not call's, which would turn the store off for every reader.
// ponytail: one read per chat (~60 a week, 2–4 s); one op over all of them in the page if it gets slow
export async function allSince(since: number): Promise<{ parts: { title: string; msgs: StoreMessage[] }[]; skipped: number } | null> {
  const conv = await call(conversations);
  if (!conv) return null;
  const parts: { title: string; msgs: StoreMessage[] }[] = [];
  let skipped = 0;
  for (const c of toChats(conv, Date.now()).filter(c => (c.lastAt ?? 0) >= since)) {
    try {
      const { msgs } = await teams.storeRun({ op: 'messages', suffix: conv.suffix, id: c.id, since, max: 2000, rich: true }) as { msgs: StoreMessage[] };
      parts.push({ title: c.title, msgs: msgs.filter(m => m.at >= since) });
    } catch { skipped++; }
  }
  return skipped && !parts.length ? null : { parts, skipped };
}

// A channel post and its replies (the post's «↗ Агент», agentuse.ts), the post's subject heading its text. Teams usually
// keeps every reply here; fewer than total (the post's own count): the thread is opened (open: Teams loads it, and gives back
// the close) and read every 0.5 s for up to 10 s, then closed, whatever happened. null: no local data.
export const postThread = (conv: string, mid: string, total: number, open: () => Promise<() => Promise<void>>) => call(async () => {
  const { suffix } = last ?? await conversations();
  const read = async () => (await teams.storeRun({ op: 'thread', suffix, id: conv, root: mid }) as { msgs: StoreMessage[] }).msgs;
  let msgs = await read();
  // the replies without the post: it may not survive the reading (a card or a file alone, a deleted post); no chain at all,
  // nothing to wait for
  const replies = () => msgs.filter(m => m.id !== mid).length;
  if (msgs.length && replies() < total) {
    const close = await open();
    try {
      for (let i = 0; i < 20 && replies() < total; i++) { await new Promise(r => setTimeout(r, 500)); msgs = await read(); }
    } finally { await close(); }
    log(`post: ${replies()} of ${total} replies`);
  }
  return toMessages(msgs.map(m => (m.subject ? { ...m, text: `${m.subject}\n\n${m.text}` } : m)));
});
// a channel's name as the cards give it, "Team · Channel": «Не в ШІ» goes by it. Read now when no read has it (a page load
// cleared them); '' for none, or no local data
export async function place(conv: string) {
  if (!last?.places[conv]) await call(conversations);
  return last?.places[conv] ?? '';
}

// the channels' names as the last read had them, by id (watcher.ts scan)
export const places = (): Record<string, string> => last?.places ?? {};
// when that channel was written in last, by the last read; 0: Teams gives no time (takes.ts)
export const newest = (id: string) => last?.newest[id] ?? 0;
// The channels an agent reads (channelRead.ts): each one's name as the cards give it, by its id, read afresh; null: no local data
export const channels = () => call(async () => (await conversations()).places as Record<string, string>);
// The channels for the summary tab's list: written in for the last 30 days, the latest first; Teams gives no times: all of them, by name.
// None: no local data, which a channel is never read without
export async function channelList(now = Date.now()): Promise<{ id: string; title: string }[]> {
  const c = await call(conversations), named = Object.entries<string>(c?.places ?? {}).filter(([, title]) => title).map(([id, title]) => ({ id, title, at: c!.newest[id] ?? 0 }));
  const timed = named.filter(x => x.at);
  return (timed.length ? timed.filter(x => x.at >= now - 30 * 86_400_000).sort((a, b) => b.at - a.at) : named.sort((a, b) => a.title.localeCompare(b.title)))
    .map(({ id, title }) => ({ id, title }));
}
// The group chats and one-on-ones Soroka may take questions in (takes.ts), written in as lately, the latest first
export const takeChats = async (now = Date.now()) => ((await chats()) ?? []).filter(c => ['group', 'direct'].includes(takeKind(c.id)) && c.title && (c.lastAt ?? 0) >= now - 30 * 86_400_000)
  .map(({ id, title }) => ({ id, title: title.slice(0, 200) }));
export const members = (id: string) => last?.chats.find(c => c.id === id)?.memberIds ?? []; // of that chat, as the last read had them; of some Teams keeps only a part
// Their posts with the replies, those with a message since then, each channel read on its own, as allSince reads the chats: one
// that fails, or is not reached in 20 s (a page that hangs takes 30 s a call, the agent's own call is cut at 60), is in
// skipped — not call's, which would turn the store off for every reader. null: no local data, or none could be read.
export async function channelThreads(ids: string[], since: number) {
  const conv = await call(async () => last ?? await conversations()), end = Date.now() + 20_000;
  if (!conv) return null;
  const read: Record<string, { threads: StoreThread[]; ends: StoreEnd[] }> = {};
  let why = 'no time left';
  for (const id of ids) {
    if (Date.now() > end) break;
    try { read[id] = await teams.storeRun({ op: 'threads', suffix: conv.suffix, id, since }); } catch (e) { why = errorText(e); }
  }
  const skipped = ids.filter(id => !read[id]);
  if (skipped.length) log(`channels not read: ${skipped.length}, ${why}`);
  return skipped.length && skipped.length === ids.length ? null : { read, skipped };
}
// The talks with certain words in many chats or channels (chatSearch.ts), some at a time: skipped counts those that failed or were not
// reached in 20 s, as above. null: no local data, or none could be read.
export async function search(places: { id: string; title: string }[], any: Words[], since: number, by: 'pause' | 'post'): Promise<{ found: StoreTalk[]; skipped: number } | null> {
  const conv = await call(async () => last ?? await conversations()), end = Date.now() + 20_000, found: StoreTalk[] = [];
  if (!conv) return null;
  let skipped = 0, why = '';
  for (let i = 0; i < places.length; i += 40) {
    const some = places.slice(i, i + 40);
    if (Date.now() > end) { skipped += some.length; why ||= 'no time left'; continue; }
    try {
      const r = await teams.storeRun({ op: 'search', suffix: conv.suffix, ids: some.map(p => p.id), titles: some.map(p => p.title), since, any, by }) as { found: StoreTalk[]; failed: string[] };
      found.push(...r.found); skipped += r.failed.length;
      if (r.failed.length) why ||= 'not read in the page';
    } catch (e) { skipped += some.length; why = errorText(e); }
  }
  if (skipped) log(`not searched: ${skipped}, ${why}`);
  return skipped && skipped === places.length ? null : { found, skipped };
}
// One post with its replies as Teams keeps them here, files and empty messages too, nothing opened (postThread opens the thread for the
// missing ones); a failure is this read's alone, as above. null: not read
export async function thread(conv: string, mid: string): Promise<StoreMessage[] | null> {
  const c = await call(async () => last ?? await conversations());
  try { return c && (await teams.storeRun({ op: 'thread', suffix: c.suffix, id: conv, root: mid, rich: true })).msgs; }
  catch (e) { log(`post not read: ${errorText(e)}`); return null; }
}

// Which of these people Teams knows for certain to be of the user's organisation (takes.ts: an outsider's words start nothing); whoever it cannot
// tell is left out. null: not read, then nobody is known; a failure is this read's alone, as above
export async function known(ids: string[]): Promise<Set<string> | null> {
  const c = await call(async () => last ?? await conversations());
  try { return c && new Set<string>((await teams.storeRun({ op: 'people', suffix: c.suffix, ids })).known); }
  catch (e) { log(`people not read: ${errorText(e)}`); return null; }
}

// Was a channel's post that came then read since, on any device (the phone, a browser: Teams keeps one mark for all): the
// channel's mark, or the post's own Activity item (opened from there, the rest of the channel stays unread). 5 s more: a
// toast is seen a little after its post came. No local data: false
export async function readSince(conv: string, at: number, post?: string) {
  const c = await call(conversations);
  if (!c) return false;
  if ((c.reads[conv] ?? 0) >= at - 5000) return true;
  const items = await call(async () => await teams.storeRun({ op: 'activity', suffix: c.suffix, max: 20 }) as StoreActivity[]);
  return !!post && !!items?.some(a => a.read && a.thread === conv && a.root === post && a.at >= at - 5000);
}

// the latest Activity items; where: a chat's title, or "Team · Channel"
export const activity = (): Promise<teams.Activity[] | null> => call(async () => {
  const conv = await conversations();
  const items = await teams.storeRun({ op: 'activity', suffix: conv.suffix, max: 20 }) as StoreActivity[];
  const titles = new Map(toChats(conv, Date.now()).map(c => [c.id, c.title]));
  return toActivity(items, t => conv.places[t] ?? titles.get(t) ?? '');
});

// Teams' call history (storePage op callHistory) and the chats of the last read, for missed calls. Its own failures: logged
// once each, and the store stays on, so the chats are still read from the local data. A Teams update renaming the fields
// reads as no call at all: said once too.
let callsWhy = '';
const callsLog = (why: string) => { if (why !== callsWhy) { callsWhy = why; log(`store calls: ${why}`); } };
export async function calls(): Promise<{ calls: StoreCall[]; chats: StoreChat[] } | null> {
  if (st !== 'ok') return null;
  try {
    const conv = last ?? await conversations();
    const got = await teams.storeRun({ op: 'callHistory', suffix: conv.suffix }) as StoreCall[];
    if (got.length && !got.some(c => c.id && !Number.isNaN(Date.parse(c.at)))) callsLog('records there, none readable');
    return { calls: got, chats: conv.chats };
  } catch (e) { callsLog(errorText(e)); return null; }
}

// a chat's call events since a time, oldest first (calls.ts meeting card)
export const callsIn = (id: string, since: number) => call(async () => {
  const { suffix } = last ?? await conversations();
  return await teams.storeRun({ op: 'calls', suffix, id, since }) as StoreCallEvent[];
});

// for the self-check: the store answers and has chats
export const check = async () => !!(await chats())?.length;
