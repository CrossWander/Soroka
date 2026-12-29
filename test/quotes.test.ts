// A message quoted in a reply (src/quotes.ts), from what Teams keeps on this computer
import { beforeEach, expect, test, vi } from 'vitest';

type M = { id: string; at: number; author: string; from: string; mine: boolean; text: string; images: string[] };
const h = vi.hoisted(() => ({ msgs: null as unknown[] | null }));
vi.mock('../src/store', () => ({ latest: async (_id: string, n: number) => h.msgs && h.msgs.slice(-n) }));
vi.mock('../src/i18n', () => ({ t: (k: string) => k }));
const { quoteBy, theirLatest, quoteLine } = await import('../src/quotes');

const m = (id: string, text: string, over: Partial<M> = {}): M => ({ id, at: Number(id), author: 'Олена Приклад', from: '8:orgid:1', mine: false, text, images: [], ...over });
beforeEach(() => { h.msgs = [m('1000', 'Каса 3\nне друкує  чек'), m('1001', 'Дивлюсь', { mine: true, author: 'Марко Тест', from: '8:orgid:2' }), m('1002', 'а'.repeat(300)), m('1003', '', { images: ['x'] })]; });

test('by its number: whose, their id in Teams, the words on one line; the user\'s own too; none with this number, or no local data: none', async () => {
  expect(await quoteBy('c1', '1000')).toEqual({ id: '1000', from: '8:orgid:1', who: 'Олена Приклад', text: 'Каса 3 не друкує чек' });
  expect((await quoteBy('c1', '1001'))?.who).toBe('Марко Тест');
  expect(await quoteBy('c1', '999')).toBeUndefined();
  h.msgs = null;
  expect(await quoteBy('c1', '1000')).toBeUndefined();
});
test('a long one is cut, a picture alone is named: Teams draws no quote without words', async () => {
  expect((await quoteBy('c1', '1002'))?.text).toBe(`${'а'.repeat(200)}…`);
  expect((await quoteBy('c1', '1003'))?.text).toBe('img.marker');
});
test('the other side\'s latest; one Teams tells no author of is no quote', async () => {
  expect((await theirLatest('c1'))?.id).toBe('1003');
  h.msgs = [m('1000', 'так'), m('1001', 'ні', { mine: true })];
  expect((await theirLatest('c1'))?.id).toBe('1000');
  h.msgs = [m('1000', 'так', { from: '' })];
  expect(await theirLatest('c1')).toBeUndefined();
});
test('on a card: one line', () => {
  expect(quoteLine({ id: '1', from: 'x', who: 'Олена', text: 'так' })).toBe('↩ Олена: так');
});
