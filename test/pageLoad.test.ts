// The Teams page's loads (pageLoad.ts connect): a call that takes the page while it loads, Teams stuck on its own page, F5
// pressed twice while the queue is busy; and Teams' toasts in the call's page (watch).
import { afterEach, expect, test, vi } from 'vitest';

const h = vi.hoisted(() => ({ queue: Promise.resolve() as Promise<unknown>, ready: true, url: 'https://teams.cloud.microsoft/', loads: 0, ring: null as object | null, toasts: [] as unknown[], other: [] as (boolean | undefined)[], behind: 0, own: 0, chats: 0,
  fromToast: [] as unknown[], calls: null as number[] | null, slow: false, links: 0, dataIn: [] as unknown[], gone: [] as string[], up: false, onToast: undefined as undefined | ((x: unknown) => void), duringBack: undefined as undefined | (() => void) }));
vi.mock('electron', () => ({ app: { getVersion: () => '0' } }));
// serial: the app's queue, one task after another (base.ts)
vi.mock('../src/base', () => ({ log() {}, errorText: String, state: {}, saveState() {}, settings: {}, lowMemory: false, APP_ICON_URL: '',
  serial: (fn: () => unknown) => { const r = h.queue.then(fn); h.queue = r.catch(() => {}); return r; } }));
vi.mock('../src/teams', () => ({
  TEAMS_URL: 'https://teams.cloud.microsoft/', within: (p: Promise<unknown>, ms: number) => Promise.race([p, new Promise((_r, no) => setTimeout(() => no(new Error('late')), ms))]),
  ready: (ms = 0) => (h.ready ? Promise.resolve(true) : new Promise(r => setTimeout(() => r(h.ready), ms))),
  emulateFocus: async () => {}, currentChatId: async () => undefined, onChatShown() {}, readDataIn: (p: unknown) => { h.dataIn.push(p); },
  selfCheck: async () => ({}), watchChats: async () => {}, watchToasts: async (fn: (x: unknown) => void) => { h.onToast = fn; }, bind: async () => {}, watchSignIn: async () => {},
}));
vi.mock('../src/teamsCalls', () => ({ watchRings: async () => {}, watchCall: async () => {}, inCall: async () => false, callStates: () => (h.slow ? new Promise(() => {}) : Promise.resolve(h.calls)), OTHERS: 'tbOthers' }));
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
vi.mock('../src/linkHandler', () => ({ linkReady() { h.links++; } }));
vi.mock('../src/i18n', () => ({ t: (k: string) => k }));
vi.mock('../src/signin', () => ({ onSignIn() {} }));
vi.mock('../src/callMotion', () => ({ warmMotion() {} }));
vi.mock('../src/ownShare', () => ({ rowAct() {} }));
vi.mock('../src/callMode', () => ({ settled: async () => (h.other.length ? h.other.shift() : false) }));
vi.mock('../src/callWindow', () => ({ ownCalls: () => h.own, ownWindows: (late?: boolean) => (late ? h.own : h.own || h.behind), chatsAgain: async () => { h.chats++; } }));
vi.mock('../src/quickView', () => ({ keepLook: async () => {}, quickUp: () => h.up, closeQuick: (why: string) => { h.gone.push(why); h.up = false; } }));
for (const m of ['memory', 'aiuse', 'panel', 'agentuse']) vi.doMock(`../src/${m}`, () => ({ aiInfo: [] }));
const pl = await import('../src/pageLoad');
const { serial } = await import('../src/base');

afterEach(() => { vi.useRealTimers(); h.ready = true; h.url = 'https://teams.cloud.microsoft/'; h.up = false; h.gone.length = 0; h.loads = 0; h.toasts.length = h.fromToast.length = h.dataIn.length = 0; h.duringBack = undefined; h.calls = null; h.slow = false; });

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

// The call lives in the chats' page when Teams gives it a window of its own (callWindow.ts): a load of that page ends it
test('the Teams page with a call in it is not loaded, whoever asks; it loads once hidden after the call', async () => {
  h.calls = [3];
  pl.refresh(); // F5, the tray
  await vi.waitFor(() => expect(h.toasts).toEqual([expect.objectContaining({ title: 'toast.noReload' })]));
  await pl.connect(false); // a load that waited in the queue as the call came
  expect(h.loads).toBe(0);
  h.calls = [];
  expect(await pl.reloadIfNeeded()).toBe(true);
  expect(h.loads).toBe(1);
});

test('a load that would drop the call waits for its end, the newest of each kind', async () => {
  const done: string[] = [];
  await pl.whenFree('the sign-in', () => done.push('at once'));
  h.calls = [2];
  await pl.whenFree('the sign-in', () => done.push('first'));
  await pl.whenFree('the sign-in', () => done.push('second'));
  await pl.whenFree('the language', () => done.push('language'));
  expect(done).toEqual(['at once']);
  h.calls = [];
  const links = h.links;
  pl.callOver(); pl.callOver();
  expect(done).toEqual(['at once', 'second', 'language']);
  expect(h.links).toBe(links + 2); // a Teams link that waited too
});

// The call ended while whenFree asked: no one tells it is over again
test('a load left waiting runs at the next look at the chats', async () => {
  const done: string[] = [];
  h.calls = [3];
  await pl.whenFree('the language', () => done.push('language'));
  expect(await pl.reloadIfNeeded()).toBe(false);
  expect(done).toEqual([]);
  h.calls = [];
  await pl.reloadIfNeeded();
  expect(done).toEqual(['language']);
});

// F5 is what the user has for a page that hangs
test('a page that does not answer holds no F5', async () => {
  vi.useFakeTimers();
  await vi.advanceTimersByTimeAsync(1000);
  h.slow = true;
  pl.refresh();
  await vi.advanceTimersByTimeAsync(3100); // asked
  await vi.advanceTimersByTimeAsync(3100); // and again at its turn
  await vi.advanceTimersByTimeAsync(0);
  await h.queue;
  expect(h.loads).toBe(1);
});

// The switch «Вікно дзвінка від Teams» moved while the page loaded (callMode.ts settled): Teams takes it at its start only
test('a page started with another call mode than the one wanted now loads again, once; the chats\' own windows come back after the last load', async () => {
  h.other.push(true); h.chats = 0;
  await pl.connect(false);
  await vi.waitFor(() => expect(h.loads).toBe(2));
  await h.queue; await new Promise(r => setTimeout(r, 20));
  expect([h.loads, h.chats]).toEqual([2, 1]);
});

test('a look overtaken by a newer load opens no chat\'s window: that load\'s own look does', async () => {
  h.other.push(undefined); h.chats = 0;
  await pl.connect(false); await h.queue; await new Promise(r => setTimeout(r, 20));
  expect(h.chats).toBe(0);
});
// A chat's window left in sight on the second screen (callWindow.ts ownWindows): after a sleep no chat may be getting its messages
test('a chat\'s own window in sight, the user elsewhere: a load that is due takes it', async () => {
  h.own = 1; await pl.connect(false); h.own = 0; h.behind = 1; // a call held that load: it is due
  h.loads = 0;
  expect([await pl.reloadIfNeeded(), h.loads]).toEqual([true, 1]);
  expect([await pl.reloadIfNeeded(), h.loads]).toEqual([false, 1]);
  h.behind = 0;
});

// Teams' own window for a call (callWindow.ts), its join screen up: Teams has no call yet, and a load would take the window
test('a window Teams opened for a call holds a load too, before Teams has the call', async () => {
  h.own = 1; h.calls = [];
  expect(await pl.callHere()).toBe(true);
  await pl.connect(false);
  expect(h.loads).toBe(0);
  h.own = 0;
  expect(await pl.callHere()).toBe(false);
});
