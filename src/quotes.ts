// A message quoted in a reply as Teams' own «Reply with quote» does (sendDirect.ts puts it there): found in what Teams keeps on
// this computer, so no chat is opened for it.
import * as store from './store';
import { t } from './i18n';
import type { StoreMessage } from './storePage';
import type { Quote } from './shared/drafts';

const LONG = 200; // of the message's words: a quote says which message, not all of it
const line = (s: string) => { const all = Array.from(s.replace(/\s+/g, ' ').trim()); return all.length > LONG ? `${all.slice(0, LONG).join('').trimEnd()}…` : all.join(''); };
// Teams draws none without the author's id, their name and some words
const toQuote = (m?: StoreMessage): Quote | undefined => (m?.from && m.author ? { id: m.id, from: m.from, who: line(m.author),
  text: line(m.text) || line((m.files ?? []).map(f => f.name).join(', ')) || t('img.marker'), ...(m.mine ? { mine: true } : {}) } : undefined);
export const quoteBy = async (chatId: string, id: string) => toQuote((await store.latest(chatId, 2000))?.find(m => m.id === id));
// None while the chat's newest message, by Teams' list of chats, is not among them yet: an older one would be quoted for it
export async function theirLatest(chatId: string) {
  const newest = (await store.chats())?.find(c => c.id === chatId)?.lastId, all = await store.latest(chatId, 30);
  return newest && all?.some(m => m.id === newest) ? toQuote(all.reverse().find(m => !m.mine)) : undefined;
}
export const quoteLine = (q: Quote) => `↩ ${q.who}: ${q.text}`;
