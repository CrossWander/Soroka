// store.postThread: a channel post and its replies from Teams' local data. Teams usually keeps every reply there; when fewer
// than the post's own count are, the thread is opened (Teams loads it) and read again, then closed, whatever happens.
import { afterEach, expect, test, vi } from 'vitest';
import type { StoreMessage } from '../src/storePage';

const h = vi.hoisted(() => ({ reads: [] as StoreMessage[][], ops: [] as string[] }));
vi.mock('../src/base', () => ({ log() {}, errorText: String }));
vi.mock('../src/teams', () => ({ storeRun: async (arg: { op: string }) => {
  h.ops.push(arg.op);
  if (arg.op === 'conversations') return { suffix: 's', me: 'me', chats: [], places: { '19:ch@thread.tacv2': 'Команда · Загальний' } };
  return { msgs: (h.reads.length > 1 ? h.reads.shift() : h.reads[0]) ?? [], oldest: null };
} }));
const { postThread, place, reset } = await import('../src/store');

const msg = (id: string, text: string, subject?: string): StoreMessage => ({ id, at: Number(id), author: 'Олена Приклад', from: 'a', mine: false, text, images: [], ...(subject ? { subject } : {}) });
const root = msg('1000', 'Сервіс не відповідає', 'Тема поста');
const replies = (n: number) => Array.from({ length: n }, (_, i) => msg(String(1001 + i), `відповідь ${i + 1}`));
const opener = () => { const calls = { open: 0, close: 0 }; return { calls, open: async () => { calls.open++; return async () => { calls.close++; }; } }; };
afterEach(() => { vi.useRealTimers(); h.reads = []; h.ops = []; });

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
