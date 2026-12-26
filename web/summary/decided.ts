// The decisions of the summaries as the tab lists them (Decisions.vue): the order, the search, the marks. No page here: vitest loads it.
import { fold, type Words } from '../../src/words';
import type { Decision } from '../../src/shared/drafts';

// Those that hold, the newest first, each with what it replaced, and what that one had, the newest first
export type Held = Decision & { was: Decision[] };
export function tree(list: Decision[]): Held[] {
  const newest = [...list].sort((a, b) => b.at - a.at), under = (id: string): Decision[] => newest.filter(d => d.by === id).flatMap(d => [d, ...under(d.id)]);
  return newest.filter(d => !list.some(x => x.id === d.by)).map(d => ({ ...d, was: under(d.id).sort((a, b) => b.at - a.at) }));
}
// Every word in the text, the chat's name or an author's, of the decision or of one it replaced
export const search = (list: Held[], words: Words) => list.filter(d => {
  const said = fold([d, ...d.was].flatMap(x => [x.text, x.title, ...x.refs.map(r => r.who ?? '')]).join('\n'));
  return words.every(w => w.some(v => said.includes(v)));
});
// The text cut where the words found begin and end
export function marked(text: string, words: Words): { s: string; hit: boolean }[] {
  const low = fold(text), hit = Array<boolean>(text.length).fill(false), out: { s: string; hit: boolean }[] = [];
  if (low.length === text.length) for (const v of words.flat()) for (let i = low.indexOf(v); i >= 0; i = low.indexOf(v, i + 1)) hit.fill(true, i, i + v.length);
  hit.forEach((h, i) => { const last = out.at(-1); if (last?.hit === h) last.s += text[i]; else out.push({ s: text[i]!, hit: h }); });
  return out;
}
