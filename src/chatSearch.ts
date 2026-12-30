// The talks of all the chats, and of the channels when asked for, that have certain words: for an agent (mcp.ts search_chats) and for the
// question over all the chats (askAll.ts). From Teams' local data: nothing opened, nothing marked read. Not the self-chat (notes may hold
// passwords), nothing of a chat or a person on «Не в ШІ»: Teams' page finds by their words too, and is looked over here without them.
import * as store from './store';
import { log } from './base';
import { aiSkipped, forAi, notToAi } from './filters';
import { fail } from './teams';
import { t } from './i18n';
import { sinceDays, told } from './channelRead';
import { firstGiven } from './later';
import { fold, hasWords, wordsOf, type Words } from './words';
import type { StoreMessage } from './storePage';

// runs: the talk's pieces, what lies between them left out; of: how many messages it has; post: the channel post it is
export type Found = { id: string; title: string; post?: string; runs: StoreMessage[][]; of: number };
const PAUSE = 2 * 3_600_000, LONG = 1500; // of a chat's talk; characters of one message
const own = (m: StoreMessage) => fold([m.subject ?? '', m.text, ...(m.files ?? []).map(f => f.name)].join('\n'));
export const size = (m: StoreMessage) => m.author.length + m.text.length + (m.subject ?? '').length + (m.quote ?? '').length + (m.files ?? []).reduce((n, f) => n + f.name.length, 0) + 30; // with its time and number
// The page cut them so too, but a hidden person's message may have stood in the pause
function talksOf(msgs: StoreMessage[]) {
  const out: StoreMessage[][] = [];
  for (const m of msgs) { const last = out.at(-1)?.at(-1); if (last && m.at - last.at <= PAUSE) out.at(-1)!.push(m); else out.push([m]); }
  return out;
}
// A long message (a log, a file's text) by what stands round the first found word in it; no words: its start
export function clip(m: StoreMessage, words: Words): StoreMessage {
  if (m.text.length <= LONG) return m;
  const said = fold(m.text), at = words.flat().map(v => said.indexOf(v)).filter(i => i >= 0), from = at.length ? Math.max(0, Math.min(...at) - LONG / 3) : 0;
  return { ...m, text: `${from ? '…' : ''}${m.text.slice(from, from + LONG)}${from + LONG < m.text.length ? '…' : ''}` };
}
// The talk's messages that go to an AI, `most` of them and `room` characters: the found ones first, those with the rarest words of the talk
// before the rest («чек» is in every «чекаю») and the newest of equals, in half of the places; then what stands round them, the nearest first
function pieces(msgs: StoreMessage[], words: Words, around: number, most: number, room: number) {
  const has = msgs.map(m => words.filter(w => hasWords(own(m), [w]))), times = new Map(words.map(w => [w, has.filter(h => h.includes(w)).length]));
  const rare = has.map(h => h.reduce((n, w) => n + 1 / times.get(w)!, 0)), hits = has.flatMap((h, i) => (h.length ? [i] : [])).sort((a, b) => rare[b]! - rare[a]! || b - a);
  const near = hits.flatMap(h => Array.from({ length: around }, (_, k) => [h + k + 1, h - k - 1]).flat());
  const kept = new Map<number, StoreMessage>();
  for (const i of hits.length ? [...hits.slice(0, Math.ceil(most / 2)), ...near, ...hits] : msgs.map((_, k) => msgs.length - 1 - k)) { // none: found by the authors alone, its end
    if (kept.size === most) break;
    if (!msgs[i] || kept.has(i)) continue;
    const m = clip(msgs[i], words);
    if (kept.size && size(m) > room) continue;
    kept.set(i, m);
    room -= size(m);
  }
  const runs: StoreMessage[][] = [];
  [...kept].sort(([a], [b]) => a - b).forEach(([i, m], k, all) => { if (k && all[k - 1]![0] === i - 1) runs.at(-1)!.push(m); else runs.push([m]); });
  return runs;
}
// any: several searches at once, the most exact first; what the first finds comes before the rest, the newest first in each. Of the talks
// found (total, in how many chats and channels) n at most come back, with 200 messages and `chars` characters in all, shared evenly
type Search = { any: Words[]; days?: number; chat?: string; around: number; channels?: boolean; n?: number; chars?: number };
export async function searchChats({ any, days, chat, around, channels = false, n = 20, chars = 22_000 }: Search, now = Date.now()) {
  const from = Date.now(), since = days ? sinceDays(days, now) : 0, part = fold(chat?.trim() ?? '');
  const all = (await store.chats())?.filter(c => c.type !== 'self'), places = channels ? await store.channels() : {};
  if (!all || !places) throw fail(503, t('err.searchNoData'));
  const named = all.filter(c => fold(c.title).includes(part)), chats = named.filter(c => !aiSkipped(c.title, c.id));
  if (!named.length && part) throw fail(404, `no chat matches "${chat}"`);
  if (!chats.length && part) notToAi(named[0]!.title, named[0]!.id);
  const posts = Object.entries(places).filter(([id, name]) => name && !aiSkipped(name, id)).map(([id, title]) => ({ id, title })), titles = new Map([...chats, ...posts].map(p => [p.id, p.title]));
  const got = [await store.search(chats.filter(c => (c.lastAt ?? 0) >= since).map(({ id, title }) => ({ id, title })), any, since, 'pause'), ...(posts.length ? [await store.search(posts, any, since, 'post')] : [])];
  if (got.every(g => !g)) throw fail(503, t('err.searchNoData'));
  const talks = got.flatMap(g => g?.found ?? []).flatMap(talk => { const msgs = forAi(talk.msgs); return (talk.root ? [msgs] : talksOf(msgs)).map(m => ({ id: talk.id, title: titles.get(talk.id)!, post: talk.root, msgs: m })); }).flatMap(talk => {
    const said = fold(talk.msgs.map(m => `${m.mine ? 'Me' : m.author}\n${own(m)}`).join('\n')), hit = any.findIndex(words => hasWords(said, words, fold(talk.title)));
    return hit < 0 || talk.msgs.at(-1)!.at < since ? [] : [{ ...talk, hit }]; // an old post with nothing newer to see: a hidden person's answer is not hinted at
  }).sort((a, b) => a.hit - b.hit || b.msgs.at(-1)!.at - a.msgs.at(-1)!.at);
  const taken = talks.slice(0, n), most = Math.min(60, Math.max(10, Math.floor(200 / taken.length))), found: Found[] = [];
  for (const [i, { id, title, post, msgs, hit }] of taken.entries()) {
    if (i && chars < 300) break;
    const runs = pieces(msgs, any[hit]!, around, most, chars / (taken.length - i));
    chars -= runs.flat().reduce((sum, m) => sum + size(m), 0);
    found.push({ id, title, ...(post ? { post } : {}), runs, of: msgs.length });
  }
  const skipped = (got[0]?.skipped ?? chats.length) + (posts.length ? got[1]?.skipped ?? posts.length : 0), where = (post: boolean) => new Set(talks.filter(f => !!f.post === post).map(f => f.id)).size;
  log(`chats searched: ${chats.length} chats,${posts.length ? ` ${posts.length} channels,` : ''} ${talks.length} talks, ${Date.now() - from} ms${skipped ? `, ${skipped} not read` : ''}`);
  return { found, total: talks.length, inChats: where(false), inChannels: where(true), chats: chats.length, channels: posts.length, skipped };
}

// The chats' talks for an agent (api.ts GET /search): n at most of total, a message as the other reading tools give it
export type SearchAnswer = { chats: number; total: number; skipped: number; talks: { chat: string; of: number; runs: ReturnType<typeof told>[][] }[] };
export async function findTalks({ query, days, chat, n, around }: { query: string; days?: number; chat?: string; n: number; around: number }): Promise<SearchAnswer> {
  const words = wordsOf(query), from = Date.now();
  if (!words.length) throw fail(400, 'no word of two letters or more in the query');
  const { found, total, chats, skipped } = await searchChats({ any: [words], days, chat, around, n, chars: 40_000 }); // an agent's tool answer has more room
  for (const f of found) firstGiven(f.id, from); // what is written there after this is news to the agent's reply
  return { chats, total, skipped, talks: found.map(f => ({ chat: f.title, of: f.of, runs: f.runs.map(r => r.map(told)) })) };
}
