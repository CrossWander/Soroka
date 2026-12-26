// The links of a summary's points to their messages (Cited.vue, Src.vue): where they stand in the text, what they say. No page here: vitest loads it.
import type { Ref } from '../../src/shared/drafts';

// The given name: many companies write people as «Прізвище Ім'я По батькові», so it is the word before the patronymic, and the first
// word where there is none; of «Прізвище, Ім'я», what follows the comma. ponytail: Cyrillic patronymics; «Приклад Олена» without one gives the surname, the tip has the whole name.
const PATRONYMIC = /(ович|евич|івна|ївна|овна|евна|ична|ілліч|ильич|лукич|кузьмич)$/i;
export function shortName(who: string) {
  const words = who.replace(/^\S+,\s+(?=\S)/, '').split(/\s+/).filter(Boolean), at = words.findLastIndex(w => PATRONYMIC.test(w));
  const name = words[at > 0 ? at - 1 : 0] ?? who;
  return name.length > 14 ? `${name.slice(0, 13)}…` : name;
}
// The text cut where the links stand (Ref.at), in order; no empty strings
export function pieces(text: string, refs: Ref[] = []): (string | Ref)[] {
  let from = 0;
  const out = refs.flatMap(r => { const before = text.slice(from, r.at); from = Math.max(from, r.at); return [before, r]; });
  return [...out, text.slice(from)].filter(p => p !== '');
}
const DAY = { day: '2-digit', month: '2-digit' } as const, TIME = { hour: '2-digit', minute: '2-digit' } as const;
// more than half a year ago (the decisions are kept for a year): with the year
const dayOf = (at: Date, now: Date) => (Number(now) - Number(at) > 180 * 86_400_000 ? { ...DAY, year: '2-digit' } as const : DAY);
// «↗ Олена, 14:32», another day «↗ Олена, 24.12 16:20»; me: the word for the user; «↗» alone where the line names the author (without AI)
export function label(r: Omit<Ref, 'at'>, me: string, locale: string, now = new Date()) {
  if (r.who === undefined) return '↗';
  const at = new Date(Number(r.mid)), time = at.toLocaleTimeString(locale, TIME);
  return `↗ ${r.who ? shortName(r.who) : me}, ${at.toDateString() === now.toDateString() ? '' : `${at.toLocaleDateString(locale, dayOf(at, now))} `}${time}`;
}
export const tip = (r: Omit<Ref, 'at'>, me: string, locale: string, now = new Date()) => ({ who: r.who || me, when: new Date(Number(r.mid)).toLocaleString(locale, { ...dayOf(new Date(Number(r.mid)), now), ...TIME }) });
