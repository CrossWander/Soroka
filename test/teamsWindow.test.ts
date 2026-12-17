// The Teams window (teamsWindow.ts): the hide's memory trim waits in the queue and must not land on a window shown again
// meanwhile; Soroka's work in a chat (inChat) refused while Teams waits for a sign-in, and the user's view back after it.
import { afterEach, expect, test, vi } from 'vitest';

const h = vi.hoisted(() => ({ queue: Promise.resolve() as Promise<unknown>, visible: false, backInGc: false, status: 'ready', stuck: false, trims: [] as string[],
  navAt: 0, current: undefined as string | undefined, view: undefined as undefined | (() => Promise<void>), opened: [] as string[], done: [] as string[],
  win: undefined as undefined | { handlers: Record<string, () => void> }, page: {} as Record<string, (...a: any[]) => void> }));
vi.mock('electron', () => {
  class BrowserWindow {
    handlers: Record<string, () => void> = {};
    webContents = { on() {} }; contentView = { addChildView() {} };
    constructor() { h.win = this; }
    on(ev: string, fn: () => void) { this.handlers[ev] = fn; }
    removeMenu() {} loadFile() {} hide() {}
    isVisible() { return h.visible; } isMinimized() { return false; } isFocused() { return false; } getContentBounds() { return { x: 0, y: 0 }; }
  }
  class WebContentsView { webContents = { on: (ev: string, fn: (...a: any[]) => void) => { h.page[ev] = fn; } }; setBackgroundColor() {} getBounds() { return { x: 0, y: 0 }; } }
  return { BrowserWindow, WebContentsView, nativeTheme: { on() {} }, session: { fromPartition: () => ({}) } };
});
vi.mock('../src/base', () => ({ built: () => '', log() {}, errorText: String, settings: {}, preload: '', APP_ICON: '', APP_ICON_URL: '',
  serial: (fn: () => unknown) => { const r = h.queue.then(fn); h.queue = r.catch(() => {}); return r; } }));
vi.mock('../src/teams', () => ({
  TEAMS_PAGE: /^https:\/\/teams\.cloud\.microsoft\//, channelInSight: '', onChannelShown() {}, attach() {}, ownPress: () => false, ownPressAt: 0,
  get ownNavAt() { return h.navAt; },
  pageHidden: async () => false,
  trimMemory: async () => { h.trims.push('gc'); if (h.backInGc) h.visible = true; },
  currentChatId: async () => h.current, leftOff: async () => (h.current ? { id: h.current } : undefined), keepLeft: (fn: () => unknown) => fn(),
  viewBack: async () => h.view,
  openChat: async (c: { id: string }) => { h.opened.push(`list ${c.id}`); throw new Error('not found'); }, // a chat past the drawn list
  openAt: async (c: { id: string }) => { h.opened.push(`at ${c.id}`); },
}));
vi.mock('../src/memory', () => ({ trimRam: () => { h.trims.push('ram'); }, memoryBack() {} }));
vi.mock('../src/pageLoad', () => ({ get status() { return h.status; }, teamsStuck: () => h.stuck, watch: async () => {}, chatsBack: async () => {} }));
vi.mock('../src/network', () => ({ online: () => true }));
vi.mock('../src/i18n', () => ({ t: (k: string) => k }));
vi.mock('../src/teamsUi', () => ({ pickHint: async () => {}, UI_CSS: '' }));
vi.mock('../src/panel', () => ({ layout() {}, panelBg: () => '', closeSettings() {} }));
vi.mock('../src/session', () => ({ teamsSession() {}, flushSession() {} }));
vi.mock('../src/titleBar', () => ({ overlay: () => ({}), caption() {}, onBar() {}, pushStrip() {}, pushPage() {}, hotkey() {} }));
vi.mock('../src/main', () => ({ quitting: false }));
for (const m of ['store', 'icon', 'toast', 'summary']) vi.doMock(`../src/${m}`, () => ({}));
const tw = await import('../src/teamsWindow');
const { serial } = await import('../src/base');
tw.createTeamsWindow();

afterEach(() => { h.visible = h.backInGc = h.stuck = false; h.status = 'ready'; h.trims.length = h.opened.length = h.done.length = 0; h.current = h.view = undefined; h.navAt = 0; });

// Closed with ✕ and opened again a second later, the queue busy (a tick, a send): the trim came on the window in sight and
// the page stalled, read back from the page file (2026-12-16)
test("the hide's trim skips a window shown again before its turn", async () => {
  let free!: () => void;
  const busy = serial(() => new Promise<void>(r => { free = r; }));
  h.win!.handlers.hide();
  h.visible = true;
  await Promise.resolve(); free(); await busy; await h.queue;
  expect(h.trims).toEqual([]);
});

test("the hide's trim leaves the RAM alone once the window is back during its garbage collection", async () => {
  h.backInGc = true;
  h.win!.handlers.hide();
  await h.queue;
  expect(h.trims).toEqual(['gc']);
});

// Teams on Microsoft's sign-in (the session ended): a reply sent from a card waited in the queue for hours and went out
// after the next morning's sign-in
test('work in a chat is refused at once while Teams waits for a sign-in', async () => {
  h.status = 'login';
  await expect(tw.inChat('c', async () => { h.done.push('sent'); })).rejects.toThrow('teams.login');
  expect(h.done).toEqual([]);
});
// Microsoft's outage: Teams' own page reloaded every few minutes for hours, never a sign-in. A reply queued behind the loads
// went out once Teams came back, hours on (review of Q67)
test('work in a chat is refused at once while Teams does not load', async () => {
  Object.assign(h, { status: 'starting', stuck: true });
  await expect(tw.inChat('c', async () => { h.done.push('sent'); })).rejects.toThrow('teams.stuck');
  expect(h.done).toEqual([]);
});

// A reply from a card while the user read a channel (or Activity) in the window in sight: their view back after it
test("a channel or Activity in sight comes back after Soroka's work in a chat", async () => {
  h.visible = true;
  h.view = async () => { h.opened.push('view'); };
  await tw.inChat('c', async () => { h.current = 'c'; h.navAt = Date.now(); }); // the reply opened its chat
  expect(h.opened).toEqual(['view']);
});

// The user picked a chat themselves while a reply went from a card: their pick stays, neither their view nor the chat before
// comes back over it (review of Q17)
test("the user's own pick during Soroka's work stays", async () => {
  h.visible = true;
  h.view = async () => { h.opened.push('view'); };
  const later = () => new Promise(r => setTimeout(r, 5)); // the user's input after the work began
  await tw.inChat('c', async () => { h.current = 'c'; await later(); h.page['before-mouse-event']({}, { type: 'mouseDown', x: 5, y: 5 }); h.current = 'theirs'; });
  h.current = 'old';
  await tw.inChat('c', async () => { h.current = 'c'; await later(); h.page['before-input-event']({}, { type: 'keyDown' }); h.current = 'theirs'; });
  expect(h.opened).toEqual([]);
});

// The user's chat found by search, past the ~25 the list draws: opened again as Teams' notifications open one
test("a chat past the drawn list comes back after Soroka's work in another", async () => {
  h.current = 'old';
  await tw.inChat('c', async () => { h.current = 'c'; h.navAt = Date.now(); });
  expect(h.opened).toEqual(['list old', 'at old']);
});

// 2026-12-17 («почему у меня чаты прыгают пока я начал писать в другом»): the user opened an unread chat, which made the look at
// the chat list run; the chat in sight was read before Teams drew the new one's header, so the old one came "back" over the
// user's typing. Soroka opened nothing in that work: nothing is put back.
test("work that opened nothing puts no chat back: the one in sight is the user's", async () => {
  h.current = 'old'; // the header not redrawn yet: the user clicked another chat a moment before
  await tw.inChat(undefined, async () => { h.current = 'theirs'; });
  expect(h.opened).toEqual([]);
});
