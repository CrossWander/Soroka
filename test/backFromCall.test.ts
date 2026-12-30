// The call's page back as the chats page (pageLoad.ts backFromCall): Teams' local data read in it again. A read that failed
// in the call window turned the store off; kept off, every card would come from the screen until the next load, hours on.
import { expect, test, vi } from 'vitest';

const h = vi.hoisted(() => ({ fail: true, queue: Promise.resolve() as Promise<unknown>, up: false, gone: [] as string[] }));
vi.mock('electron', () => ({ app: {} }));
// serial: the app's queue, one task after another (base.ts)
vi.mock('../src/base', () => ({ log() {}, errorText: String, state: {}, saveState() {}, settings: {}, lowMemory: () => false, APP_ICON_URL: '',
  serial: (fn: () => unknown) => { const r = h.queue.then(fn); h.queue = r.catch(() => {}); return r; } }));
vi.mock('../src/teams', () => ({
  storeRun: async () => { if (h.fail) throw new Error('the Teams page did not answer in 30 s (a script)'); return { suffix: '', me: '', chats: [], places: {} }; },
  watchChats: async () => {}, watchToasts: async () => {}, bind: async () => {}, watchSignIn: async () => {},
  get TEAMS_URL(): string { throw new Error('connect ran: Teams loaded again'); }, // a load (pageLoad.ts connect) starts by it
}));
vi.mock('../src/teamsCalls', () => ({ watchRings: async () => {}, watchCall: async () => {}, OTHERS: 'tbOthers' }));
vi.mock('../src/teamsUi', () => ({ watchUi: async () => {} }));
vi.mock('../src/teamsWindow', () => ({ backAfterLoad: async () => {}, rememberLeft() {}, forgetLeft() {} }));
vi.mock('../src/titleBar', () => ({ freshPage() {}, onBar() {}, pushStrip() {}, ACTIONS: {} }));
vi.mock('../src/jira', () => ({ jiraLinks: async () => {} }));
vi.mock('../src/tray', () => ({ refreshTray() {} }));
vi.mock('../src/linkHandler', () => ({ linkReady() {} }));
vi.mock('../src/i18n', () => ({ t: (k: string) => k }));
vi.mock('../src/calls', () => ({ ring: null, onRing() {}, onCall() {}, measureCrop() {}, othersClick() {} }));
vi.mock('../src/watcher', () => ({ tick: async () => {}, fromTeamsToast: async () => {} }));
vi.mock('../src/signin', () => ({ onSignIn() {} }));
vi.mock('../src/ownShare', () => ({ rowAct() {} }));
vi.mock('../src/callMode', () => ({ settled: async () => false }));
vi.mock('../src/callWindow', () => ({ ownCalls: () => 0, ownWindows: () => 0, chatsAgain: async () => {} }));
vi.mock('../src/quickView', () => ({ keepLook: async () => {}, quickUp: () => h.up, closeQuick: (why: string) => { h.gone.push(why); h.up = false; } }));
for (const m of ['toast', 'memory', 'aiuse', 'network', 'panel', 'agentuse', 'callMotion']) vi.doMock(`../src/${m}`, () => ({}));
const store = await import('../src/store');
const { backFromCall } = await import('../src/pageLoad');

test('a store turned off in the call window is tried again once the page is back', async () => {
  vi.useFakeTimers(); // the self-check 10 s on is not this test's
  await store.chats();
  expect(store.state()).toBe('off');
  h.fail = false;
  await backFromCall();
  expect(store.state()).toBe('unknown');
  expect(await store.chats()).toEqual([]);
  expect(store.state()).toBe('ok');
  vi.useRealTimers();
});

// The main window opened during the call asked for the chats page; the call ended before that load's turn came, and its page
// came back as the chats page: the load waiting in the queue must not load Teams again in it
test('a chats page asked for during the call does not reload the call\'s page once it is back', async () => {
  vi.useFakeTimers();
  h.fail = false;
  const { serial } = await import('../src/base');
  const { chatsAway, chatsBack } = await import('../src/pageLoad');
  let free!: () => void;
  const busy = serial(() => new Promise<void>(r => { free = r; })); // the queue held (a summary reading, say)
  chatsAway(Promise.resolve(undefined));
  const chats = chatsBack(); // queued
  const back = backFromCall(); // the call over: its page back
  await vi.advanceTimersByTimeAsync(0); // the queue's first task under way
  free(); await busy;
  await expect(chats).resolves.toBeUndefined();
  await back;
  vi.useRealTimers();
});

// The call ended before the chats page's load had its turn: its page came back as the chats page, no load will close the
// quick view over it (teamsWindow comeBack waits for 'ready'), the way back does
test('the quick view goes once the call\'s page is back as the chats page', async () => {
  vi.useFakeTimers();
  h.fail = false; h.up = true;
  const { backFromCall: back } = await import('../src/pageLoad');
  await back();
  expect(h.gone).toEqual(['the call over']);
  vi.useRealTimers();
});
