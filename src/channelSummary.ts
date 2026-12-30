// A channel's posts for its summary (summary.ts), from Teams' local data: nothing opened, nothing marked read, the screen never read instead.
// Those with a message in the period, each with its thread, and the older ones nobody answered: without them a week's summary would never
// show the questions that wait the longest. «Не в ШІ»: a person's messages are out before anything is counted or timed.
import * as store from './store';
import { log } from './base';
import { forAi, skippedAuthor } from './filters';
import { fail } from './teams';
import { t } from './i18n';
import { sinceDays } from './channelRead';
import { clip, size } from './chatSearch';
import { shown } from './storeMap';
import type { Message } from './teams';
import type { StoreMessage } from './storePage';

export const OLDER = 'older, nobody answered'; // in such a post's head line, and in the request's rule about them
export type PostPart = { id: string; title: string; post: string; msgs: Message[]; note?: string };
type Thread = { root: string; all: StoreMessage[]; msgs: StoreMessage[]; cut?: number }; // all: a hidden person's and the empty ones too; cut: how many of its replies are left out
const last = (th: Thread) => th.msgs.at(-1)!.at;
const there = (m: StoreMessage) => !!(m.text || m.subject || m.files?.length || m.images.length); // a bot's card has nothing to read
const asks = (th: Thread) => th.msgs.some(m => `${m.subject ?? ''} ${m.text.replace(/https?:\/\/\S+/g, '')}`.includes('?'));
// Answered by anybody but its author, one hidden from the AI too: such a post is not told as waiting
const answered = (th: Thread) => { const post = th.msgs.find(m => m.id === th.root); return !post || th.all.some(m => m.from !== post.from); };

// Messages a hidden person answered and nobody else did, in the period's posts: the AI, which does not see it, may call them open questions
const settledIn = (th: Thread) => th.msgs.filter(m => th.all.some(x => x.at > m.at && !x.mine && skippedAuthor(x.author, x.from)) && !th.msgs.some(x => x.at > m.at && x.from !== m.from)).map(m => m.id);

const ROOM = 15_000; // characters of one thread at most, and of all the older posts
// The first of the threads that fit into `most` messages and `room` characters, whole or not at all: an answer left out would make its
// question an open one. Only a long thread is cut, and says so: its post and its last replies, 59 at most
function fit(threads: Thread[], most: number, room: number) {
  const out: Thread[] = [];
  for (const th of threads) {
    const [post, ...replies] = th.msgs.map(m => clip(m, [])), end: StoreMessage[] = [];
    let took = size(post!);
    for (const m of replies.reverse()) {
      if (end.length === 59 || took + size(m) > ROOM) break;
      end.unshift(m);
      took += size(m);
    }
    if (out.length && (end.length >= most || took > room)) break;
    most -= end.length + 1;
    room -= took;
    out.push({ ...th, msgs: [post!, ...end], cut: replies.length - end.length });
  }
  return { threads: out.sort((a, b) => Number(a.root) - Number(b.root)), room };
}

// parts: the period's posts, by the time they were written; old: those of the last 30 days nobody answered (none without AI: they are for the
// open questions alone); of: how many posts the period has; cut: how many replies of long threads were left out; from: the earliest message read of
// the period; short: Teams keeps the channel here only since later than asked; settled: settledIn. undefined: nothing in the period
export async function channelPosts(id: string, title: string, since: number, plain: boolean, now = Date.now()):
Promise<{ parts: PostPart[]; old: PostPart[]; of: number; cut: number; from: number; short: boolean; settled: string[] } | undefined> {
  const began = Date.now(), channel = (await store.channelThreads([id], Math.min(since, sinceDays(30, now))))?.read[id];
  if (!channel) throw fail(503, t('err.channelNoData'));
  const threads: Thread[] = channel.threads.map(th => ({ root: th.root, all: th.msgs, msgs: (plain ? th.msgs : forAi(th.msgs)).filter(there) })).filter(th => th.msgs.length);
  const period = threads.filter(th => last(th) >= since).sort((a, b) => last(b) - last(a)), older = threads.filter(th => last(th) < since && !answered(th));
  if (!period.length) {
    if (channel.threads.some(th => th.msgs.some(m => m.at >= since && there(m)))) throw new Error(t('sum.allSkipped')); // not "no messages": there were
    if (older.length) throw new Error(t('sum.channelOld', { n: older.length, period: t('summary.d30') })); // a quiet week, and what it is asked for
    return undefined;
  }
  const waiting = plain ? [] : older.sort((a, b) => Number(asks(b)) - Number(asks(a)) || last(b) - last(a));
  const old = fit(waiting.slice(0, 20), 300, ROOM), read = fit(period.slice(0, 40), 300, 45_000 + old.room);
  const cut = read.threads.reduce((n, th) => n + th.cut!, 0), part = (th: Thread, note = th.cut ? `${th.cut} earlier replies left out` : ''): PostPart => ({ id, title, post: th.root, msgs: shown(th.msgs), ...(note ? { note } : {}) });
  const msgs = read.threads.flatMap(th => th.msgs), kept = channel.ends.filter(e => plain || e.mine || !skippedAuthor(e.author, e.from)).map(e => e.at);
  log(`channel read: ${read.threads.length} of ${period.length} posts, ${msgs.length} messages${cut ? ` and ${cut} left out` : ''}, ${old.threads.length} older nobody answered, ${Date.now() - began} ms`);
  return { parts: read.threads.map(th => part(th)), old: old.threads.map(th => part(th, OLDER)), of: period.length, cut, settled: read.threads.flatMap(settledIn),
    from: Math.min(...msgs.filter(m => m.at >= since).map(m => m.at)), short: kept.length > 0 && Math.min(...kept) > since && !cut && read.threads.length === period.length };
}
