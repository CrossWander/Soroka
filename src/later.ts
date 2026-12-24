// What came into a chat or a channel post's thread after an agent got it (the user's ask, 2026-12-17: «перед тем как выдавать
// ответ, нужно проанализировать а не было ли после меня сообщений», for chats too): the agent's card shows it (api.ts POST
// /draft), and Send looks again — something newer than the card shows holds that click, the next one sends (drafts.ts).
import * as store from './store';
import { t } from './i18n';
import type { Draft, Later } from './shared/drafts';

// a chat's id or a post's key (channelPost.ts postKey) → when an agent last got it: a hand-off, or a read through the local
// API (read_chat, a summary). ponytail: in memory — after a restart a card's since is when it came
const gave = new Map<string, number>();
export const given = (key: string) => void gave.set(key, Date.now());
export const sinceFor = (key: string) => gave.get(key) ?? Date.now();

// The chat's or the thread's messages after `after`, newest last, 10 at most (a message's id is its arrival time in ms, as
// storePage takes it); the thread from Teams' local data only, never opened. Soroka's own «Взяв у роботу» (agentuse.ts
// postToAgent) is none of them. null: no local data to look in.
export async function newer(d: Pick<Draft, 'chatId' | 'post'>, after: number): Promise<Later[] | null> {
  const msgs = d.post ? await store.postThread(d.chatId, d.post, 0, async () => async () => {})
    : (await store.history({ id: d.chatId }, 10, { since: after + 1 }))?.msgs;
  return msgs ? msgs.filter(m => Number(m.id) > after && m.id !== d.post && !(m.mine && m.text === t('post.taken'))).slice(-10)
    .map(m => ({ who: m.author, text: m.text, at: Number(m.id), ...(m.mine ? { mine: true } : {}) })) : null;
}
// what the card has shown of its chat: up to the hand-off, or the newest message it lists
export const shownTo = (d: Pick<Draft, 'since' | 'later'>) => Math.max(d.since ?? 0, ...(d.later ?? []).map(m => m.at));
