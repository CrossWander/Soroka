// store.readChats when Teams' local data and the drawn list disagree on a chat: the watcher (the only reader with a look of
// its own, onDiffer) gets a few quick looks while it lasts, not one every 2 s for hours (seen 2026-12-04) and not none because
// another reader (a Claude session, the summary) saw it first; the log has it once.
import { beforeEach, expect, test, vi } from 'vitest';
import type { Chat } from '../src/teams';

const h = vi.hoisted(() => ({ logs: [] as string[], screen: [] as Chat[], unreadInData: false }));
vi.mock('../src/base', () => ({ log: (...a: unknown[]) => h.logs.push(a.join(' ')), errorText: String }));
vi.mock('../src/teams', () => ({
  chatList: async () => h.screen,
  storeRun: async () => ({ me: 'me', chats: [{ id: '19:g@thread.v2', type: 'Chat', title: 'G', preview: 'Ann: hi', memberIds: [], lastId: '10',
    lastAt: Date.now(), lastFrom: 'ann', lastFromName: 'Ann', lastText: 'hi', lastKind: 'Text', horizon: h.unreadInData ? 5 : 10, mentionsMe: false }] }),
}));
const { readChats } = await import('../src/store');

beforeEach(async () => {
  h.screen = [{ id: '19:g@thread.v2', title: 'G', preview: 'Ann: hi', time: '', type: 'group', unread: false, mention: false }];
  h.unreadInData = false;
  await readChats(); // they agree: whatever came before is over
  h.logs.length = 0;
  h.unreadInData = true; // the data has a new message the list does not show yet
});

test("another reader seeing the disagreement first does not use up the watcher's look", async () => {
  const look = vi.fn();
  await readChats();
  await readChats(look);
  expect(look).toHaveBeenCalledTimes(1);
});

test('a disagreement that stays gets three quick looks, and one log line', async () => {
  const look = vi.fn();
  for (let i = 0; i < 6; i++) await readChats(look);
  expect([look.mock.calls.length, h.logs.filter(l => l.startsWith('store disagrees')).length]).toEqual([3, 1]);
});
