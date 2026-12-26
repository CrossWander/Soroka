// The list of the decisions in the summary tab (web/summary/decided.ts): the order, what each replaced under it, the search and its marks.
import { expect, test } from 'vitest';
import { marked, search, tree } from '../web/summary/decided';
import { wordsOf } from '../src/words';
import type { Decision } from '../src/shared/drafts';

const d = (id: string, at: number, text = id, more: Partial<Decision> = {}): Decision => ({ id, chat: 'c1', title: 'Команда каси', text, refs: [{ chat: 'c1', mid: String(at), who: 'Олена Приклад' }], at, ...more });
const shape = (list: Decision[]) => tree(list).map(x => [x.id, ...x.was.map(w => w.id)]);
test('the newest first; under each what it replaced, and what that one had replaced', () => {
  expect(shape([d('a', 1, 'a', { by: 'c' }), d('x', 5), d('c', 4, 'c', { by: 'e' }), d('b', 2, 'b', { by: 'e' }), d('e', 9), d('y', 7)])).toEqual([['e', 'c', 'b', 'a'], ['y'], ['x']]);
});
test('one whose replacer is not in the list stands on its own', () => { expect(shape([d('a', 1, 'a', { by: 'gone' }), d('b', 2)])).toEqual([['b'], ['a']]); });
const LIST = tree([d('new', 9, 'Повернення без чека до 1000 грн'), d('old', 3, 'Без чека повертають до 500 грн', { by: 'new', refs: [{ chat: 'c1', mid: '3', who: 'Марко Тест' }] }),
  d('rel', 8, 'Реліз у понеділок', { title: 'Команда · Загальний' })]);
test.each([['повер', ['new']], ['ПОВЕР чек', ['new']], ['повер реліз', []], ['500', ['new']], ['марко', ['new']], ['загальн', ['rel']], ['олен', ['new', 'rel']], ['возврат|реліз', ['rel']], ['', ['new', 'rel']], [' а ', ['new', 'rel']]])(
  'the search «%s»: every word a part of the text, the chat, an author, or of what it replaced', (query, ids) => { expect(search(LIST, wordsOf(query)).map(x => x.id)).toEqual(ids); });
test('the words found are marked, each time; overlapping ones once', () => {
  const show = (text: string, query: string) => marked(text, wordsOf(query)).map(p => (p.hit ? `[${p.s}]` : p.s)).join('');
  expect(show('Чек: без чека — ні', 'чек')).toBe('[Чек]: без [чек]а — ні');
  expect(show('Повернення', 'поверн вернен')).toBe('[Повернен]ня');
  expect(show('Ще ні', 'їжак')).toBe('Ще ні');
  expect(show('İ чек', 'чек')).toBe('İ чек'); // folded it is longer: no marks rather than wrong ones
  expect(marked('Так', [])).toEqual([{ s: 'Так', hit: false }]);
});
