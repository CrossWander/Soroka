// «★ Спитати всі чати й канали» in the summary tab: the AI makes search words of the question (no message goes with it), Soroka finds the
// talks that have them on this computer (chatSearch.ts: nothing opened, «Не в ШІ» kept), and the AI answers from those talks alone.
import { log } from './base';
import { askAi } from './aiuse';
import { t } from './i18n';
import { chatsBack } from './pageLoad';
import { asked, earlier } from './summary';
import { toMessages } from './storeMap';
import { searchChats } from './chatSearch';
import { fold, wordsOf, type Words } from './words';
import { CITE, DAYS, cited, linked, today, transcript } from './cite';
import type { Message } from './teams';
import type { StoreMessage } from './storePage';
import type { Summary, Talk } from './shared/drafts';

const PLAN = 'You turn a question about the user\'s work chats into searches over their messages. Answer with JSON alone: {"searches": ["повернен|возврат|refund чек", "повернен|возврат|refund"], "days": null}. '
  + 'searches: 1 to 3, the most exact first, the broadest last. A search is 1 to 3 words with spaces between, all of which must occur in one talk, each a stem: the word without its ending. '
  + 'Put | between the variants of a word: its synonyms and the same word in Ukrainian, Russian and English. Only what the talk itself must say: the thing asked about, a person\'s name, a product or an issue key as it is written; '
  + 'not the words of asking ("where", "who", "decided", "chat"). days: when the question names a time, how many days back it goes, today being 1; else null.';
const PIECES = 'The transcripts are pieces of the user\'s chats and channels, found by words, the best matches first; the rest of those chats is not here. Say in which chat or channel each thing was said. '
  + 'When a later message changes what was decided, say which decision holds now and what it was before. ';

// The searches and the days in the AI's answer. One that cannot be read: the question's own words, the ends of the long ones cut, all of
// them together and then the two longest alone. Never everything: with no word at all nothing is found
export function searchesIn(answer: string, question: string): { any: Words[]; days?: number } {
  let got: { searches?: unknown; days?: unknown } = {};
  try { got = JSON.parse(answer.slice(answer.indexOf('{'), answer.lastIndexOf('}') + 1)) ?? {}; } catch { /* prose */ }
  const list = (Array.isArray(got.searches) ? got.searches : []).filter(s => typeof s === 'string').map(wordsOf).filter(w => w.length).slice(0, 3), days = Number(got.days);
  return { any: list.length ? list : own(question), ...(days >= 1 && days <= 366 ? { days: Math.floor(days) } : {}) };
}
function own(question: string): Words[] {
  const said = [...new Set(question.match(/[\p{L}\p{N}][\p{L}\p{N}'’ʼ_-]+/gu) ?? [])], whole = (w: string) => w === w.toLocaleUpperCase(), long = said.filter(w => w.length > 3 || whole(w));
  // a key, an acronym or a number (DEMO-12, ПДВ, 25) stays as it is
  const words = (long.length ? long : said).map(w => fold(whole(w) ? w : w.slice(0, Math.max(w.length - 2, w.length > 4 ? 4 : 3)))).sort((a, b) => b.length - a.length).map(w => [w]);
  return !words.length ? [] : words.length === 1 ? [words] : [words, ...words.slice(0, 2).map(w => [w])];
}

// A message with what the search looks at too, its subject and its files' names, and its pictures named, as in the other summaries
const shown = (msgs: StoreMessage[]): Message[] => toMessages(msgs).map((m, i) => {
  const { subject, files = [], images } = msgs[i]!;
  return { ...m, text: [subject && `«${subject}»`, m.text, ...files.map(f => `[file: ${f.name}]`), ...images.map(() => t('img.marker'))].filter(Boolean).join(' ') };
});
export async function askAll(question: string, history: Talk[] = [], signal?: AbortSignal): Promise<Summary> {
  const going = () => { if (signal?.aborted) throw new Error(t('err.stopped')); };
  history = history.slice(-3); // and what was found fits beside it: some AI programs take 28,000 characters in all (ai.ts MAX_ARG)
  const talk = earlier(history), plan = await askAi({ system: PLAN, prompt: `${today()}${talk}\n\nQuestion: ${question}` }, 'summaryModel', signal);
  going();
  const { any, days } = searchesIn(plan, question), words = [...new Set(any.flat().map(w => w.join(' / ')))].join(', ');
  // during a call the chats page waits unloaded, and without a network it may load for long; the search says so when it stays so
  await Promise.race([chatsBack().catch(() => {}), new Promise<void>(r => { signal?.addEventListener('abort', () => r(), { once: true }); })]);
  going();
  const { found, total, inChats, inChannels, chats, channels, skipped } = await searchChats({ any, days, channels: true, around: 5, chars: 22_000 - talk.length });
  going();
  const told = { words, skipped, ...(days ? { days } : {}) };
  if (!found.length) return { text: t('sum.noneFound'), count: 0, from: '', found: { talks: 0, read: 0, chats, channels, ...told } };
  const parts = new Map<string, { id: string; title: string; post?: string; msgs: StoreMessage[] }>(); // a chat's talks together, a post alone
  for (const f of found) {
    const key = `${f.id}/${f.post ?? ''}`, part = parts.get(key) ?? { id: f.id, title: f.title, post: f.post, msgs: [] };
    part.msgs.push(...f.runs.flat());
    parts.set(key, part);
  }
  const { text, sources } = transcript([...parts.values()].map(p => ({ ...p, msgs: shown(p.msgs.sort((a, b) => a.at - b.at)) })), true);
  const { text: answer, refs, unknown } = cited(await askAi(asked(question, `${today()}\n${text}`, history, PIECES + DAYS + CITE), 'summaryModel', signal), sources), n = linked(answer, refs);
  log(`summary sources: ${n.points} points, ${n.linked} with a link, ${unknown} unknown numbers`);
  return { text: answer, refs, count: inChats + inChannels, from: '', found: { talks: total, read: found.length, chats: inChats, channels: inChannels, ...told } };
}
