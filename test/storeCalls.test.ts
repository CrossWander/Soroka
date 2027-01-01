// store.calls: Teams' call history for missed-call cards. Its own failures never turn the store off (the chats go on being
// read from Teams' data) and are logged once each; records none of which can be read are said once too.
import { beforeEach, expect, test, vi } from 'vitest';

const h = vi.hoisted(() => ({ logs: [] as string[], ops: [] as string[], history: (): unknown => [], places: {} as Record<string, string>, newest: {} as Record<string, number>, off: false, people: (): unknown => ({ known: ['8:orgid:a'] }), chats: null as object[] | null, search: (ids: string[]): unknown => ({ found: [], failed: [] }) }));
vi.mock('../src/base', () => ({ log: (...a: unknown[]) => h.logs.push(a.join(' ')), errorText: (e: Error) => e.message }));
vi.mock('../src/teams', () => ({
  storeRun: async (arg: { op: string; ids?: string[] }) => {
    h.ops.push(arg.op);
    if (h.off) throw new Error('no database');
    if (arg.op === 'callHistory') return h.history();
    if (arg.op === 'search') return h.search(arg.ids!);
    if (arg.op === 'people') return h.people();
    return { suffix: 's', me: 'me', chats: h.chats ?? [{ id: '19:g@thread.v2', type: 'Chat', title: 'G', preview: '', memberIds: [], lastId: '1', lastAt: Date.now(),
      lastFrom: 'me', lastFromName: '', lastText: '', lastKind: 'Text', horizon: 1, mentionsMe: false }], places: h.places, newest: h.newest };
  },
}));
const store = await import('../src/store');
const lines = () => h.logs.filter(l => l.startsWith('store calls'));

beforeEach(() => { store.reset(); h.logs.length = 0; h.ops.length = 0; h.history = () => []; h.places = {}; h.newest = {}; h.off = false; h.chats = null; });

test('store.calls: none before the store answers; a failure is logged once per new error and leaves the store on', async () => {
  expect(await store.calls()).toBeNull();
  expect(h.ops).not.toContain('callHistory');
  await store.chats();
  h.history = () => { throw new Error('no store call-history'); };
  expect([await store.calls(), await store.calls()]).toEqual([null, null]);
  expect(store.state()).toBe('ok');
  expect(lines()).toEqual(['store calls: no store call-history']);
  h.history = () => { throw new Error('other'); };
  await store.calls();
  expect(lines()).toHaveLength(2);
});

test('store.calls: records with no id or readable time are logged once', async () => {
  await store.chats();
  h.history = () => [{ id: '', at: '' }, { id: '', at: '' }];
  const got = [await store.calls(), await store.calls()];
  expect(got.map(g => g?.calls.length)).toEqual([2, 2]);
  expect(lines()).toEqual(['store calls: records there, none readable']);
});

test('store.search: 40 chats at a time; a part that fails is counted and logged, the others come, the store stays on; none read: null', async () => {
  const ids = Array.from({ length: 100 }, (_, i) => ({ id: `c${i}`, title: `Чат ${i}` })), asked: number[] = [];
  h.search = some => { asked.push(some.length); if (some[0] === 'c40') throw new Error('slow'); return { found: [{ id: some[0], msgs: [] }], failed: some[0] === 'c80' ? ['c81'] : [] }; };
  expect(await store.search(ids, [[['чек']]], 0, 'pause')).toEqual({ found: [{ id: 'c0', msgs: [] }, { id: 'c80', msgs: [] }], skipped: 41 });
  expect([asked, store.state(), h.logs.filter(l => l.startsWith('not searched'))]).toEqual([[40, 40, 20], 'ok', ['not searched: 41, slow']]);
  h.search = () => { throw new Error('slow'); };
  expect([await store.search(ids, [[['чек']]], 0, 'pause'), await store.search([], [[['чек']]], 0, 'pause')]).toEqual([null, { found: [], skipped: 0 }]);
});
test('store.search: 20 seconds at most, the chats not reached are counted', async () => {
  await store.chats();
  const now = vi.spyOn(Date, 'now');
  let t = Date.now();
  now.mockImplementation(() => t);
  h.search = some => { t += 21_000; return { found: [{ id: some[0], msgs: [] }], failed: [] }; };
  try {
    expect(await store.search(Array.from({ length: 90 }, (_, i) => ({ id: `c${i}`, title: '' })), [[['чек']]], 0, 'pause')).toEqual({ found: [{ id: 'c0', msgs: [] }], skipped: 50 });
  } finally { now.mockRestore(); }
  expect(h.logs.filter(l => l.startsWith('not searched'))).toEqual(['not searched: 50, no time left']);
});

test('store.takeChats: the group chats and one-on-ones to choose from, written in for the last 30 days, the latest first; the user\'s own notes are none', async () => {
  const now = Date.now(), day = 86_400_000, chat = (id: string, title: string, ago: number, type = 'Chat') => ({ id, title, type, lastAt: now - ago * day, lastId: '1', lastFrom: 'x', lastFromName: '', lastText: '', horizon: 0 });
  h.chats = [chat('48:notes', 'Я', 0), chat('19:me_olena@unq.gbl.spaces', 'Олена Приклад', 2), chat('19:p@thread.v2', 'К'.repeat(300), 1), chat('19:meeting_x@thread.v2', 'Нарада', 3, 'Meeting'),
    chat('19:old@thread.v2', 'Старий', 31), chat('19:x@thread.v2', '', 1), chat('19:sky@thread.skype', 'Давній', 1)];
  expect(await store.takeChats(now)).toEqual([{ id: '19:p@thread.v2', title: 'К'.repeat(200) }, { id: '19:me_olena@unq.gbl.spaces', title: 'Олена Приклад' }, { id: '19:meeting_x@thread.v2', title: 'Нарада' }]);
});
test('store.members: who is in a chat, by the last read of the list; not known: nobody', async () => {
  h.chats = [{ id: '19:p@thread.v2', title: 'Команда проєкту', type: 'Chat', lastAt: Date.now(), lastId: '1', lastText: '', preview: '', memberIds: ['8:a', '8:b'] }];
  await store.takeChats();
  expect([store.members('19:p@thread.v2'), store.members('19:x@thread.v2')]).toEqual([['8:a', '8:b'], []]);
});
test('store.channelList: written in for the last 30 days, the latest first, none without a name; no times at all: all of them by name', async () => {
  const D = 86_400_000, now = Date.now();
  h.places = { a: 'Команда · Кадри', b: 'Команда · Загальний', c: 'Команда · Архів', d: '' };
  h.newest = { a: now - 20 * D, b: now - D, c: now - 40 * D, d: now };
  expect(await store.channelList(now)).toEqual([{ id: 'b', title: 'Команда · Загальний' }, { id: 'a', title: 'Команда · Кадри' }]);
  h.newest = { a: 0, b: 0, c: 0, d: now };
  expect((await store.channelList(now)).map(c => c.id)).toEqual(['c', 'b', 'a']);
  h.off = true;
  expect(await store.channelList(now)).toEqual([]);
});

test('store.newest: when a channel was written in last, by the last read; not known: 0', async () => {
  h.off = false; store.reset();
  expect(store.newest('a')).toBe(0);
  h.places = { a: 'Команда · Кадри' }; h.newest = { a: 7 };
  await store.channelList();
  expect([store.newest('a'), store.newest('b')]).toEqual([7, 0]);
});

test('store.known: who is of the organisation; not to be read, nobody is told from an outsider, and the store stays on', async () => {
  expect(await store.known(['8:orgid:a', '8:live:b'])).toEqual(new Set(['8:orgid:a']));
  h.people = () => { throw new Error('no database for profiles'); };
  expect(await store.known(['8:orgid:a'])).toBeNull();
  expect(store.state()).toBe('ok');
  expect(h.logs).toContain('people not read: no database for profiles');
  store.reset(); h.off = true;
  expect(await store.known(['8:orgid:a'])).toBeNull();
});
