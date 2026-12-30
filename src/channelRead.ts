// An agent reads the user's channels (mcp.ts read_channel and read_post, api.ts GET /posts and /post): the posts of a channel or
// of all, by words and days, and one thread whole. From Teams' local data only: nothing opened, nothing marked read, the
// screen never read instead. «Не в ШІ»: a channel on the list gives its name alone, and a person's messages are out before
// anything is searched, counted or timed. Reading gives no leave to send (later.ts handed).
import { fold, hasWords, wordsOf } from './words';
import { log } from './base';
import { aiSkipped, forAi, notToAi, skippedAuthor } from './filters';
import { t } from './i18n';
import { other } from './cite';
import * as store from './store';
import { fail } from './teams';
import { fromPostKey, postKey } from './channelPost';
import { firstGiven, isMark, readBy, sinceFor } from './later';
import type { StoreMessage } from './storePage';

// post: the key read_post and draft_reply take (channelPost.ts); author: 'Me' for the user's own; author and text '' when the post itself is
// deleted or a hidden person's; at, lastAt: ms
export type PostRow = { post: string; channel: string; at: number; author: string; subject?: string; text: string; replies: number; lastAt: number };
// oldest: since when Teams keeps the channel here, by the last messages of its threads (a post answered long after says nothing of the time
// between), a hidden person's aside; none: nothing kept; hidden: on «Не в ШІ»
export type ChannelRow = { title: string; posts: number; lastAt?: number; oldest?: number; hidden?: true };
// posts: none when only the channels were asked for; total: all found, of which posts are the newest; skipped: the names of channels not read
export type PostsAnswer = { channels: ChannelRow[]; posts?: PostRow[]; total?: number; skipped: string[] };
// messages: the post first, always, then its last replies; total: how many there are with the post
export type PostAnswer = { channel: string; total: number; messages: { at: number; author: string; text: string; subject?: string; replyTo?: string; quote?: string; images: number; files: string[] }[] };

const noData = () => fail(503, t('err.postNoData'));
// The channels as the user has them, those without a name left out: «Не в ШІ» goes by it
async function names() {
  const all = await store.channels();
  if (!all) throw noData();
  return Object.fromEntries(Object.entries(all).filter(([, name]) => name));
}
// A channel by a part of its name: the one named exactly so, else the only one that has it; several: said, none picked
function find(part: string, all: Record<string, string>) {
  const p = part.trim().toLocaleLowerCase(), list = Object.entries(all), low = (name: string) => name.toLocaleLowerCase();
  const exact = list.filter(([, name]) => low(name) === p), hits = exact.length ? exact : list.filter(([, name]) => low(name).includes(p));
  const said = (of: [string, string][]) => of.slice(0, 30).map(([, name]) => name).join(' | ') + (of.length > 30 ? ` | … ${of.length - 30} more` : '');
  if (!hits.length) throw fail(404, `no channel matches "${part}"; the channels: ${said(list)}`);
  if (!exact.length && hits.length > 1) throw fail(409, `ambiguous "${part}": ${said(hits)}`);
  return hits.map(([id]) => id);
}
// The midnight that many days begin with, today included (setDate: a day the clocks change on has 23 or 25 hours)
export function sinceDays(days: number, now: number) {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - (days - 1));
  return d.getTime();
}
const who = (m: StoreMessage) => (m.mine ? 'Me' : other(m.author)); // Teams lends an own message the author of the one before it
const files = (m: StoreMessage) => (m.files ?? []).map(f => f.name);

function row(channel: string, conv: string, root: string, msgs: StoreMessage[]): PostRow {
  const post = msgs.find(m => m.id === root), text = post ? post.text || files(post).map(f => `[file: ${f}]`).join(' ') : '';
  return { post: postKey(conv, root), channel, at: Number(root), author: post ? who(post) : '', ...(post?.subject ? { subject: post.subject } : {}),
    text: text.length > 200 ? `${text.slice(0, 200)}…` : text, replies: msgs.length - (post ? 1 : 0), lastAt: msgs.at(-1)!.at };
}

// days: 7, but with words everything kept here; n: at most that many posts. Neither channel nor words: the channels alone.
export async function readChannels({ channel, query, days, n }: { channel?: string; query?: string; days?: number; n: number }, now = Date.now()): Promise<PostsAnswer> {
  const all = await names(), words = wordsOf(query ?? ''), from = Date.now();
  if (query?.trim() && !words.length) throw fail(400, 'no word of two letters or more in the query');
  const ids = channel?.trim() ? find(channel, all) : Object.keys(all).filter(id => !aiSkipped(all[id], id));
  for (const id of ids) notToAi(all[id], id);
  const since = days || !words.length ? sinceDays(days || 7, now) : 0, got = await store.channelThreads(ids, since);
  if (!got) throw noData();
  let seen = 0;
  const has = (msgs: StoreMessage[]) => { // each word somewhere in the thread, its authors' names too
    const said = msgs.flatMap(m => [who(m), m.subject ?? '', m.text, ...files(m)]).join('\n');
    return !words.length || hasWords(fold(said), words);
  };
  const read = Object.entries(got.read).map(([id, { threads, ends }]) => {
    const kept = ends.filter(e => e.mine || !skippedAuthor(e.author, e.from)).map(e => e.at);
    const talks = threads.map(th => ({ root: th.root, msgs: forAi(th.msgs) })).filter(th => th.msgs.length && th.msgs.at(-1)!.at >= since);
    seen += talks.length;
    const posts = talks.filter(th => has(th.msgs)).map(th => row(all[id], id, th.root, th.msgs)).sort((a, b) => b.lastAt - a.lastAt);
    return { posts, channel: { title: all[id], posts: posts.length, ...(posts.length ? { lastAt: posts[0].lastAt } : {}), ...(kept.length ? { oldest: Math.min(...kept) } : {}) } satisfies ChannelRow };
  }).sort((a, b) => (b.channel.lastAt ?? 0) - (a.channel.lastAt ?? 0));
  const posts = read.flatMap(r => r.posts).sort((a, b) => b.lastAt - a.lastAt), channels: ChannelRow[] = read.map(r => r.channel);
  log(`channels read: ${read.length}, ${seen} posts, ${posts.length} found, ${Date.now() - from} ms${got.skipped.length ? `, ${got.skipped.length} not read` : ''}`);
  const skipped = got.skipped.map(id => all[id]);
  if (channel?.trim() || words.length) {
    const out = posts.slice(0, n);
    for (const p of out) firstGiven(p.post, from);
    return { channels, posts: out, total: posts.length, skipped };
  }
  return { channels: [...channels, ...Object.entries(all).filter(([id, title]) => aiSkipped(title, id)).map(([, title]) => ({ title, posts: 0, hidden: true as const }))], skipped };
}

// A post by its key: where it is, in a channel of the user's that is not on «Не в ШІ»
async function postAt(key: string) {
  const ref = fromPostKey(key), channel = ref && (await names())[ref.conv];
  if (!ref || !channel) throw fail(404, 'no channel post matches');
  notToAi(channel, ref.conv);
  return { ...ref, channel, key: postKey(ref.conv, ref.mid) };
}
export const told = (m: StoreMessage) => ({ at: m.at, author: who(m), text: m.text, ...(m.subject ? { subject: m.subject } : {}),
  ...(m.replyTo !== undefined ? { replyTo: other(m.replyTo), quote: m.quote } : {}), images: m.images.length, files: files(m) });

// The post with its last n replies; what is written there after this is news to the agent's reply (later.ts)
export async function readPost(key: string, n: number): Promise<PostAnswer> {
  const ref = await postAt(key), got = await store.thread(ref.conv, ref.mid);
  if (!got) throw noData();
  const msgs = forAi(got), replies = msgs.filter(m => m.id !== ref.mid);
  if (!msgs.length) throw fail(404, 'nothing of this post to read on this computer');
  // a deleted post, or a hidden person's: an empty one in its place
  const post = msgs.find(m => m.id === ref.mid) ?? { id: ref.mid, at: Number(ref.mid), author: '', from: '', mine: false, text: '', images: [] };
  await readBy(ref.key, { chatId: ref.conv, post: ref.mid }, got.at(-1)!.at); // by the messages' own clock, as below
  log(`post read: ${replies.length + 1} messages`);
  return { channel: ref.channel, total: replies.length + 1, messages: [post, ...replies.slice(-n)].map(told) };
}

// What came there since an agent got it, for the command that watches the post (mcpStdio.ts watch asks every 15 s): the user's own replies
// too, not the «taken» mark nor their agent's (🤖). since: how far the command has looked, which it keeps itself, so that a restart of
// Soroka loses nothing and one command takes nothing from another; none on its first look: where the agent got the post, or what a
// command has told. told: the command prints up to there now; only then is that no news to the agent's reply either (api.ts agentReply)
export type NewsAnswer = PostAnswer & { since?: number };
const watched = new Map<string, number>(), toldTo = new Map<string, number>(); // the post → the last look, for the log; how far it was told
export async function postNews(key: string, { since, told: upTo }: { since?: number; told?: number } = {}): Promise<NewsAnswer> {
  const at = Date.now(), ref = await postAt(key), none = { channel: ref.channel, total: 0, messages: [] };
  if (upTo) {
    toldTo.set(ref.key, Math.max(upTo, toldTo.get(ref.key) ?? 0));
    await readBy(ref.key, { chatId: ref.conv, post: ref.mid }, upTo);
    return none;
  }
  if (at - (watched.get(ref.key) ?? 0) > 60_000) log('post watched');
  watched.set(ref.key, at);
  firstGiven(ref.key, since ?? at);
  const from = since ?? Math.max(sinceFor(ref.key), toldTo.get(ref.key) ?? 0), got = await store.thread(ref.conv, ref.mid);
  if (!got) throw noData();
  const news = forAi(got).filter(m => m.at > from && m.id !== ref.mid && !(m.mine && m.ai) && !isMark(m));
  if (!news.length) return { ...none, since: from };
  log(`post news: ${news.length} messages`);
  // by the messages' own clock: one on its way at this look comes with the next
  return { channel: ref.channel, total: news.length, messages: news.slice(-20).map(told), since: news.at(-1)!.at };
}
