// The Teams page's loads (pageLoad.ts connect): a call that takes the page while it loads, Teams stuck on its own page, F5
// pressed twice while the queue is busy; and Teams' toasts in the call's page (watch).
import { afterEach, expect, test, vi } from 'vitest';

const h = vi.hoisted(() => ({ queue: Promise.resolve() as Promise<unknown>, ready: true, url: 'https://teams.cloud.microsoft/', loads: 0, ring: null as object | null, toasts: [] as unknown[],
  fromToast: [] as unknown[], dataIn: [] as unknown[], gone: [] as string[], up: false, onToast: undefined as undefined | ((x: unknown) => void), duringBack: undefined as undefined | (() => void) }));
vi.mock('electron', () => ({ app: { getVersion: () => '0' } }));
// serial: the app's queue, one task after another (base.ts)
vi.mock('../src/base', () => ({ log() {}, errorText: String, state: {}, saveState() {}, settings: {}, lowMemory: false, APP_ICON_URL: '',
  serial: (fn: () => unknown) => { const r = h.queue.then(fn); h.queue = r.catch(() => {}); return r; } }));
vi.mock('../src/teams', () => ({
  TEAMS_URL: 'https://teams.cloud.microsoft/',
  ready: (ms = 0) => (h.ready ? Promise.resolve(true) : new Promise(r => setTimeout(() => r(h.ready), ms))),
  emulateFocus: async () => {}, currentChatId: async () => undefined, onChatShown() {}, readDataIn: (p: unknown) => { h.dataIn.push(p); },
  selfCheck: async () => ({}), watchChats: async () => {}, watchToasts: async (fn: (x: unknown) => void) => { h.onToast = fn; }, bind: async () => {}, watchSignIn: async () => {},
}));
vi.mock('../src/teamsCalls', () => ({ watchRings: async () => {}, watchCall: async () => {}, inCall: async () => false, OTHERS: 'tbOthers' }));
vi.mock('../src/teamsUi', () => ({ watchUi: async () => {} }));
vi.mock('../src/teamsWindow', () => ({
  TEAMS_PAGE: /^https:\/\/teams\.cloud\.microsoft\//, teamsWin: { isVisible: () => false, hide() {} },
  teamsPage: { loadURL: async () => { h.loads++; }, getURL: () => h.url, isCurrentlyAudible: () => false },
  windowInUse: () => false, showTeams() {}, touchedAt: 0, wheelAt: 0, rememberLeft() {}, forgetLeft: () => false,
  backAfterLoad: async () => { h.duringBack?.(); },
}));
vi.mock('../src/store', () => ({ reset() {}, state: () => 'ok', check: async () => true, disagreements: () => 0 }));
vi.mock('../src/titleBar', () => ({ freshPage() {}, onBar() {}, pushStrip() {}, ACTIONS: {} }));
vi.mock('../src/toast', () => ({ toast: (o: unknown) => { h.toasts.push(o); } }));
vi.mock('../src/network', () => ({ online: () => true, onNetChange() {}, onCatchUp() {}, dataAge: () => 0 }));
vi.mock('../src/watcher', () => ({ tick: async () => {}, fromTeamsToast: async (x: unknown) => { h.fromToast.push(x); } }));
vi.mock('../src/calls', () => ({ get ring() { return h.ring; }, onRing() {}, onCall() {}, measureCrop() {}, othersClick() {} }));
vi.mock('../src/jira', () => ({ jiraLinks: async () => {} }));
vi.mock('../src/tray', () => ({ refreshTray() {} }));
vi.mock('../src/linkHandler', () => ({ linkReady() {} }));
vi.mock('../src/i18n', () => ({ t: (k: string) => k }));
vi.mock('../src/signin', () => ({ onSignIn() {} }));
vi.mock('../src/callMotion', () => ({ warmMotion() {} }));
vi.mock('../src/quickView', () => ({ keepLook: async () => {}, quickUp: () => h.up, closeQuick: (why: string) => { h.gone.push(why); h.up = false; } }));
for (const m of ['memory', 'aiuse', 'panel', 'agentuse']) vi.doMock(`../src/${m}`, () => ({ aiInfo: [] }));
const pl = await import('../src/pageLoad');
const { serial } = await import('../src/base');

afterEach(() => { vi.useRealTimers(); h.ready = true; h.url = 'https://teams.cloud.microsoft/'; h.up = false; h.gone.length = 0; h.loads = 0; h.toasts.length = h.fromToast.length = h.dataIn.length = 0; h.duringBack = undefined; });

// 2026-12-16: a reply in a followed channel during a call, toasted in the call's page, brought no card then or later
test("a channel's toast in the call's page brings its card during the call", async () => {
  pl.chatsAway(Promise.resolve(undefined));
  await pl.watch();
  h.onToast!({ kind: 'normal-notification', title: 'Загальний', outline: '', lines: [], id: '' });
  expect(h.fromToast).toHaveLength(1);
});

// A call answered while the load went back to the chat before it: the page went to the call window, and connect must not
// call the chats page ready (a second Teams loaded 30 s on, in the call)
test('a call that takes the page while it loads keeps it in the call', async () => {
  h.duringBack = () => pl.chatsAway(Promise.resolve(undefined));
  await pl.connect(false);
  expect(pl.status).toBe('call');
  expect(h.dataIn).toEqual([]); // the call page's data stays the one read
});

// Teams' own page that never draws (Microsoft's outage, the network up): no "session ended", loaded again every 5 minutes
test('Teams stuck on its own page is loaded again every 5 minutes, not taken for a sign-in', async () => {
  vi.useFakeTimers();
  h.ready = false;
  const done = pl.connect(false);
  await vi.advanceTimersByTimeAsync(600_000);
  expect(pl.status).toBe('starting');
  expect(h.toasts).toEqual([]);
  expect(h.loads).toBe(5); // the first, 3 at 90 s, then one after 5 minutes
  h.ready = true;
  await vi.advanceTimersByTimeAsync(2000);
  await done;
  expect(pl.status).toBe('ready');
});

// F5 pressed twice while the queue is busy: one reload
test('two F5 presses while the queue is busy load Teams once', async () => {
  vi.useFakeTimers();
  await vi.advanceTimersByTimeAsync(1000); // the last load a moment ago
  let free!: () => void;
  const busy = serial(() => new Promise<void>(r => { free = r; }));
  pl.refresh(); pl.refresh();
  await vi.advanceTimersByTimeAsync(0); // the queue's first task under way
  free(); await busy;
  await vi.advanceTimersByTimeAsync(0);
  await h.queue;
  expect(h.loads).toBe(1);
});

// The session ended while the chats page loaded for a call, under the quick view: the sign-in page must be in sight
test('a sign-in page during the load takes the quick view away', async () => {
  vi.useFakeTimers();
  Object.assign(h, { ready: false, url: 'https://login.microsoftonline.com/x', up: true });
  const done = pl.connect(false);
  await vi.advanceTimersByTimeAsync(2000);
  expect(pl.status).toBe('login');
  expect(h.gone).toEqual(['sign-in']);
  h.ready = true;
  await vi.advanceTimersByTimeAsync(2000);
  await done;
});

// Review of 9ccd090: waiting for a sign-in, the call's load stays pending; the view must not come back over the sign-in page
test('a sign-in page in the call\'s load is no longer covered by the quick view', async () => {
  vi.useFakeTimers();
  pl.chatsAway(Promise.resolve(undefined));
  Object.assign(h, { ready: false, url: 'https://login.microsoftonline.com/x' });
  const loading = pl.chatsBack();
  await vi.advanceTimersByTimeAsync(2000);
  expect(pl.status).toBe('login');
  expect(pl.chatsAwayInCall()).toBe(false);
  h.ready = true;
  await vi.advanceTimersByTimeAsync(2000);
  await loading;
});

// The meeting's link opened from the mail itself while «Зараз» is up (linkHandler.ts asks calling()): Soroka said «in a call»
test('the mail meeting\'s card is no call, a ring is', async () => {
  h.ring = { now: true };
  expect(await pl.calling()).toBe(false);
  h.ring = { live: true };
  expect(await pl.calling()).toBe(true);
  h.ring = null;
});
