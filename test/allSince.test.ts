// store.allSince, the nest's read: every chat with a message in the last days, each read rich and on its own — one chat
// failing (a huge chain, a timeout) is that chat's, not the store's for every other reader.
import { beforeEach, expect, test, vi } from 'vitest';
import type { StoreChat } from '../src/storePage';

const day = 86_400_000;
const midnight = new Date(); midnight.setHours(0, 0, 0, 0);
const since = midnight.getTime() - 7 * day;
const chat = (id: string, title: string, lastAt: number): StoreChat => ({ id, type: 'Chat', title, preview: '', memberIds: [], lastId: '1', lastAt,
  lastFrom: 'x', lastFromName: title, lastText: '', lastKind: 'RichText/Html', horizon: 1, mentionsMe: false });
const h = vi.hoisted(() => ({ calls: [] as Record<string, unknown>[], failConv: false, fail: [] as string[] }));
vi.mock('../src/base', () => ({ log: () => {}, errorText: String }));
vi.mock('../src/teams', () => ({
  storeRun: async (arg: Record<string, unknown>) => {
    h.calls.push(arg);
    const now = Date.now();
    if (arg.op === 'conversations') {
      if (h.failConv) throw new Error('no database');
      return { suffix: 's', me: 'me', places: {}, chats: [chat('19:a@thread.v2', 'A', now - 3_600_000), chat('19:b@thread.v2', 'B', now - 7_200_000),
        chat('19:old@thread.v2', 'OLD', now - 10 * day)] };
    }
    if (h.fail.includes(String(arg.id))) throw new Error('timeout');
    const m = (at: number) => ({ id: String(at), at, author: 'X', from: 'x', mine: false, text: 't', images: [], links: [], files: [] });
    return { msgs: [m(Number(arg.since) - 1), m(Number(arg.since) + 1)], oldest: null };
  },
}));
const { allSince, reset, state } = await import('../src/store');

beforeEach(() => { reset(); h.calls.length = 0; h.failConv = false; h.fail = []; });

test('allSince: the chats with a message since then, each read rich, only their messages since then', async () => {
  const got = await allSince(since);
  expect(got!.parts.map(p => [p.title, p.msgs.length])).toEqual([['A', 1], ['B', 1]]);
  expect(got!.skipped).toBe(0);
  expect(h.calls.filter(c => c.op === 'messages')).toEqual([
    { op: 'messages', suffix: 's', id: '19:a@thread.v2', since, max: 2000, rich: true },
    { op: 'messages', suffix: 's', id: '19:b@thread.v2', since, max: 2000, rich: true }]);
});
test('allSince: a chat that fails is skipped and counted; the store stays on for every other reader', async () => {
  h.fail = ['19:b@thread.v2'];
  const got = await allSince(since);
  expect([got!.parts.map(p => p.title), got!.skipped]).toEqual([['A'], 1]);
  expect(state()).toBe('ok');
});
test("allSince: every chat failing, or Teams' local data off: null", async () => {
  h.fail = ['19:a@thread.v2', '19:b@thread.v2'];
  expect(await allSince(since)).toBeNull();
  expect(state()).toBe('ok');
  reset();
  h.failConv = true;
  expect(await allSince(since)).toBeNull();
  expect(state()).toBe('off');
});
