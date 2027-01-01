// What came into a chat or a channel post's thread after an agent got it (the user's ask, 2026-12-17: «перед тем как выдавать
// ответ, нужно проанализировать а не было ли после меня сообщений», for chats too): the agent's card shows it (api.ts POST
// /draft), and Send looks again — something newer than the card shows holds that click, the next one sends (drafts.ts).
import * as store from './store';
import { settings } from './base';
import { hasWords } from './shared/settings';
import { skippedAuthor } from './filters';
import { plain } from './teams';
import { t } from './i18n';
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
  const hidden = since === undefined ? undefined : (await newer(d, since).catch(() => null))?.find(m => !m.mine && skippedAuthor(m.who, m.from));
  given(key, hidden ? hidden.at - 1 : at);
}

// The chats and posts the user handed to an agent with «↗», for a day: told «надішли» there, the agent's reply is asked about in its own
// session (api.ts agentReply), elsewhere on Soroka's card. In memory: after a restart the card asks
const over = new Map<string, number>();
export const handed = (key: string) => void over.set(key, Date.now() + 24 * 3_600_000);
export const isHanded = (key: string) => Date.now() < (over.get(key) ?? 0);

// «Взяв у роботу» under a post handed to an agent (agentuse.ts postToAgent), in the user's own words if they set them; one
// written so, or in Soroka's words before. Compared without emoji, which Teams may keep as pictures: the text comes without them.
export const takenMark = () => settings.takenText || t('post.taken');
// The one Soroka writes by itself (takes.ts), chat: in a group chat. In words, or it would take its own mark for a message of the user's
export const itsMark = (chat: boolean) => (hasWords(settings.takenText) ? settings.takenText : t(chat ? 'chat.taken' : 'post.taken'));
const words = (s: string) => plain(s) || s;
export const isMark = (m: { mine?: boolean; text: string }) => !!m.mine && [takenMark(), t('post.taken'), t('chat.taken')].some(x => words(x) === words(m.text));

// What Soroka wrote there by itself (takes.ts): that mark, or an answer, told by its first line. In the user's name, but the user is not at it
const itself = (s: string) => words(s).startsWith(words(t('take.head', { branch: '' }).split(',')[0]!));
export const bySoroka = (m: { mine?: boolean; text: string }) => isMark(m) || (!!m.mine && itself(m.text));

// The chat's or the thread's messages after `after`, newest last, 10 at most (NEWS) (a message's id is its arrival time in ms, as
// storePage takes it); the thread from Teams' local data only, never opened. The «taken» mark (isMark) is
// none of them. Of more than 10 the newest, and first the last one of a person on «Не в ШІ» if it is not among those: it stops an agent's
// reply (api.ts), however many came after it. null: no local data to look in.
export const NEWS = 10;
export async function newer(d: Pick<Draft, 'chatId' | 'post'>, after: number): Promise<Later[] | null> {
  const msgs = d.post ? await store.postThread(d.chatId, d.post, 0, async () => async () => {})
    : (await store.history({ id: d.chatId }, 2000, { since: after + 1 }))?.msgs;
  if (!msgs) return null;
  const all = msgs.filter(m => Number(m.id) > after && m.id !== d.post && !isMark(m)), ten = all.slice(-NEWS), hidden = all.findLast(m => !m.mine && skippedAuthor(m.author, m.from));
  return (hidden && !ten.includes(hidden) ? [hidden, ...ten.slice(1 - NEWS)] : ten)
    .map(m => ({ who: m.author, text: m.text, at: Number(m.id), ...(m.from ? { from: m.from } : {}), ...(m.mine ? { mine: true } : {}) }));
}
// what the card has shown of its chat: up to the hand-off, or the newest message it lists
export const shownTo = (d: Pick<Draft, 'since' | 'later'>) => Math.max(d.since ?? 0, ...(d.later ?? []).map(m => m.at));
