// store.postThread: a channel post and its replies from Teams' local data. Teams usually keeps every reply there; when fewer
// than the post's own count are, the thread is opened (Teams loads it) and read again, then closed, whatever happens.
import { afterEach, expect, test, vi } from 'vitest';
import type { StoreMessage } from '../src/storePage';

const h = vi.hoisted(() => ({ reads: [] as StoreMessage[][], ops: [] as string[], logs: [] as string[], broken: false, channelRead: 0, items: [] as object[],
  threads: {} as Record<string, () => unknown>, noConv: false }));
vi.mock('../src/base', () => ({ log: (s: string) => { h.logs.push(s); }, errorText: String }));
vi.mock('../src/teams', () => ({ storeRun: async (arg: { op: string; id: string }) => {
  h.ops.push(arg.op);
  if (arg.op === 'conversations' && h.noConv) throw new Error('no conversations');
  if (arg.op === 'threads') return h.threads[arg.id]();
  if (arg.op === 'thread' && h.broken) throw new Error('the Teams page did not answer in 30 s (a script)');
  if (arg.op === 'conversations') return { suffix: 's', me: 'me', chats: [], places: { '19:ch@thread.tacv2': 'Команда · Загальний' }, reads: { '19:ch@thread.tacv2': h.channelRead } };
  if (arg.op === 'activity') return h.items;
  return { msgs: (h.reads.length > 1 ? h.reads.shift() : h.reads[0]) ?? [], oldest: null };
} }));
const { postThread, place, readSince, reset, channels, channelThreads, thread, state } = await import('../src/store');

const msg = (id: string, text: string, subject?: string): StoreMessage => ({ id, at: Number(id), author: 'Олена Приклад', from: 'a', mine: false, text, images: [], ...(subject ? { subject } : {}) });
const root = msg('1000', 'Сервіс не відповідає', 'Тема поста');
const replies = (n: number) => Array.from({ length: n }, (_, i) => msg(String(1001 + i), `відповідь ${i + 1}`));
const opener = () => { const calls = { open: 0, close: 0 }; return { calls, open: async () => { calls.open++; return async () => { calls.close++; }; } }; };
afterEach(() => { vi.useRealTimers(); h.reads = []; h.ops = []; h.items = []; h.channelRead = 0; h.threads = {}; h.noConv = false; h.broken = false; h.logs = []; });

test('every reply already there: one read, the thread is not opened; the subject heads the post', async () => {
  h.reads = [[root, ...replies(2)]];
  const o = opener();
  const got = await postThread('19:ch@thread.tacv2', '1000', 2, o.open);
  expect(got!.map(m => m.text)).toEqual(['Тема поста\n\nСервіс не відповідає', 'відповідь 1', 'відповідь 2']);
  expect(o.calls).toEqual({ open: 0, close: 0 });
});

test('fewer replies than the post counts: opened once, read until they are all there, closed', async () => {
  vi.useFakeTimers();
  h.reads = [[root, ...replies(2)], [root, ...replies(2)], [root, ...replies(3)]];
  const o = opener();
  const done = postThread('19:ch@thread.tacv2', '1000', 3, o.open);
  await vi.advanceTimersByTimeAsync(2000);
  expect((await done)!).toHaveLength(4);
  expect(o.calls).toEqual({ open: 1, close: 1 });
});

test('the replies never all come: after 10 s what is there goes, and the thread is closed', async () => {
  vi.useFakeTimers();
  h.reads = [[root, ...replies(1)]];
  const o = opener();
  const done = postThread('19:ch@thread.tacv2', '1000', 5, o.open);
  await vi.advanceTimersByTimeAsync(11_000);
  expect((await done)!).toHaveLength(2);
  expect(o.calls).toEqual({ open: 1, close: 1 });
});

// «Не в ШІ» goes by the channel's name: right after a page load (store.reset) no conversations are read yet; the name is
// read then, never a stand-in that would pass the check
test("a channel's name right after a page load: read then; a channel without one: ''", async () => {
  reset();
  expect(await place('19:ch@thread.tacv2')).toBe('Команда · Загальний');
  expect(await place('19:other@thread.tacv2')).toBe('');
});

// The post itself may not survive the reading (a card or a file alone has no text; a deleted post keeps its replies): the
// replies are counted without it. No chain at all: nothing to wait for
test('a post without its own text: its replies counted alone, the thread not opened for nothing', async () => {
  h.reads = [replies(2)];
  const o = opener();
  expect((await postThread('19:ch@thread.tacv2', '1000', 2, o.open))!).toHaveLength(2);
  expect(o.calls).toEqual({ open: 0, close: 0 });
});
test('no chain of the post: none at once, the thread not opened', async () => {
  h.reads = [[]];
  const o = opener();
  expect(await postThread('19:ch@thread.tacv2', '1000', 3, o.open)).toEqual([]);
  expect(o.calls).toEqual({ open: 0, close: 0 });
});

// Teams keeps one read mark for every device: the channel's, or the post's alone in Activity (its thread opened from there,
// the rest of the channel unread)
test('readSince: the channel read after the post came, or the post\'s own Activity item read; another post\'s or an older one says nothing', async () => {
  const CH = '19:ch@thread.tacv2', came = 1_000_000, item = (over: object) => ({ id: 'a', thread: CH, root: '1000', at: came - 2000, read: true, ...over });
  const read = () => readSince(CH, came, '1000');
  expect(await read()).toBe(false);
  h.channelRead = came - 60_000;
  expect(await read()).toBe(false);
  h.channelRead = came + 60_000;
  expect(await read()).toBe(true);
  h.channelRead = 0;
  for (const [over, want] of [[{}, true], [{ read: false }, false], [{ root: '2000' }, false], [{ thread: '19:x@thread.tacv2' }, false], [{ at: came - 60_000 }, false]] as const) {
    h.items = [item(over)];
    expect(await read(), JSON.stringify(over)).toBe(want);
  }
});

// An agent reads the channels (channelRead.ts): every channel read on its own. A failure inside store's call() would send every
// other reader back to the screen, so one channel's is only counted
const kept = { threads: [{ root: '1000', msgs: [root] }], ends: [{ at: 1000, author: 'Олена Приклад', mine: false }] };
test('channelThreads: a channel that cannot be read is counted, the others come, the store stays on', async () => {
  reset();
  h.threads = { a: () => kept, b: () => { throw new Error('the Teams page did not answer in 30 s (a script)'); }, c: () => kept };
  expect(await channelThreads(['a', 'b', 'c'], 0)).toEqual({ read: { a: kept, c: kept }, skipped: ['b'] });
  expect(state()).toBe('ok');
  expect(h.logs).toEqual(['channels not read: 1, Error: the Teams page did not answer in 30 s (a script)']);
  expect(await channelThreads(['b'], 0)).toBeNull(); // none of them: nothing to tell the agent from
  expect(state()).toBe('ok');
  expect(await channelThreads([], 0)).toEqual({ read: {}, skipped: [] });
});
test('channelThreads: the channels not reached in 20 s are counted too: the agent\'s call is cut at 60', async () => {
  vi.useFakeTimers();
  h.threads = { a: () => kept, slow: () => new Promise((_, no) => setTimeout(() => no(new Error('30 s')), 30_000)), c: () => kept, d: () => kept };
  const done = channelThreads(['a', 'slow', 'c', 'd'], 0);
  await vi.advanceTimersByTimeAsync(31_000);
  expect(await done).toEqual({ read: { a: kept }, skipped: ['slow', 'c', 'd'] });
});
test('channels and thread: the names read afresh, a thread as Teams keeps it; no local data: null', async () => {
  reset();
  expect(await channels()).toEqual({ '19:ch@thread.tacv2': 'Команда · Загальний' });
  await channels();
  expect(h.ops).toEqual(['conversations', 'conversations']);
  h.reads = [[root, ...replies(1)]];
  expect((await thread('19:ch@thread.tacv2', '1000'))!.map(m => [m.id, m.subject])).toEqual([['1000', 'Тема поста'], ['1001', undefined]]);
  reset(); h.noConv = true;
  expect([await channels(), await thread('19:ch@thread.tacv2', '1000'), await channelThreads(['a'], 0)]).toEqual([null, null, null]);
  reset();
});

test('thread: one that cannot be read is null, and the store stays on for every other reader', async () => {
  reset(); h.broken = true;
  expect(await thread('19:ch@thread.tacv2', '1000')).toBeNull();
  expect(state()).toBe('ok');
  expect(h.logs).toEqual(['post not read: Error: the Teams page did not answer in 30 s (a script)']);
  h.broken = false; h.reads = [[root]];
  expect(await thread('19:ch@thread.tacv2', '1000')).toHaveLength(1);
});
