// A channel's posts for its summary (src/channelSummary.ts): those with a message in the period, whole, and the older ones nobody answered.
// Nothing of a person on «Не в ШІ», nor a hint at what they wrote.
import { beforeEach, expect, test, vi } from 'vitest';
import type { StoreMessage } from '../src/storePage';

const h = vi.hoisted(() => ({ threads: [] as { root: string; msgs: unknown[] }[], ends: [] as object[], off: false, asked: [] as unknown[] }));
vi.mock('electron', () => ({}));
vi.mock('../src/base', () => ({ settings: { aiSkip: 'Марко Тест' }, state: { aiKept: {} }, errorText: String, log() {} }));
vi.mock('../src/store', () => ({ channelThreads: async (ids: string[], since: number) => {
  h.asked.push([ids, since]);
  return h.off ? null : { read: { [ids[0]!]: { threads: h.threads, ends: h.ends } }, skipped: [] };
} }));
const { channelPosts } = await import('../src/channelSummary');
const { t } = await import('../src/i18n');

const D = 86_400_000, now = new Date(2026, 11, 26, 12, 0).getTime(), week = new Date(2026, 11, 19).getTime();
const at = (day: number, hour = 10, minute = 0) => new Date(2026, 11, day, hour, minute).getTime();
const m = (when: number, text: string, more: Partial<StoreMessage> = {}): StoreMessage => ({ id: String(when), at: when, author: 'Олена Приклад', from: 'olena', mine: false, text, images: [], files: [], links: [], ...more });
const IRYNA = { author: 'Ірина Зразок', from: 'iryna' }, HIDDEN = { author: 'Марко Тест', from: 'marko' };
const post = (...msgs: StoreMessage[]) => ({ root: msgs[0]!.id, msgs });
const read = (over: { since?: number; plain?: boolean } = {}) => channelPosts('ch', 'Команда · Загальний', over.since ?? week, !!over.plain, now);
const texts = (parts: { msgs: { text: string }[] }[]) => parts.map(p => p.msgs.map(x => x.text));
beforeEach(() => { h.threads = []; h.ends = []; h.off = false; h.asked = []; });

test('the period\'s posts with their whole threads, in the order they were written; one answered in the period too', async () => {
  h.threads = [post(m(at(25), 'друге'), m(at(25, 11), 'так', IRYNA)), post(m(at(10), 'давнє'), m(at(24), 'відповідь', IRYNA)), post(m(at(12), 'старе'), m(at(13), 'готово', IRYNA))];
  const r = (await read())!;
  expect(texts(r.parts)).toEqual([['давнє', 'відповідь'], ['друге', 'так']]);
  expect(r.parts.map(p => [p.id, p.title, p.post])).toEqual([['ch', 'Команда · Загальний', String(at(10))], ['ch', 'Команда · Загальний', String(at(25))]]);
  expect([r.old, r.of, r.from, r.short]).toEqual([[], 2, at(24), false]); // from: of the period, not of the old post
  expect(h.asked).toEqual([[['ch'], new Date(2026, 10, 27).getTime()]]); // read for 30 days, once
});
test('older posts nobody answered, 30 days back: not one its author added to, only when told or answered by others; those that ask come first', async () => {
  const quiet = Array.from({ length: 25 }, (_, i) => post(m(at(6) + i * 3_600_000, `оголошення ${i} https://example.test/?id=${i}`)));
  h.threads = [post(m(at(25), 'нове')), post(m(at(4), 'Хто оновлює інструкцію?', IRYNA), m(at(5), 'ще актуально', IRYNA)), post(m(at(5), 'Коли сканери?'), m(at(6), 'завтра', IRYNA)), ...quiet];
  h.threads.push({ root: String(at(8)), msgs: [m(at(9), 'відповідь на стертий пост?', IRYNA)] });
  const r = (await read())!;
  expect(r.old).toHaveLength(20);
  expect(texts(r.old)).toContainEqual(['Хто оновлює інструкцію?', 'ще актуально']);
  expect(texts(r.old).flat()).not.toContain('Коли сканери?');
  expect(texts(r.old).flat()).not.toContain('відповідь на стертий пост?');
  expect(texts(r.old).flat().filter(x => x.startsWith('оголошення')).sort()).toEqual(quiet.slice(6).map(p => (p.msgs[0] as StoreMessage).text).sort()); // the newest of the rest
  const order = r.old.map(p => Number(p.post));
  expect(order).toEqual([...order].sort((a, b) => a - b));
  expect(r.old.every(p => p.note)).toBe(true);
  expect(r.parts.some(p => p.note)).toBe(false);
});
test('«Не в ШІ»: a post answered by such a person alone is not told as unanswered; their posts and words are out; without AI they stay', async () => {
  h.threads = [post(m(at(5), 'Коли сканери?'), m(at(6), 'завтра', HIDDEN)), post(m(at(7), 'секрет?', HIDDEN)), post(m(at(24), 'питання'), m(at(24, 11), 'таємно', HIDDEN)), post(m(at(23), 'А це?'), m(at(23, 11), 'таємно', HIDDEN), m(at(23, 12), 'не знаю', IRYNA), m(at(23, 13), 'І ще?')), post(m(at(12), 'давно'), m(at(25), 'таємно', HIDDEN))];
  const r = (await read())!;
  expect([texts(r.parts), texts(r.old), r.of]).toEqual([[['А це?', 'не знаю', 'І ще?'], ['питання']], [], 2]); // «давно»: nothing of the period to see in it
  expect(r.settled).toEqual([String(at(24))]); // answered by such a person alone: Soroka takes it out of the open questions itself; «І ще?» came after
  const open = (await read({ plain: true }))!;
  expect([texts(open.parts), open.old, open.settled]).toEqual([[['давно', 'таємно'], ['А це?', 'таємно', 'не знаю', 'І ще?'], ['питання', 'таємно']], [], []]);
  h.threads = [post(m(at(24), 'таємно', HIDDEN))];
  await expect(read()).rejects.toThrow(t('sum.allSkipped'));
});
test('bounds: 40 posts and 300 messages, the latest first; of a long thread the post itself and its end; a long message cut', async () => {
  h.threads = Array.from({ length: 57 }, (_, i) => post(m(at(20) + i * 60_000, `пост ${i}`)));
  const many = (await read())!;
  expect([many.parts.length, many.of, many.parts[0]!.msgs[0]!.text, many.parts.at(-1)!.msgs[0]!.text]).toEqual([40, 57, 'пост 17', 'пост 56']);
  h.threads = [post(m(at(20), 'саме питання'), ...Array.from({ length: 200 }, (_, i) => m(at(21) + i * 1000, `${i}`, IRYNA)))];
  h.ends = [{ at: at(24), author: 'Олена Приклад', mine: false }];
  const cut = (await read())!, long = cut.parts[0]!.msgs;
  expect([long.length, long[0]!.text, long[1]!.text, long.at(-1)!.text]).toEqual([60, 'саме питання', '141', '199']);
  expect([cut.parts[0]!.note, cut.cut, cut.short]).toEqual(['141 earlier replies left out', 141, false]); // said to the AI and to the user; what is left out is no gap of Teams'
  h.ends = [];
  h.threads = Array.from({ length: 10 }, (_, k) => post(...Array.from({ length: 55 }, (_, i) => m(at(20) + k * 3_600_000 + i * 1000, 'слово'))));
  expect((await read())!.parts.map(p => p.msgs.length)).toEqual([55, 55, 55, 55, 55]); // whole or not at all: an answer left out would make its question an open one
  const more = (n: number) => post(...Array.from({ length: n }, (_, i) => m(at(19) + i * 1000, 'слово'))); // 25 places are left
  h.threads.splice(0, 5, more(26));
  expect((await read())!.parts).toHaveLength(5);
  h.threads[0] = more(25);
  expect((await read())!.parts.map(p => p.msgs.length)).toEqual([25, 55, 55, 55, 55, 55]);
  h.threads = [post(m(at(20), 'ось', { subject: 'я'.repeat(70_000) }))];
  expect((await read())!.parts).toHaveLength(1); // the latest one is read whatever its size
  h.threads = Array.from({ length: 40 }, (_, i) => post(m(at(20) + i * 60_000, 'я'.repeat(20_000)), ...[1, 2].map(k => m(at(20) + i * 60_000 + k * 1000, 'я'.repeat(20_000), IRYNA))));
  const size = (parts: { msgs: { text: string }[] }[]) => parts.flatMap(p => p.msgs).reduce((n, x) => n + x.text.length, 0), big = (await read())!.parts;
  expect([big[0]!.msgs[0]!.text.length, big.map(p => p.msgs.length), size(big) <= 60_000]).toEqual([1501, Array(12).fill(3), true]);
  h.threads.push(...Array.from({ length: 20 }, (_, i) => post(m(at(8) + i * 60_000, 'я'.repeat(20_000)))));
  const both = (await read())!; // the older ones have a quarter at most
  expect([size(both.old) > 10_000, size(both.old) <= 15_000, size(both.parts) > 40_000, size(both.old) + size(both.parts) <= 60_000]).toEqual([true, true, true, true]);
  h.threads = Array.from({ length: 6 }, (_, k) => post(...Array.from({ length: 50 }, (_, i) => m(at(20) + k * 3_600_000 + i * 1000, `${i} ${'я'.repeat(20_000)}`)))); // one of them alone would take it all
  const huge = (await read())!;
  expect([huge.parts.map(p => p.msgs.length), huge.cut, huge.of, huge.parts[0]!.msgs.map(x => parseInt(x.text)).slice(0, 2)]).toEqual([[9, 9, 9, 9], 4 * 41, 6, [0, 42]]);
});
test('a subject, files and pictures are named; a bot\'s card with nothing to read is no post', async () => {
  h.threads = [post(m(at(24), 'Не йде', { subject: 'Каса 3', files: [{ name: 'Акт.pdf', url: '' }], images: ['x'] })), post(m(at(25), '')), post(m(at(25, 11), '', { files: [{ name: 'Звіт.xlsx', url: '' }] })), post(m(at(25, 12), '', { images: ['x'] }))];
  expect(texts((await read())!.parts)).toEqual([[`«Каса 3» Не йде [file: Акт.pdf] ${t('img.marker')}`], ['[file: Звіт.xlsx]'], [t('img.marker')]]);
});
test('nothing in the period: none; older posts wait unanswered: how many, and which period has them; no local data: said so', async () => {
  h.threads = [post(m(at(5), 'Коли сканери?'), m(at(6), 'завтра', IRYNA))];
  expect(await read()).toBeUndefined();
  h.threads.push(post(m(at(7), 'Хто?')), post(m(at(8), 'Де?')));
  await expect(read()).rejects.toThrow(t('sum.channelOld', { n: 2, period: t('summary.d30') }));
  await expect(read({ plain: true })).rejects.toThrow(t('sum.channelOld', { n: 2, period: t('summary.d30') }));
  h.off = true;
  await expect(read()).rejects.toMatchObject({ status: 503 });
});
test('short: Teams keeps the channel here only since later than asked', async () => {
  h.threads = [post(m(at(24), 'нове'))];
  h.ends = [{ at: at(24), author: 'Олена Приклад', mine: false }];
  expect((await read())!.short).toBe(true);
  h.ends.push({ at: week - D, author: 'Марко Тест', mine: false }); // hidden: not hinted at
  expect((await read())!.short).toBe(true);
  h.ends.push({ at: week - D, author: 'Олена Приклад', mine: false });
  expect((await read())!.short).toBe(false);
});
test('a month: read from its own first day, a day more than the 30', async () => {
  h.threads = [post(m(at(24), 'нове'))];
  const since = new Date(2026, 10, 26).getTime();
  await read({ since });
  expect(h.asked).toEqual([[['ch'], since]]);
});
test('short is not said when posts of the period were left out: they are what comes before', async () => {
  h.threads = Array.from({ length: 41 }, (_, i) => post(m(at(20) + i * 60_000, `пост ${i}`)));
  h.ends = [{ at: at(20), author: 'Олена Приклад', mine: false }];
  expect((await read())!.short).toBe(false);
  h.threads.pop();
  expect((await read())!.short).toBe(true);
});
