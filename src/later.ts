// What came into a chat or a channel post's thread after an agent got it (the user's ask, 2026-12-17: «перед тем как выдавать
// ответ, нужно проанализировать а не было ли после меня сообщений», for chats too): the agent's card shows it (api.ts POST
// /draft), and Send looks again — something newer than the card shows holds that click, the next one sends (drafts.ts).
import * as store from './store';
import { settings } from './base';
import { skippedAuthor } from './filters';
import { plain } from './teams';
import { t } from './i18n';
import { takeSlot } from './autoSend';
import type { Draft, Later } from './shared/drafts';

// a chat's id or a post's key (channelPost.ts postKey) → when an agent last got it: a hand-off, or a read through the local
// API (read_chat, a summary). ponytail: in memory — after a restart a card's since is when it came
const gave = new Map<string, number>();
// at: up to there the agent has been told what came (api.ts agentReply)
export const given = (key: string, at = Date.now()) => void gave.set(key, at);
export const sinceFor = (key: string) => gave.get(key) ?? Date.now();
// a post an agent saw in a search (channelRead.ts): from then, unless it got it before
export const firstGiven = (key: string, at: number) => { if (!gave.has(key)) gave.set(key, at); };
// An agent read the chat or the thread, from `at` on, without the words of those on «Не в ШІ» (forAi): their message since it last got it
// stays news, so a reply told to go still stops at it and the user sees it on the card (api.ts agentReply, why 'hidden')
export async function readBy(key: string, d: Pick<Draft, 'chatId' | 'post'>, at: number) {
  const since = gave.get(key);
  const hidden = since === undefined ? undefined : (await newer(d, since).catch(() => null))?.find(m => !m.mine && skippedAuthor(m.who));
  given(key, hidden ? hidden.at - 1 : at);
}

// The chats and posts the user handed to an agent with «↗»: told «надішли» in its session, its reply goes by itself after the
// countdown card (api.ts agentReply), for a day, 10 an hour. Never where an agent only read a chat: what the others write
// could steer it into sending. In memory: after a restart the card waits for the click.
const over = new Map<string, { until: number; sent: number[] }>();
export const handed = (key: string) => void over.set(key, { until: Date.now() + 24 * 3_600_000, sent: over.get(key)?.sent ?? [] });
export const maySend = (key: string) => { const o = over.get(key), now = Date.now(); return !!o && now < o.until && takeSlot(o, now); };

// «Взяв у роботу» under a post handed to an agent (agentuse.ts postToAgent), in the user's own words if they set them; one
// written so, or in Soroka's words before. Compared without emoji, which Teams may keep as pictures: the text comes without them.
export const takenMark = () => settings.takenText || t('post.taken');
const words = (s: string) => plain(s) || s;
export const isMark = (m: { mine: boolean; text: string }) => m.mine && [takenMark(), t('post.taken')].some(x => words(x) === words(m.text));

// The chat's or the thread's messages after `after`, newest last, 10 at most (a message's id is its arrival time in ms, as
// storePage takes it); the thread from Teams' local data only, never opened. The «taken» mark (isMark) is
// none of them. null: no local data to look in.
export async function newer(d: Pick<Draft, 'chatId' | 'post'>, after: number): Promise<Later[] | null> {
  const msgs = d.post ? await store.postThread(d.chatId, d.post, 0, async () => async () => {})
    : (await store.history({ id: d.chatId }, 10, { since: after + 1 }))?.msgs;
  return msgs ? msgs.filter(m => Number(m.id) > after && m.id !== d.post && !isMark(m)).slice(-10)
    .map(m => ({ who: m.author, text: m.text, at: Number(m.id), ...(m.mine ? { mine: true } : {}) })) : null;
}
// what the card has shown of its chat: up to the hand-off, or the newest message it lists
export const shownTo = (d: Pick<Draft, 'since' | 'later'>) => Math.max(d.since ?? 0, ...(d.later ?? []).map(m => m.at));
