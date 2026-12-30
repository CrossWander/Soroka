// An agent reads the user's channels (channelRead.ts): a channel by a part of its name, the posts by words and days, a thread
// whole. A channel on «Не в ШІ» gives its name alone; a person's messages there are out before anything is searched or counted.
import { beforeEach, expect, test, vi } from 'vitest';
import type { StoreMessage, StoreThread } from '../src/storePage';

const h = vi.hoisted(() => { process.env.TZ = 'Europe/Kyiv'; return { // the clocks change there: a machine on UTC would test nothing
  names: {} as Record<string, string> | null, threads: {} as Record<string, unknown[]>, ends: [] as { at: number; author: string; mine: boolean }[], skipped: [] as string[], none: false,
  asked: [] as [string[], number][], logs: [] as string[], read: [] as unknown[][], first: [] as string[], gave: undefined as number | undefined }; });
vi.mock('electron', () => ({}));
vi.mock('../src/base', () => ({ settings: { aiSkip: 'Кадри, Марко Тест' }, state: { aiKept: {} }, errorText: String, log: (...a: unknown[]) => { h.logs.push(a.join(' ')); } }));
vi.mock('../src/later', () => ({ readBy: async (...a: unknown[]) => { h.read.push(a); }, firstGiven: (key: string, at: number) => { h.first.push(key); h.gave ??= at; },
  sinceFor: () => h.gave ?? Date.now(), isMark: (m: { mine: boolean; text: string }) => m.mine && m.text === 'Взяв у роботу' }));
vi.mock('../src/store', () => ({ channels: async () => h.names,
  // as the page gives them: the threads with a message since then
  channelThreads: async (ids: string[], since: number) => {
    h.asked.push([ids, since]);
    return h.none ? null : { read: Object.fromEntries(ids.filter(id => !h.skipped.includes(id)).map(id => [id, { threads: ((h.threads[id] ?? []) as StoreThread[]).filter(x => x.msgs.at(-1)!.at >= since), ends: h.ends }])), skipped: h.skipped };
  },
  thread: async (conv: string, mid: string) => (h.none ? null : ((h.threads[conv] ?? []) as StoreThread[]).find(x => x.root === mid)?.msgs ?? []) }));
const { readChannels, readPost, postNews } = await import('../src/channelRead');
const { t } = await import('../src/i18n');

const MAIN = '19:main@thread.tacv2', OLD = '19:old@thread.tacv2', OTHER = '19:other@thread.tacv2', HR = '19:hr@thread.tacv2';
const now = new Date(2026, 11, 25, 0, 5).getTime(), at = (day: number, hour: number, min = 0) => new Date(2026, 11, day, hour, min).getTime();
const m = (when: number, text: string, more: Partial<StoreMessage> = {}): StoreMessage => ({ id: String(when), at: when, author: 'Олена Приклад', from: 'a', mine: false, text, images: [], files: [], links: [], ...more });
const th = (...msgs: StoreMessage[]): StoreThread => ({ root: msgs[0].id, msgs });
const HIDDEN = { author: 'Марко Тест', from: 'b' };
beforeEach(() => {
  h.names = { [MAIN]: 'Команда · Загальний', [OLD]: 'Команда · Загальний архів', [OTHER]: 'Інша · Загальний', [HR]: 'Команда · Кадри', '19:x@thread.tacv2': '' };
  h.threads = {}; h.ends = [{ at: 1000, author: 'Олена Приклад', mine: false }, { at: 2000, author: 'Олена Приклад', mine: false }]; h.skipped = []; h.none = false;
  h.asked = []; h.logs = []; h.read = []; h.first = []; h.gave = undefined;
});

test('by name: in any case, a name given whole before a longer one; several or none: the names, nothing read; on «Не в ШІ»: refused', async () => {
  await readChannels({ channel: ' команда · загальний ', n: 20 }, now);
  expect(h.asked.map(a => a[0])).toEqual([[MAIN]]);
  await readChannels({ channel: 'архів', n: 20 }, now);
  expect(h.asked[1][0]).toEqual([OLD]);
  h.asked = [];
  await expect(readChannels({ channel: 'загальний', n: 20 }, now)).rejects.toMatchObject({ status: 409,
    message: expect.stringMatching(/Команда · Загальний \| Команда · Загальний архів \| Інша · Загальний/) });
  await expect(readChannels({ channel: 'нема', n: 20 }, now)).rejects.toMatchObject({ status: 404, message: expect.stringContaining('Інша · Загальний') });
  await expect(readChannels({ channel: 'кадри', n: 20 }, now)).rejects.toMatchObject({ status: 403 });
  expect(h.asked).toEqual([]);
});

test('no channel and no words: the channels, the newest activity first; one on «Не в ШІ» by its name alone, one without a name not at all', async () => {
  h.threads = { [MAIN]: [th(m(at(20, 9), 'a')), th(m(at(21, 9), 'b'), m(at(24, 15), 'c'))], [OTHER]: [th(m(at(24, 18), 'd'))], [HR]: [th(m(at(24, 20), 'e'))] };
  const r = await readChannels({ n: 20 }, now);
  expect(r).toEqual({ skipped: [], channels: [
    { title: 'Інша · Загальний', posts: 1, lastAt: at(24, 18), oldest: 1000 },
    { title: 'Команда · Загальний', posts: 2, lastAt: at(24, 15), oldest: 1000 },
    { title: 'Команда · Загальний архів', posts: 0, oldest: 1000 },
    { title: 'Команда · Кадри', posts: 0, hidden: true }] });
  expect(h.asked).toEqual([[[MAIN, OLD, OTHER], at(19, 0)]]); // seven days, today the seventh
});

test('days: from midnight, today included; an old post answered today is in, one of 23:59 yesterday is not', async () => {
  h.threads = { [MAIN]: [th(m(at(24, 23, 59), 'учора')), th(m(at(18, 12), 'старе питання'), m(at(25, 0, 1), 'відповідь'))] };
  const r = await readChannels({ channel: 'команда · загальний', days: 1, n: 20 }, now);
  expect(r.posts!.map(p => [p.text, p.at, p.replies, p.lastAt])).toEqual([['старе питання', at(18, 12), 1, at(25, 0, 1)]]);
  // the clocks went back on 25 October 2026: a day of 25 hours
  await readChannels({ channel: 'архів', days: 2, n: 20 }, new Date(2026, 9, 26, 0, 30).getTime());
  expect(h.asked[1][1]).toBe(new Date(2026, 9, 25, 0, 0).getTime());
});

test('words: each a part of a word, anywhere in the thread — the post, its subject, a reply, a file\'s name; every channel but the hidden, all that is kept', async () => {
  h.threads = { [MAIN]: [th(m(100, 'Повернення не йде на касі 3')), th(m(200, 'Привіт'), m(300, 'повернув'), m(400, 'каса ожила')), th(m(500, 'повернення', { subject: 'Каса 7' })),
    th(m(600, 'повернення без нічого')), th(m(700, 'дивись'), m(710, '', { files: [{ name: 'Повернення каса.docx', url: 'https://example.test/a' }] }))],
    [HR]: [th(m(800, 'повернення каса'))] };
  const r = await readChannels({ query: ' ПОВЕР  кас ', n: 20 }, now);
  expect(r.posts!.map(p => p.at)).toEqual([700, 500, 200, 100]);
  expect(r.total).toBe(4);
  expect(h.asked).toEqual([[[MAIN, OLD, OTHER], 0]]);
  expect((await readChannels({ query: 'повер', days: 1, n: 20 }, now)).total).toBe(0);
  expect(h.asked[1][1]).toBe(at(25, 0));
});

test('words: one of several variants is enough; a query with no word in it is refused, not taken for none', async () => {
  h.threads = { [MAIN]: [th(m(100, 'Возврат не идёт')), th(m(200, 'повернення об’єкта'))] };
  const find = async (query: string) => (await readChannels({ query, n: 20 }, now)).posts!.map(p => p.at);
  expect([await find('повернен|возврат'), await find("повернен|возврат об'єкт")]).toEqual([[200, 100], [200]]);
  await expect(readChannels({ query: ' | а', n: 20 }, now)).rejects.toMatchObject({ status: 400 });
});

// No sign of a person on «Не в ШІ»: no match by their words, no time or count of their reply, no text or name of their post
test('a person on «Не в ШІ»: out before the search, the counts and the times', async () => {
  h.threads = { [MAIN]: [th(m(at(24, 10), 'питання'), m(at(24, 11), 'так'), m(at(24, 12), 'секрет', HIDDEN)), th(m(at(24, 9), 'секретний пост', HIDDEN), m(at(24, 13), 'відповідь'))] };
  const find = (query: string) => readChannels({ channel: 'команда · загальний', query, n: 20 }, now);
  expect((await find('секрет')).total).toBe(0);
  const r = await readChannels({ channel: 'команда · загальний', n: 20 }, now);
  expect(r.posts).toEqual([
    { post: `post:${MAIN}/${at(24, 9)}`, channel: 'Команда · Загальний', at: at(24, 9), author: '', text: '', replies: 1, lastAt: at(24, 13) },
    { post: `post:${MAIN}/${at(24, 10)}`, channel: 'Команда · Загальний', at: at(24, 10), author: 'Олена Приклад', text: 'питання', replies: 1, lastAt: at(24, 11) }]);
  h.threads = { [MAIN]: [th(m(at(18, 9), 'старе'), m(at(24, 9), 'нове', HIDDEN)), th(m(at(24, 9), 'сам', HIDDEN))] };
  expect(await readChannels({ channel: 'команда · загальний', n: 20 }, now)).toMatchObject({ posts: [], total: 0 });
});

test('the rows: the newest activity first, n of them, the total told; the user\'s own as Me; a long text cut; a file alone by its name', async () => {
  h.threads = { [MAIN]: [th(m(at(20, 9), 'x'.repeat(300), { mine: true })), th(m(at(21, 9), '', { files: [{ name: 'Plan.docx', url: 'https://example.test/p' }], subject: 'План' })), th(m(at(22, 9), 'нове'))] };
  const r = await readChannels({ channel: 'команда · загальний', n: 2 }, now);
  expect([r.total, r.skipped.length, r.posts!.map(p => p.at)]).toEqual([3, 0, [at(22, 9), at(21, 9)]]);
  expect(r.posts![1]).toMatchObject({ subject: 'План', text: '[file: Plan.docx]' });
  const mine = (await readChannels({ channel: 'команда · загальний', n: 9 }, now)).posts![2];
  expect([mine.author, mine.text]).toEqual(['Me', `${'x'.repeat(200)}…`]);
  expect(r.channels).toEqual([{ title: 'Команда · Загальний', posts: 3, lastAt: at(22, 9), oldest: 1000 }]);
  expect(h.logs[0]).toMatch(/^channels read: 1, 3 posts, 3 found, \d+ ms$/); // numbers only
  expect(h.first.slice(0, 2)).toEqual([`post:${MAIN}/${at(22, 9)}`, `post:${MAIN}/${at(21, 9)}`]); // those given out: what comes after is news to a reply
});

test('readPost: the post always and its last n replies, files by name, pictures counted; what comes after it is news to the agent\'s reply', async () => {
  const post = m(1000, 'Сервіс не відповідає', { subject: 'Тема' }), key = `post:${MAIN}/1000`;
  h.threads = { [MAIN]: [th(post, m(1001, 'перша'), m(1002, 'друга', { mine: true, images: ['a', 'b'] }), m(1003, 'тс', HIDDEN),
    m(1004, 'третя', { replyTo: 'Марко Тест', quote: 'тс', files: [{ name: 'log.txt', url: 'https://example.test/l' }] }))] };
  const r = await readPost(key, 2);
  expect(r).toEqual({ channel: 'Команда · Загальний', total: 4, messages: [
    { at: 1000, author: 'Олена Приклад', text: 'Сервіс не відповідає', subject: 'Тема', images: 0, files: [] },
    { at: 1002, author: 'Me', text: 'друга', images: 2, files: [] },
    { at: 1004, author: 'Олена Приклад', text: 'третя', images: 0, files: ['log.txt'] }] }); // no quote of a hidden person's
  expect(h.read).toEqual([[key, { chatId: MAIN, post: '1000' }, 1004]]); // up to its last message, not to now: one on its way comes later
  expect(h.logs).toEqual(['post read: 4 messages']);
});
test('readPost: a deleted post stands empty before its replies; a wrong key, a channel not the user\'s, nothing kept: 404; a hidden channel: 403', async () => {
  h.threads = { [MAIN]: [{ root: '1000', msgs: [m(1001, 'відповідь')] }, th(m(2000, 'сам', HIDDEN))], [HR]: [th(m(1000, 'кадри'))] };
  expect(await readPost(`post:${MAIN}/1000`, 50)).toEqual({ channel: 'Команда · Загальний', total: 2, messages: [
    { at: 1000, author: '', text: '', images: 0, files: [] }, { at: 1001, author: 'Олена Приклад', text: 'відповідь', images: 0, files: [] }] });
  h.read = [];
  for (const key of ['1000', 'post:19:none@thread.tacv2/1000', 'post:19:x@thread.tacv2/1000', `post:${MAIN}/9`, `post:${MAIN}/2000`]) await expect(readPost(key, 50), key).rejects.toMatchObject({ status: 404 });
  await expect(readPost(`post:${HR}/1000`, 50)).rejects.toMatchObject({ status: 403 });
  expect(h.read).toEqual([]);
});

test('no local data: said so, the screen never read instead', async () => {
  h.none = true;
  const no = { status: 503, message: t('err.postNoData') };
  await expect(readChannels({ n: 20 }, now)).rejects.toMatchObject(no);
  await expect(readPost(`post:${MAIN}/1000`, 50)).rejects.toMatchObject(no);
  h.none = false; h.names = null;
  await expect(readChannels({ n: 20 }, now)).rejects.toMatchObject(no);
  await expect(readPost(`post:${MAIN}/1000`, 50)).rejects.toMatchObject(no);
});

// The review of 2026-12-25
test('since when a channel is kept: the oldest of the threads\' last messages, a hidden person\'s aside; a channel not read by its name', async () => {
  h.ends = [{ at: 500, author: 'Марко Тест', mine: false }, { at: 900, author: 'Марко Тест', mine: true }, { at: 1000, author: 'Олена Приклад', mine: false }];
  h.skipped = [OTHER];
  const r = await readChannels({ n: 20 }, now);
  expect(r.channels.map(c => c.oldest)).toEqual([900, 900, undefined]); // the user's own counts, whoever's name Teams lends it
  expect(r.skipped).toEqual(['Інша · Загальний']);
  expect(h.logs[0]).toMatch(/ ms, 1 not read$/);
  h.ends = [{ at: 500, author: 'Марко Тест', mine: false }];
  expect((await readChannels({ channel: 'архів', n: 20 }, now)).channels).toEqual([{ title: 'Команда · Загальний архів', posts: 0 }]);
});
test('words: the author\'s name is one of them, «me» the user\'s own; a hidden person\'s name finds nothing', async () => {
  h.threads = { [MAIN]: [th(m(100, 'повернення')), th(m(200, 'повернення', { mine: true })), th(m(300, 'повернення', HIDDEN))] };
  const find = async (query: string) => (await readChannels({ query, n: 20 }, now)).posts!.map(p => p.at);
  expect([await find('олена повер'), await find('me повер'), await find('марко')]).toEqual([[100], [200], []]);
});

// An agent watches the post it was given (`Soroka.exe --watch-post`): what came there since it got it
test('postNews: the replies after the agent got the post, the user\'s own too; not the mark, not an agent\'s, not a hidden person\'s', async () => {
  const key = `post:${MAIN}/1000`;
  h.gave = 1002;
  h.threads = { [MAIN]: [th(m(1000, 'Каса 3 стоїть'), m(1002, 'вже читане'), m(1003, 'Взяв у роботу', { mine: true }), m(1004, 'лише на ній', { files: [{ name: 'log.txt', url: 'https://example.test/l' }] }),
    m(1005, 'і на касі 5', { mine: true }), m(1006, 'Перевірив: зв’язок', { mine: true, ai: true }), m(1007, 'тс', HIDDEN))] };
  expect(await postNews(key)).toEqual({ channel: 'Команда · Загальний', total: 2, since: 1005, messages: [
    { at: 1004, author: 'Олена Приклад', text: 'лише на ній', images: 0, files: ['log.txt'] }, { at: 1005, author: 'Me', text: 'і на касі 5', images: 0, files: [] }] });
  expect(h.read).toEqual([]); // the command has not printed it yet
  await postNews(key, { told: 1005 });
  expect(h.read).toEqual([[key, { chatId: MAIN, post: '1000' }, 1005]]); // told up to there: no news to the agent's reply any more
  expect(h.logs).toEqual(['post watched', 'post news: 2 messages']);
});
test('postNews: nothing new, or a hidden person\'s alone: nothing is counted as told; the newest 20 of many', async () => {
  const key = `post:${MAIN}/1000`;
  h.gave = 1002;
  h.threads = { [MAIN]: [th(m(1000, 'a'), m(1002, 'b'), m(1007, 'тс', HIDDEN))] };
  expect(await postNews(key, { since: 1002 })).toEqual({ channel: 'Команда · Загальний', total: 0, since: 1002, messages: [] });
  expect(h.read).toEqual([]);
  h.threads = { [MAIN]: [th(m(1000, 'a'), ...Array.from({ length: 25 }, (_, i) => m(1010 + i, `${i}`)))] };
  const r = await postNews(key, { since: 1002 });
  expect([r.total, r.messages.length, r.messages[0]!.text, r.messages.at(-1)!.text]).toEqual([25, 20, '5', '24']);
  expect(h.logs.filter(l => l === 'post watched').length).toBeLessThan(2); // each 15 s: said once
});
test('postNews: a post no agent got since Soroka started counts from the first look, none of its old replies told', async () => {
  const key = `post:${MAIN}/3000`, soon = Date.now() + 60_000;
  h.threads = { [MAIN]: [th(m(3000, 'a'), m(3001, 'старе'))] };
  expect((await postNews(key)).total).toBe(0);
  expect(h.first).toEqual([key]);
  h.threads = { [MAIN]: [th(m(3000, 'a'), m(3001, 'старе'), m(soon, 'нове'))] };
  expect((await postNews(key)).messages.map(x => x.text)).toEqual(['нове']);
});
test('postNews: refused as read_post is', async () => {
  h.threads = { [HR]: [th(m(1000, 'кадри'))] };
  await expect(postNews('post:"x"')).rejects.toMatchObject({ status: 404 });
  await expect(postNews(`post:${HR}/1000`)).rejects.toMatchObject({ status: 403 });
  h.none = true;
  await expect(postNews(`post:${MAIN}/1000`)).rejects.toMatchObject({ status: 503 });
});
