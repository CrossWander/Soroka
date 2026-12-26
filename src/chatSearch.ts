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

// runs: the talk's pieces, what lies between them left out; of: how many messages it has; post: the channel post it is; hit: the first of the queries it has
export type Found = { id: string; title: string; post?: string; runs: StoreMessage[][]; of: number; hit: number };
const MOST = 60; // messages of one talk. ponytail: the last ones, where a talk ends up; the found ones first if that misses
const own = (m: StoreMessage) => fold([m.subject ?? '', m.text, ...(m.files ?? []).map(f => f.name)].join('\n'));
function pieces(msgs: StoreMessage[], words: Words, around: number) {
  const hits = msgs.flatMap((m, i) => (words.some(w => hasWords(own(m), [w])) ? [i] : []));
  const kept = msgs.map((m, i) => ({ m, i })).filter(({ i }) => !hits.length || hits.some(h => Math.abs(h - i) <= around)).slice(-MOST); // none: found by the authors alone
  const runs: StoreMessage[][] = [];
  kept.forEach(({ m, i }, k) => { if (k && kept[k - 1]!.i === i - 1) runs.at(-1)!.push(m); else runs.push([m]); });
  return runs;
}
// any: several searches at once, the most exact first; what the first finds comes before the rest, the newest first in each
export async function searchChats({ any, days, chat, around, channels = false }: { any: Words[]; days?: number; chat?: string; around: number; channels?: boolean }, now = Date.now()) {
  const from = Date.now(), since = days ? sinceDays(days, now) : 0, part = fold(chat?.trim() ?? '');
  const all = (await store.chats())?.filter(c => c.type !== 'self'), places = channels ? await store.channels() : {};
  if (!all || !places) throw fail(503, t('err.searchNoData'));
  const named = all.filter(c => fold(c.title).includes(part)), chats = named.filter(c => !aiSkipped(c.title));
  if (!named.length && part) throw fail(404, `no chat matches "${chat}"`);
  if (!chats.length && part) notToAi(named[0]!.title);
  const posts = Object.entries(places).filter(([, name]) => name && !aiSkipped(name)), titles = Object.fromEntries([...chats.map(c => [c.id, c.title]), ...posts]) as Record<string, string>;
  const got = [await store.search(chats.filter(c => (c.lastAt ?? 0) >= since).map(c => c.id), any, since, 'pause'), ...(posts.length ? [await store.search(posts.map(([id]) => id), any, since, 'post')] : [])];
  if (got.every(g => !g)) throw fail(503, t('err.searchNoData'));
  const found = got.flatMap(g => g?.found ?? []).flatMap((talk): Found[] => {
    const msgs = forAi(talk.msgs), said = fold(msgs.map(m => `${m.mine ? 'Me' : m.author}\n${own(m)}`).join('\n')), hit = any.findIndex(words => hasWords(said, words));
    return hit < 0 ? [] : [{ id: talk.id, title: titles[talk.id]!, ...(talk.root ? { post: talk.root } : {}), runs: pieces(msgs, any[hit]!, around), of: msgs.length, hit }];
  }).sort((a, b) => a.hit - b.hit || b.runs.at(-1)!.at(-1)!.at - a.runs.at(-1)!.at(-1)!.at);
  const skipped = (got[0]?.skipped ?? chats.length) + (posts.length ? got[1]?.skipped ?? posts.length : 0);
  log(`chats searched: ${chats.length} chats,${posts.length ? ` ${posts.length} channels,` : ''} ${found.length} talks, ${Date.now() - from} ms${skipped ? `, ${skipped} not read` : ''}`);
  return { found, chats: chats.length, channels: posts.length, skipped };
}

// What of it goes to an AI at once: so many talks, and 200 messages in all
export function firstOf(found: Found[], n: number) {
  let all = 0;
  const over = found.slice(0, n).findIndex((f, i) => (all += f.runs.flat().length) > 200 && i > 0);
  return found.slice(0, over < 0 ? n : over);
}

// The chats' talks for an agent (api.ts GET /search): n at most of total, a message as the other reading tools give it
export type SearchAnswer = { chats: number; total: number; skipped: number; talks: { chat: string; of: number; runs: ReturnType<typeof told>[][] }[] };
export async function findTalks({ query, days, chat, n, around }: { query: string; days?: number; chat?: string; n: number; around: number }): Promise<SearchAnswer> {
  const words = wordsOf(query), from = Date.now();
  if (!words.length) throw fail(400, 'no word of two letters or more in the query');
  const { found, chats, skipped } = await searchChats({ any: [words], days, chat, around }), talks = firstOf(found, n);
  for (const f of talks) firstGiven(f.id, from); // what is written there after this is news to the agent's reply
  return { chats, total: found.length, skipped, talks: talks.map(f => ({ chat: f.title, of: f.of, runs: f.runs.map(r => r.map(told)) })) };
}
