// What Soroka does with a Teams link Windows hands it (src/linkHandler.ts): decided when the load's turn comes, never under a
// call or a ring on the chats page; the same link twice is one load; a link that waited too long is handed back. Made-up ids.
import { beforeEach, expect, test, vi } from 'vitest';

const h = vi.hoisted(() => ({
  status: 'ready' as string, callWin: null as null | { restore(): void; focus(): void }, calling: false,
  queue: [] as (() => Promise<unknown>)[], connect: [] as string[], cards: [] as string[], shown: 0,
  mode: false, canJoin: true, got: 'came', opened: [] as string[], waits: 0, focused: 0, answers: true,
}));
vi.mock('electron', () => ({ app: { isPackaged: false }, clipboard: { writeText() {} } }));
vi.mock('../src/base', () => ({ log() {}, errorText: String, serial: (fn: () => Promise<unknown>) => new Promise(ok => h.queue.push(() => fn().then(ok))) }));
vi.mock('../src/teams', () => ({ TEAMS_URL: 'https://teams.cloud.microsoft/', openMeeting: async (path: string) => { h.opened.push(path); return h.canJoin; } }));
vi.mock('../src/callWindow', () => ({ ownMode: () => h.mode, expectCall: async () => { h.waits++; return h.got; } }));
vi.mock('../src/store', () => ({ signedTenant: async () => 't1' }));
vi.mock('../src/network', () => ({ answers: async () => h.answers }));
vi.mock('../src/i18n', () => ({ t: (k: string) => k }));
vi.mock('../src/toast', () => ({ toast: (o: { title: string }) => h.cards.push(o.title) }));
vi.mock('../src/pageLoad', () => ({ get status() { return h.status; }, connect: async (_o: boolean, url: string) => { h.connect.push(url); }, calling: async () => h.calling }));
vi.mock('../src/teamsWindow', () => ({ showTeamsPlain: () => { h.shown++; } })); // a link's page: no quick view over it
vi.mock('../src/calls', () => ({ get callWin() { return h.callWin; } }));
const { takeLink, linkReady } = await import('../src/linkHandler');

const run = async () => { while (h.queue.length) await h.queue.shift()!(); };
const MEET = 'msteams:/l/meetup-join/19:meeting_A@thread.v2/0', CHAT = 'msteams:/l/chat/0/0?tenantId=t1';
let now = 1_000_000;
beforeEach(() => {
  Object.assign(h, { status: 'ready', callWin: null, calling: false, queue: [], connect: [], cards: [], shown: 0, mode: false, canJoin: true, got: 'came', opened: [], waits: 0, focused: 0, answers: true });
  now += 3_600_000; vi.spyOn(Date, 'now').mockImplementation(() => now);
});

test('a meeting opens on its turn', async () => {
  void takeLink(MEET); await run();
  expect(h.connect).toEqual(['https://teams.cloud.microsoft/v2/?meetingjoin=true#/l/meetup-join/19:meeting_A@thread.v2/0']);
});
// 2026-12-31: each meeting's link loaded Teams anew: 9 s, the chats gone meanwhile
test('a meeting where Teams makes the call\'s window itself: by its own command, no load, the main window as it was', async () => {
  h.mode = true;
  void takeLink(MEET); await run(); await run();
  expect([h.opened, h.waits, h.connect, h.shown]).toEqual([['/l/meetup-join/19:meeting_A@thread.v2/0'], 1, [], 0]);
  h.callWin = { restore() {}, focus() { h.focused++; } };
  void takeLink(MEET); await run(); // the browser's page fires it twice
  expect([h.opened.length, h.focused, h.shown, h.cards]).toEqual([1, 1, 0, []]);
});
test('...no window came of it, or Teams has no such command: by a load, once, in sight', async () => {
  for (const no of [{ got: 'none' }, { canJoin: false }, { canJoin: false, got: 'none' }]) {
    Object.assign(h, { mode: true, canJoin: true, got: 'came', connect: [], shown: 0 }, no); now += 60_000;
    void takeLink(MEET); await run(); await new Promise(r => setImmediate(r)); await run();
    expect([h.connect.length, h.shown], JSON.stringify(no)).toEqual([1, 1]);
  }
});
test('...a chat\'s link is a load there too; a meeting\'s while Teams starts shows its window, and waits', async () => {
  h.mode = true;
  void takeLink(CHAT); await run();
  expect([h.connect.length, h.shown, h.opened]).toEqual([1, 1, []]);
  h.status = 'starting';
  void takeLink(MEET); await run();
  expect([h.shown, h.opened]).toEqual([2, []]);
  h.status = 'ready';
  linkReady(); await run();
  expect([h.opened.length, h.connect.length]).toEqual([1, 1]);
});
test('a call that started before the load\'s turn: the meeting is not opened', async () => {
  void takeLink(MEET);
  h.callWin = { restore() {}, focus() {} };
  await run();
  expect(h.connect).toEqual([]);
  expect(h.cards).toEqual(['err.linkInCall']);
});
test('a ring or a call on the chats page: a meeting is not opened, a chat waits', async () => {
  h.calling = true;
  void takeLink(MEET); void takeLink(CHAT); await run();
  expect(h.connect).toEqual([]);
  expect(h.cards).toEqual(['err.linkInCall']);
  h.calling = false;
  linkReady(); await run();
  expect(h.connect).toEqual(['https://teams.cloud.microsoft/v2/#/l/chat/0/0?tenantId=t1']);
});
test('the same link twice in 30 s: one load', async () => {
  void takeLink(CHAT); void takeLink(CHAT); await run();
  expect(h.connect.length).toBe(1);
  expect(h.shown).toBe(2);
  now += 31_000;
  void takeLink(CHAT); await run();
  expect(h.connect.length).toBe(2);
});
test('a link that waited over 5 minutes for Teams is handed back, not opened', async () => {
  h.status = 'starting';
  void takeLink(CHAT); await run();
  h.status = 'ready'; now += 5 * 60_000 + 1;
  linkReady(); await run();
  expect(h.connect).toEqual([]);
  expect(h.cards).toEqual(['err.teamsLink']);
});
// a load with no network failed and left Teams' window empty, its link lost
test('no answer from Teams: nothing is loaded over the chats, the card gives the link back; pressed again at once, it opens', async () => {
  h.mode = true; h.answers = false;
  for (const link of [MEET, CHAT]) { void takeLink(link); await run(); }
  expect([h.opened, h.connect, h.cards]).toEqual([[], [], ['err.noNet', 'err.noNet']]);
  h.answers = true;
  void takeLink(CHAT); await run();
  expect(h.connect.length).toBe(1);
});
test('a waiting link that Teams then took: opened once', async () => {
  h.status = 'login';
  void takeLink(CHAT); await run();
  h.status = 'ready';
  linkReady(); linkReady(); await run();
  expect(h.connect.length).toBe(1);
});
