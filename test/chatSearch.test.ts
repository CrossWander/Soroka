// The talks of all the chats and channels that have certain words (src/chatSearch.ts, src/words.ts), for an agent's search_chats and the
// question over all the chats. Nothing of a chat or a person on «Не в ШІ» shows, not even that something was found.
import { beforeEach, expect, test, vi } from 'vitest';
import type { StoreMessage, StoreTalk } from '../src/storePage';
import type { Words } from '../src/words';

const h = vi.hoisted(() => ({ chats: [] as object[] | null, places: {} as Record<string, string> | null, talks: [] as unknown[], skipped: 0, none: [] as string[], asked: [] as unknown[][], logs: [] as string[], titles: [] as string[] }));
vi.mock('electron', () => ({}));
vi.mock('../src/base', () => ({ settings: { aiSkip: 'Кадри, Марко Тест' }, state: { aiKept: {} }, errorText: String, log: (...a: unknown[]) => { h.logs.push(a.join(' ')); } }));
vi.mock('../src/store', () => ({ chats: async () => h.chats, channels: async () => h.places,
  // as the page gives them: whole talks, the hidden people in them too
  search: async (places: { id: string; title: string }[], any: Words[], since: number, by: string) => { const ids = places.map(p => p.id); h.asked.push([ids, any, since, by]); h.titles = places.map(p => p.title); return h.none.includes(by) ? null : { found: (h.talks as StoreTalk[]).filter(x => ids.includes(x.id)), skipped: h.skipped }; } }));
const { searchChats, findTalks } = await import('../src/chatSearch');
const later = await import('../src/later');
const { wordsOf, hasWords, fold } = await import('../src/words');

const now = new Date(2026, 11, 26, 12, 0).getTime(), HIDDEN = { author: 'Марко Тест' };
const m = (at: number, text: string, more: Partial<StoreMessage> = {}): StoreMessage => ({ id: String(at), at, author: 'Олена Приклад', from: more.author ?? 'a', mine: false, text, images: [], files: [], links: [], ...more });
const chat = (id: string, title: string, over = {}) => ({ id, title, type: 'group', lastAt: now - 1000, ...over });
const find = async (query: string, over: Partial<Parameters<typeof searchChats>[0]> = {}) => searchChats({ any: [wordsOf(query)], around: 5, ...over }, now);
const got = async (...a: Parameters<typeof find>) => (await find(...a)).found.map(f => [f.title, f.runs.map(r => r.map(x => x.text))]);
beforeEach(() => {
  h.chats = [chat('48:notes', 'Я (ви)', { type: 'self' }), chat('c1', 'Команда каси'), chat('c2', 'Ірина Зразок', { type: 'direct' }), chat('hr', 'Кадри'), chat('c3', 'Марко Тест', { type: 'direct' })];
  h.places = { p1: 'Команда · Загальний', p2: 'Команда · Кадри', p3: '' };
  h.talks = []; h.skipped = 0; h.none = []; h.asked = []; h.logs = [];
});

test('words: all of them, each in one of its variants; one letter is none', () => {
  expect(wordsOf(' Повернен|ВОЗВРАТ  чек а|| | і ')).toEqual([['повернен', 'возврат'], ['чек']]);
  const has = (query: string, said: string) => hasWords(fold(said), wordsOf(query));
  expect([has('повернен|возврат чек', 'Возврат без чека'), has('повернен|возврат чек', 'Повернення на касі'), has('а', 'а')]).toEqual([true, false, false]);
});
test('words: a space round «|», quotes, commas and asterisks change nothing, as an AI may write them; C++ and a number stay', () => {
  const plain = [['повернен', 'возврат'], ['чек']];
  for (const query of ['повернен | возврат чек', 'повернен| возврат, чек', '"повернен"|«возврат» чек.', '*повернен*|возврат* (чек)', 'повернен |возврат,чек;', "'повернен'|возврат чек"]) expect(wordsOf(query), query).toEqual(plain);
  expect(wordsOf('C++ c# demo-12 1000,50 об\'єкт')).toEqual([['c++'], ['c#'], ['demo-12'], ['1000,50'], ["об'єкт"]]);
});
test('words: capitals, «ё», any apostrophe', () => {
  for (const [query, said] of [["об'єкт", 'ОБ’ЄКТ здали'], ['обʼєкт', "об'єкту"], ['счет', 'Счёт выставлен'], ['ещё', 'еще раз']]) expect(hasWords(fold(said), wordsOf(query)), query).toBe(true);
});
test('every chat but the self-chat and the hidden; channels when asked for; counts and time alone in the log', async () => {
  h.talks = [{ id: 'c1', msgs: [m(100, 'чек')] }, { id: 'p1', root: '50', msgs: [m(200, 'чек')] }];
  const r = await find('чек');
  expect(h.asked).toEqual([[['c1', 'c2'], [[['чек']]], 0, 'pause']]);
  expect(h.titles).toEqual(['Команда каси', 'Ірина Зразок']);
  expect(r).toEqual({ chats: 2, channels: 0, skipped: 0, total: 1, inChats: 1, inChannels: 0, found: [{ id: 'c1', title: 'Команда каси', runs: [[m(100, 'чек')]], of: 1 }] });
  h.asked = []; h.skipped = 1;
  const all = await find('чек', { channels: true });
  expect(h.asked.map(a => [a[0], a[3]])).toEqual([[['c1', 'c2'], 'pause'], [['p1'], 'post']]);
  expect([all.chats, all.channels, all.skipped, all.found.map(f => [f.title, f.post])]).toEqual([2, 1, 2, [['Команда · Загальний', '50'], ['Команда каси', undefined]]]);
  expect(h.logs).toEqual([expect.stringMatching(/^chats searched: 2 chats, 1 talks, \d+ ms$/), expect.stringMatching(/^chats searched: 2 chats, 1 channels, 2 talks, \d+ ms, 2 not read$/)]);
});
test('a person on «Не в ШІ»: nothing by their words or name, and no word of theirs in what others\' words found', async () => {
  h.talks = [{ id: 'c1', msgs: [m(100, 'привіт'), m(110, 'чек загубився', HIDDEN)] }, { id: 'c2', msgs: [m(200, 'де чек?'), m(210, 'тс', HIDDEN), m(220, 'є')] }];
  expect(await got('чек')).toEqual([['Ірина Зразок', [['де чек?', 'є']]]]);
  expect(await got('марко')).toEqual([]);
});
test('the first query\'s before the second\'s, the newest first in each', async () => {
  h.talks = [{ id: 'c1', msgs: [m(100, 'повернення без чека')] }, { id: 'c2', msgs: [m(300, 'повернення')] }, { id: 'c1', msgs: [m(200, 'чек і повернення')] }];
  const r = await searchChats({ any: [wordsOf('повернен чек'), wordsOf('повернен')], around: 5 }, now);
  expect(r.found.map(f => f.runs[0]![0]!.at)).toEqual([200, 100, 300]);
});
test('a long talk in pieces: so many around each found message; found by the authors alone, the whole of it; 60 messages at most, the last', async () => {
  const talk = (n: number, ...hits: number[]) => Array.from({ length: n }, (_, i) => m(1000 + i, hits.includes(i) ? `чек ${i}` : `${i}`));
  h.talks = [{ id: 'c1', msgs: talk(40, 10, 12, 30) }];
  expect((await got('чек', { around: 2 }))[0]![1]).toEqual([['8', '9', 'чек 10', '11', 'чек 12', '13', '14'], ['28', '29', 'чек 30', '31', '32']]);
  expect((await find('чек', { around: 2 })).found[0]!.of).toBe(40);
  expect((await got('олена', { around: 2 }))[0]![1]).toEqual([Array.from({ length: 40 }, (_, i) => (([10, 12, 30].includes(i) ? 'чек ' : '') + i))]);
  h.talks = [{ id: 'c1', msgs: talk(100) }];
  const [[only]] = (await got('олена')).map(x => x[1] as string[][]);
  expect([only!.length, only![0], only!.at(-1)]).toEqual([60, '40', '99']);
});
test('days from midnight; a part of a title, a hidden one refused, none said so', async () => {
  h.chats!.push(chat('old', 'Стара', { lastAt: new Date(2026, 11, 24, 23, 59).getTime() }));
  await find('чек', { days: 2 });
  expect(h.asked[0]!.slice(0, 3)).toEqual([['c1', 'c2'], [[['чек']]], new Date(2026, 11, 25).getTime()]);
  h.asked = [];
  await find('чек', { chat: ' КАСИ ' });
  expect(h.asked[0]![0]).toEqual(['c1']);
  await expect(find('чек', { chat: 'кадри' })).rejects.toMatchObject({ status: 403 });
  await expect(find('чек', { chat: 'нема' })).rejects.toMatchObject({ status: 404 });
  await expect(find('чек', { chat: 'я (ви)' })).rejects.toMatchObject({ status: 404 }); // the self-chat is never searched
  expect(h.asked).toHaveLength(1);
});
test('no local data: said so, the screen never read instead', async () => {
  h.none = ['post'];
  expect(await find('чек', { channels: true })).toMatchObject({ found: [], skipped: 1 }); // the channel alone was not read
  h.none = ['pause', 'post'];
  await expect(find('чек', { channels: true })).rejects.toMatchObject({ status: 503 });
  h.chats = null;
  await expect(find('чек')).rejects.toMatchObject({ status: 503 });
});

// For an agent (api.ts GET /search, mcp.ts search_chats)
test('findTalks: the newest talks, as an agent reads messages; how many were found; what is written after the search is news to its reply', async () => {
  h.talks = [{ id: 'c1', msgs: [m(100, 'чек', { mine: true, images: ['x'], files: [{ name: 'Акт.pdf', url: '' }] })] }, { id: 'c2', msgs: [m(300, 'чек'), m(400, 'так', { replyTo: 'Олена', quote: 'чек' })] }];
  const from = Date.now(), r = await findTalks({ query: 'чек', n: 1, around: 5 });
  expect(r).toEqual({ chats: 2, total: 2, skipped: 0, talks: [{ chat: 'Ірина Зразок', of: 2, runs: [[{ at: 300, author: 'Олена Приклад', text: 'чек', images: 0, files: [] },
    { at: 400, author: 'Олена Приклад', text: 'так', replyTo: 'Олена', quote: 'чек', images: 0, files: [] }]] }] });
  expect(h.asked.map(a => a[3])).toEqual(['pause']); // the channels have read_channel
  expect(later.sinceFor('c2')).toBeGreaterThanOrEqual(from);
  await new Promise(done => setTimeout(done, 5));
  const c2 = later.sinceFor('c2');
  await findTalks({ query: 'чек', n: 2, around: 5 });
  expect(later.sinceFor('c2')).toBe(c2); // got before: from then
  expect((await findTalks({ query: 'чек', n: 2, around: 5 })).talks[1]!.runs[0]![0]).toMatchObject({ author: 'Me', images: 1, files: ['Акт.pdf'] });
  await expect(findTalks({ query: ' | а', n: 1, around: 5 })).rejects.toMatchObject({ status: 400 });
});
test('findTalks: 200 messages in all at most, each talk its share', async () => {
  h.talks = Array.from({ length: 6 }, (_, k) => ({ id: 'c1', msgs: Array.from({ length: 50 }, (_, i) => m(k * 1000 + i, 'чек')) }));
  const r = await findTalks({ query: 'чек', n: 10, around: 5 });
  expect([r.total, r.talks.map(x => x.runs.flat().length)]).toEqual([6, [33, 33, 33, 33, 33, 33]]);
});

// Review 2026-12-26: a found talk whose found message was cut out of it: «немає» about something found
const day = (n: number, text: (i: number) => string, more: (i: number) => Partial<StoreMessage> = () => ({})) => Array.from({ length: n }, (_, i) => m(1000 + i, text(i), more(i)));
test('a long talk: the message with the rarest words stays, with what stands round it; a common part of a word does not crowd it out', async () => {
  h.talks = [{ id: 'c1', msgs: day(200, i => (i === 20 ? 'Вирішили: повернення без чека до 1000' : i % 9 === 0 ? 'чекаю на відповідь' : `${i}`)) }];
  const runs = (await got('повернен|возврат чек'))[0]![1] as string[][], all = runs.flat();
  expect(all).toHaveLength(60);
  expect(runs.find(r => r.some(x => x.startsWith('Вирішили')))!.slice(0, 11)).toEqual(['15', '16', '17', 'чекаю на відповідь', '19', 'Вирішили: повернення без чека до 1000', '21', '22', '23', '24', '25']);
});
test('a long talk: every found message stays when they are few, however many go round each', async () => {
  h.talks = [{ id: 'c1', msgs: day(140, i => ([10, 55, 100].includes(i) ? `DEMO-12 ${i}` : `${i}`)) }];
  const all = ((await got('demo-12', { around: 20 }))[0]![1] as string[][]).flat();
  expect([all.length, all.filter(x => x.startsWith('DEMO'))]).toEqual([60, ['DEMO-12 10', 'DEMO-12 55', 'DEMO-12 100']]);
  expect(all.slice(-41)).toEqual(Array.from({ length: 41 }, (_, i) => (i === 20 ? 'DEMO-12 100' : `${80 + i}`))); // the newest of equals has all of its own
});
test('a long message by what stands round the found word; all of them within so many characters, the best talks first', async () => {
  h.talks = [{ id: 'c1', msgs: [m(100, `${'a'.repeat(5000)} чек ${'b'.repeat(5000)}`), m(110, 'c'.repeat(9000))] }];
  const [first, next] = (await find('чек')).found[0]!.runs[0]!;
  expect(first!.text).toBe(`…${'a'.repeat(499)} чек ${'b'.repeat(996)}…`);
  expect(next!.text).toBe(`${'c'.repeat(1500)}…`);
  h.talks = Array.from({ length: 40 }, (_, i) => ({ id: 'c1', msgs: day(12, () => `чек ${'x'.repeat(1200)}`).map(x => ({ ...x, at: x.at + i * 10_000_000 })) }));
  const r = await find('чек', { n: 20, chars: 22_000 }), size = r.found.flatMap(f => f.runs.flat()).reduce((n, x) => n + x.text.length, 0);
  expect([size <= 24_000, size > 15_000, r.total]).toEqual([true, true, 40]);
  expect(r.found[0]!.runs[0]![0]!.at).toBeGreaterThan(39 * 10_000_000);
});
test('days: a post whose only news is a hidden person\'s is not found, nor hinted at', async () => {
  h.talks = [{ id: 'p1', root: '100', msgs: [m(100, 'чек'), m(now - 1000, 'секрет', HIDDEN)] }, { id: 'p1', root: '200', msgs: [m(200, 'чек'), m(now - 1000, 'так')] }];
  expect((await find('чек', { channels: true, days: 2 })).found.map(f => f.post)).toEqual(['200']);
});
test('a hidden person\'s message joins no two talks', async () => {
  const H = 3_600_000;
  h.talks = [{ id: 'c1', msgs: [m(10 * H, 'повернення'), m(11.5 * H, 'x', HIDDEN), m(13 * H, 'чек')] }];
  expect(await got('повернен чек')).toEqual([]);
  expect(await got('чек')).toEqual([['Команда каси', [['чек']]]]);
});
test('a word may stand in the chat\'s title, but not all of them', async () => {
  h.talks = [{ id: 'c2', msgs: [m(100, 'звіт зроблю завтра', { mine: true, author: 'Я' })] }];
  expect(await got('ірин звіт')).toEqual([['Ірина Зразок', [['звіт зроблю завтра']]]]);
  expect(await got('ірин')).toEqual([]);
});

test('a long talk full of found messages: what stands round the best of them has its place too', async () => {
  h.talks = [{ id: 'c1', msgs: day(200, i => (i === 21 ? 'повернення без чека до 1000' : i % 2 ? `${i}` : 'чекаю')) }];
  const run = ((await got('повернен чек'))[0]![1] as string[][]).find(r => r.includes('повернення без чека до 1000'))!, at = run.indexOf('повернення без чека до 1000');
  expect([run[at - 4], run[at - 2], run[at + 2], run[at + 4]]).toEqual(['17', '19', '23', '25']);
});
test('the characters are shared by the talks, not taken by the first', async () => {
  h.talks = Array.from({ length: 4 }, (_, i) => ({ id: 'c1', msgs: day(12, () => `чек ${'x'.repeat(1200)}`).map(x => ({ ...x, at: x.at + i * 10_000_000 })) }));
  expect((await find('чек', { chars: 22_000 })).found.map(f => f.runs.flat().length)).toEqual([4, 4, 4, 5]); // what the first did not use goes to the last
});
