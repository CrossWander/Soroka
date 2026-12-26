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
type Thread = { root: string; all: StoreMessage[]; msgs: StoreMessage[] }; // all: a hidden person's and the empty ones too
const last = (th: Thread) => th.msgs.at(-1)!.at;
const there = (m: StoreMessage) => !!(m.text || m.subject || m.files?.length || m.images.length); // a bot's card has nothing to read
const asks = (th: Thread) => th.msgs.some(m => `${m.subject ?? ''} ${m.text.replace(/https?:\/\/\S+/g, '')}`.includes('?'));
// Answered by anybody but its author, one hidden from the AI too: such a post is not told as waiting
const answered = (th: Thread) => { const post = th.msgs.find(m => m.id === th.root); return !post || th.all.some(m => m.from !== post.from); };

// As many of the threads as fit into `most` messages and `room` characters, the first ones first; of a long thread the post and its end
function fit(threads: Thread[], most: number, room: number) {
  const out: Thread[] = [];
  for (const th of threads) {
    const [post, ...replies] = th.msgs.map(m => clip(m, [])), end: StoreMessage[] = [];
    if (!most) break;
    if (size(post!) > room) continue;
    room -= size(post!);
    for (const m of replies.reverse()) {
      if (end.length === Math.min(59, most - 1) || size(m) > room) break;
      end.unshift(m);
      room -= size(m);
    }
    most -= end.length + 1;
    out.push({ ...th, msgs: [post!, ...end] });
  }
  return { threads: out.sort((a, b) => Number(a.root) - Number(b.root)), room };
}

// parts: the period's posts, by the time they were written; old: those of the last 30 days nobody answered (none without AI: they are for the
// open questions alone); of: how many posts the period has; from: the earliest message read of the period; short: Teams keeps the channel
// here only since later than asked. undefined: nothing in the period
export async function channelPosts(id: string, title: string, since: number, plain: boolean, now = Date.now()):
Promise<{ parts: PostPart[]; old: PostPart[]; of: number; from: number; short: boolean } | undefined> {
  const began = Date.now(), channel = (await store.channelThreads([id], Math.min(since, sinceDays(30, now))))?.read[id];
  if (!channel) throw fail(503, t('err.channelNoData'));
  const threads: Thread[] = channel.threads.map(th => ({ root: th.root, all: th.msgs, msgs: (plain ? th.msgs : forAi(th.msgs)).filter(there) })).filter(th => th.msgs.length);
  const period = threads.filter(th => last(th) >= since).sort((a, b) => last(b) - last(a));
  if (!period.length) {
    if (channel.threads.some(th => th.msgs.some(m => m.at >= since && there(m)))) throw new Error(t('sum.allSkipped')); // not "no messages": there were
    return undefined;
  }
  const waiting = plain ? [] : threads.filter(th => last(th) < since && !answered(th)).sort((a, b) => Number(asks(b)) - Number(asks(a)) || last(b) - last(a));
  const old = fit(waiting.slice(0, 20), 300, 15_000), read = fit(period.slice(0, 40), 300, 45_000 + old.room);
  const part = (th: Thread, note?: string): PostPart => ({ id, title, post: th.root, msgs: shown(th.msgs), ...(note ? { note } : {}) });
  const msgs = read.threads.flatMap(th => th.msgs), kept = channel.ends.filter(e => plain || e.mine || !skippedAuthor(e.author)).map(e => e.at);
  log(`channel read: ${read.threads.length} of ${period.length} posts, ${msgs.length} messages, ${old.threads.length} older nobody answered, ${Date.now() - began} ms`);
  return { parts: read.threads.map(th => part(th)), old: old.threads.map(th => part(th, OLDER)), of: period.length,
    from: Math.min(...msgs.filter(m => m.at >= since).map(m => m.at)), short: kept.length > 0 && Math.min(...kept) > since };
}
