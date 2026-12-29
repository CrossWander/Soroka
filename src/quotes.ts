// A message quoted in a reply as Teams' own «Reply with quote» does (sendDirect.ts puts it there): found in what Teams keeps on
// this computer, so no chat is opened for it.
import * as store from './store';
import { t } from './i18n';
import type { StoreMessage } from './storePage';
import type { Quote } from './shared/drafts';

const LONG = 200; // of the message's words: a quote says which message, not all of it
const line = (s: string) => { const all = Array.from(s.replace(/\s+/g, ' ').trim()); return all.length > LONG ? `${all.slice(0, LONG).join('').trimEnd()}…` : all.join(''); };
// Teams draws none without the author's id, their name and some words
const toQuote = (m?: StoreMessage): Quote | undefined => (m?.from && m.author ? { id: m.id, from: m.from, who: line(m.author), text: line(m.text) || t('img.marker') } : undefined);
export const quoteBy = async (chatId: string, id: string) => toQuote((await store.latest(chatId, 2000))?.find(m => m.id === id));
export const theirLatest = async (chatId: string) => toQuote((await store.latest(chatId, 30))?.reverse().find(m => !m.mine));
export const quoteLine = (q: Quote) => `↩ ${q.who}: ${q.text}`;
