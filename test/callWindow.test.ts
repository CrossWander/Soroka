// The call window around its call (src/calls.ts), Electron and Teams' page made up: a look armed in one call and the next
// call, a meeting joined from the card during a call, a started meeting's card, the share picker, others' video and the
// compact view at a screen edge; the window Teams asks for itself (src/callWindow.ts). Fake timers: the call's looks run on them.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const h = vi.hoisted(() => {
  const AREA = { x: 0, y: 0, width: 1920, height: 1040 };
  class Win {
    ev: Record<string, ((...a: any[]) => void)[]> = {};
    destroyed = false; visible = false; minimized = false;
    bounds = { x: 0, y: 0, width: 1000, height: 760 };
    contentView = { addChildView() {}, removeChildView() {} };
    webContents = { on() {}, send() {} };
    constructor(o: { x?: number; y?: number; width?: number; height?: number } = {}) {
      this.bounds = { ...this.bounds, ...Object.fromEntries(Object.entries(o).filter(([k]) => ['x', 'y', 'width', 'height'].includes(k))) };
      h.wins.push(this);
    }
    on(n: string, f: (...a: any[]) => void) { (this.ev[n] ??= []).push(f); return this; }
    once(n: string, f: (...a: any[]) => void) { return this.on(n, f); }
    off(n: string, f: (...a: any[]) => void) { this.ev[n] = (this.ev[n] ?? []).filter(x => x !== f); return this; }
    emit(n: string, ...a: unknown[]) { for (const f of [...(this.ev[n] ?? [])]) f(...a); }
    close() { // as Electron's: 'close' may be held, else the window goes
      if (this.destroyed) return;
      let held = false;
      this.emit('close', { preventDefault: () => { held = true; } });
      if (!held) { this.destroyed = true; this.visible = false; this.emit('closed'); }
    }
    destroy() { if (this.destroyed) return; this.destroyed = true; this.visible = false; this.emit('closed'); }
    isDestroyed() { return this.destroyed; }
    show() { this.visible = true; } behind = false; showInactive() { this.visible = this.behind = true; } hide() { this.visible = false; }
    isVisible() { return this.visible; } isMinimized() { return this.minimized; } isMaximized() { return false; } focused = false; isFocused() { return this.focused; }
    minimize() { this.minimized = true; this.emit('minimize'); } restore() { this.minimized = false; this.emit('restore'); } focus() { this.focused = true; }
    getBounds() { return { ...this.bounds }; } getNormalBounds() { if (this.destroyed) throw new Error('Object has been destroyed'); return this.getBounds(); } getContentBounds() { return this.getBounds(); }
    title = ''; setTitle(s: string) { this.title = s; }
    setBounds(b: Partial<typeof this.bounds>) { this.bounds = { ...this.bounds, ...b }; } setContentBounds(b: Partial<typeof this.bounds>) { this.setBounds(b); }
    getContentSize() { return [this.bounds.width, this.bounds.height]; }
    removeMenu() {} loadFile() {} setContentProtection() {} setOverlayIcon() {} setAlwaysOnTop() {} item = false; top = false; isAlwaysOnTop() { return this.top; } maximize() {}
  }
  // the crop's own code run on Teams' header and left rail as `parts` has them; none: a page with neither
  const inTeams = (parts: { nav?: { right: number; width: number }; bar?: { bottom: number; height: number } }, code: string) => {
    const g = globalThis as any, was = g.document, el = (r: object | undefined) => (r ? { getBoundingClientRect: () => r } : null);
    g.document = { querySelector: (s: string) => el(s.includes('title-bar') ? parts.bar : parts.nav) };
    try { return (0, eval)(code); } finally { g.document = was; }
  };
  // a Teams page: its call screen as `callUi` says, no sound
  const page = () => ({ zoomed: 1, zoomMode: '', setZoomMode(m: string) { this.zoomMode = m; }, setZoomFactor(f: number) { this.zoomed = f; }, getZoomFactor() { return this.zoomed; }, ev: {} as Record<string, ((...a: any[]) => void)[]>, ran: [] as string[], closed: false,
    on(n: string, f: () => void) { (this.ev[n] ??= []).push(f); }, off(n: string, f: () => void) { this.ev[n] = (this.ev[n] ?? []).filter(x => x !== f); },
    emit(n: string, ...a: unknown[]) { for (const f of this.ev[n] ?? []) f(...a); }, close() { this.closed = true; }, once(n: string, f: () => void) { this.on(n, f); }, isDestroyed: () => false, getURL: () => 'https://teams.cloud.microsoft/v2/', mainFrame: { origin: 'https://teams.cloud.microsoft' }, isCurrentlyAudible: () => false, getTitle: () => 'Чат | Echo | Microsoft Teams',
    executeJavaScript(code: string) { this.ran.push(code); if (h.parts && code.includes('app-layout-area--nav')) return Promise.resolve(inTeams(h.parts, code)); return code.startsWith('!!document.querySelector') ? (h.hang ? new Promise(() => {}) : Promise.resolve(h.callUi)) : Promise.resolve(null); } });
  const makeView = () => ({ webContents: page(), at: {}, setBounds(b: object) { this.at = b; }, getBounds: () => ({ x: 0, y: 0, width: 1000, height: 760 }) });
  const h = { AREA, Win, makeView, page, answers: true, asks: undefined as (() => void) | undefined, joined: [] as string[], mode: false, lists: 0, noBox: false, inPage: true, still: true, tray: null as object | null, slow: 0, shows: 0, came: 0, misses: 0, plates: 0, apart: [] as string[], canOpen: true, backs: [] as string[], rung: [] as unknown[], motions: [] as unknown[][], calls: [] as number[] | null, settled: true, overs: 0, reloads: 0, quits: 0, onQuit: undefined as undefined | ((e: { preventDefault(): void }) => void), view: makeView(), main: null as unknown as Win, wins: [] as Win[], logs: [] as string[], toasts: [] as string[], cards: [] as any[], taken: [] as string[], opened: [] as string[], dings: 0, pressed: null as null | (() => void), status: 'ready',
    handlers: {} as Record<string, (...a: any[]) => unknown>, meetings: [] as unknown[], events: [] as unknown[], callUi: false, parts: null as null | Parameters<typeof inTeams>[0], hang: false, back: false, afterCall: false, incoming: 'off', netBad: false, share: true, hidden: [] as boolean[], plaque: null as { left: number; top: number } | null, waits: [] as boolean[], more: [] as unknown[],
    state: { calls: [] as unknown[], miniMode: '', zoom: 1 } as Record<string, any>, settings: { callMotion: 'off', meetingCard: false, poorNetVideo: false, micKey: '', cameraKey: '' } };
  h.main = new Win();
  return Object.assign(h, { missed: [] as any[] });
});
vi.mock('electron', () => {
  const display = { id: 1, bounds: h.AREA, workArea: h.AREA };
  return { app: { on: (e: string, f: typeof h.onQuit) => { if (e === 'before-quit') h.onQuit = f; }, quit() { h.quits++; } },
    WebContentsView: class { webContents; constructor(o: { webContents: unknown }) { this.webContents = o.webContents; } setBounds() {} setBackgroundColor() {} },
    BaseWindow: h.Win, BrowserWindow: h.Win, desktopCapturer: { getSources: async () => (h.lists++, []) }, globalShortcut: { register: () => true, unregister() {} },
    nativeImage: { createFromBitmap: () => ({}) }, powerMonitor: { getSystemIdleState: () => 'active' }, shell: { openExternal: async (u: string) => { h.opened.push(u); } },
    screen: { getDisplayMatching: () => display, getPrimaryDisplay: () => display, getAllDisplays: () => [display, ...h.more], getDisplayNearestPoint: () => display,
      getCursorScreenPoint: () => ({ x: 0, y: 0 }) },
    systemPreferences: { getAnimationSettings: () => ({ prefersReducedMotion: h.still }) } };
});
vi.mock('../src/teams', () => ({ TEAMS_PAGE: /^https:\/\/teams\.cloud\.microsoft\//, currentChatId: async (p: { chat?: string }) => p.chat, typedIn: async (p: { typed?: string }, back = '') => (h.noBox ? '' : back ? (p.typed ||= back) : p.typed ?? ''), openApart: async (id: string) => (h.apart.push(id), h.canOpen), leftOff: async () => undefined, leftBefore: () => undefined, readDataIn() {},
  keepLeft: (f: () => unknown) => f(), sleep: (ms: number) => new Promise(r => setTimeout(r, ms)), backTo: async (l: { id: string }) => { h.backs.push(l.id); return true; } }));
vi.mock('../src/teamsUi', () => ({ stopUi: async () => {} }));
vi.mock('../src/teamsCalls', () => ({
  CALL_UI: 'call-ui', inCall: async () => h.inPage, callStates: async () => h.calls, callUi: async (p: { ui: object | null }) => p.ui, afterCall: async () => h.afterCall, endLook: (ui: boolean, audible: boolean) => (ui ? 'on' : audible ? 'again' : 'over'),
  callBack: async () => (h.plates++, true), othersPlaque: async (_p: unknown, o: typeof h.plaque) => { h.plaque = o; }, hangUp: async (_p: unknown, wait: boolean) => { h.waits.push(wait); if (h.slow) await new Promise(r => setTimeout(r, h.slow)); return h.back; },
  callPlace: async () => ({ away: false, at: '/', hist: 1, pip: false, hangup: '', tids: '', press: '', ui: h.callUi ? 'hangup-button' : '', settings: false }),
  pageArea: async () => '', leftByHangup: () => false, leftToSettings: () => false,
  watchPeers: async () => {}, netLine: (prev: unknown, _cur: unknown, ms: number) => (prev ? `${Math.round(ms / 1000)} s` : null),
  callIn: async () => (await new Promise(r => setTimeout(r, 1)), { pcs: 1, share: h.share, streams: [] }), // after hideShare's answer, as getStats
  
  hideShare: async (_p: unknown, hide: boolean) => (h.hidden.push(hide), h.share ? 'one on the stage' : 'none on the stage'),
  setIncomingVideo: async () => h.incoming, dropTransferBanner: async () => false, netDropped: () => false, callNetBad: async () => h.netBad, handsOff: () => true,
  callView: async () => ({ mic: true, video: false, hand: false, count: 2, speaker: '', people: [], probe: '' }), callPress: async () => true,
  ringClick: async (_i: number, page: unknown) => { h.rung.push(page); h.pressed?.(); }, joinById: async (id: string) => { h.joined.push(id); return false; }, joinMeeting: async () => false, earlyWindow: () => h.mode,
  joins: (label: string) => /^(прийняти|приєднатися|accept|join)/i.test(label) }));
vi.mock('../src/base', () => ({ built: (n: string) => n, handle: (c: string, f: (...a: any[]) => unknown) => { h.handlers[c] = f; }, logged: (_w: string, f: unknown) => f,
  log: (...a: unknown[]) => h.logs.push(a.join(' ')), errorText: String, serial: (f: () => unknown) => f(), state: h.state, saveState() {}, settings: h.settings,
  APP_ICON: {}, preload: '' }));
vi.mock('../src/i18n', () => ({ t: (k: string) => k }));
vi.mock('../src/toast', () => ({ cardWindow: () => new h.Win(), setMini() {}, raiseMini() {}, setRingCard() {}, toast: (o: { title: string }) => { h.toasts.push(o.title); h.cards.push(o); }, ding() { h.dings++; } }));
vi.mock('../src/network', () => ({ settledNow: () => h.settled, onNetChange() {}, online: () => true, answers: async () => { h.asks?.(); return h.answers; } }));
vi.mock('../src/store', () => ({ meetings: () => h.meetings, callsIn: async () => h.events, calls: async () => (h.missed.length ? { calls: [], chats: [] } : null) }));
vi.mock('../src/storeMap', () => ({ missedCalls: () => h.missed.splice(0) }));
vi.mock('../src/filters', () => ({ quiet: () => false, screenBusy: () => false }));
vi.mock('../src/teamsWindow', () => ({ showTeams() { h.shows++; }, openInTeams() {}, get teamsView() { return h.view; }, teamsWin: h.main, get teamsPage() { return h.view.webContents; },
  newTeamsPage() { h.view = h.makeView(); }, adoptTeamsPage(v: typeof h.view) { h.view = v; }, pressAt: null }));
vi.mock('../src/pageLoad', () => ({ get status() { return h.status; }, chatsAway() {}, chatsBack: async () => {}, backFromCall: async () => {},
  callOver() { h.overs++; }, loadAgain() { h.reloads++; } }));
vi.mock('../src/callMode', () => ({ windowsLetIn: () => h.mode, modeHolds: () => h.mode, came: () => { h.came++; }, missed: () => { h.misses++; } }));
vi.mock('../src/panel', () => ({ closeSettings() {}, panelBg: () => '' }));
vi.mock('../src/linkHandler', () => ({ linkReady() {}, takeLink: (arg: string) => { h.taken.push(arg); } }));
vi.mock('../src/callMotion', () => ({ noTransitions() {}, playMotion: async (...a: any[]) => { h.motions.push(a.slice(0, 4)); a[4].hide(); a[4].show(); if (h.slow) await new Promise(r => setTimeout(r, h.slow)); }, fadeOut: async () => {}, toRect: (b: unknown) => b }));
vi.mock('../src/memory', () => ({ memoryBack() {} }));
vi.mock('../src/tray', () => ({ trayBounds: () => h.tray, refreshTray() {} }));
vi.mock('../src/main', () => ({ quitting: false }));
vi.mock('../src/onTop', () => ({ onTopItem(w: { item: boolean }) { w.item = true; }, setOnTop(w: { top: boolean }, on: boolean) { w.top = on; } }));
const strips = vi.hoisted(() => ({ n: 0 })); // the title bar told of the call's pill (titleBar.ts callOn)
vi.mock('../src/titleBar', () => ({ pushStrip() { strips.n++; } }));

vi.useFakeTimers();
const calls = await import('../src/calls');
const own = await import('../src/callWindow');

const MEETING = { kind: 'meeting' as const, title: 'Daily', message: '', buttons: [{ label: 'Приєднатися', reject: false }], outline: '' };
const callWindow = () => calls.callWin as unknown as InstanceType<typeof h.Win>;
async function openCall() { // Teams' call screen in the chats window's page: the call goes to a window of its own
  calls.onCall('hangup-button');
  await vi.advanceTimersByTimeAsync(10);
  return callWindow();
}
beforeEach(() => {
  Object.assign(h, { logs: [], toasts: [], cards: [], status: 'ready', callUi: false, parts: null, hang: false, back: false, afterCall: false, incoming: 'off', netBad: false, share: true, hidden: [], waits: [],
    mode: false, inPage: true, still: true, tray: null, slow: 0, shows: 0, came: 0, misses: 0, plates: 0, lists: 0, apart: [], canOpen: true, backs: [], rung: [], motions: [], calls: [], settled: true, overs: 0, reloads: 0, quits: 0 });
  h.settings.poorNetVideo = false;
});
afterEach(async () => {
  calls.onRing(null);
  h.handlers['ring:dismiss']({}, calls.ring?.title);
  callWindow()?.close();
  await vi.advanceTimersByTimeAsync(2_000);
});

// 2026-12-18, live: the pill said «Дзвінок триває» 10 s after the user hung up, while the call's end was looked at again
test('the call\'s pill goes with its call screen, and comes back with it, its time from the join', async () => {
  await openCall();
  const joined = calls.callOn();
  strips.n = 0;
  calls.onCall('');
  expect([calls.callOn(), strips.n]).toEqual([0, 1]);
  await vi.advanceTimersByTimeAsync(1_000);
  calls.onCall('hangup-button');
  expect([calls.callOn(), strips.n]).toEqual([joined, 2]);
  calls.onCall(''); // hung up, its window closed before the look: the next call's pill shows from its start
  callWindow().close();
  await vi.advanceTimersByTimeAsync(100);
  await openCall();
  expect(calls.callOn()).toBeGreaterThan(joined);
});

// A call over a minute old, its call screen gone: looked at again 3 s on. The user's Leave closed its window at once, and the
// next call, taken right away, had no call screen yet when that look came: it closed the new call's window (2026-12-16)
test('a look armed in one call never ends the next one', async () => {
  const a = await openCall();
  await vi.advanceTimersByTimeAsync(61_000);
  calls.onCall('');
  a.close();
  await vi.advanceTimersByTimeAsync(100);
  expect(calls.callWin).toBe(null);
  const b = await openCall();
  h.logs = [];
  await vi.advanceTimersByTimeAsync(5_000);
  expect(b.isDestroyed()).toBe(false);
  expect(h.logs.filter(l => l.startsWith('call: over'))).toEqual([]);
});

// The same: that look's page not answering (5 s), the next call already up in the same page — Teams' page comes back to the
// main window after a call and goes to the next one (review of Q06)
test('a look that timed out in one call never ends the next one in the same page', async () => {
  const a = await openCall();
  await vi.advanceTimersByTimeAsync(61_000);
  h.hang = true;
  calls.onCall('');
  await vi.advanceTimersByTimeAsync(3_100); // the look started, its page silent
  Object.assign(h, { hang: false, back: true }); // the call gone from its page: the page comes back as the chats page
  a.close();
  await vi.advanceTimersByTimeAsync(100);
  const b = await openCall();
  h.callUi = true;
  await vi.advanceTimersByTimeAsync(6_000);
  expect(b.isDestroyed()).toBe(false);
});

// A meeting rings during a call and the user joins it on the card: Teams goes to the meeting's chat in the call's page, its
// join screen ~10 s on. That is not the call's end: the window closed, the join with it (2026-12-14)
test('a meeting joined from the card during a call: Teams on its chat is not the call\'s end', async () => {
  const a = await openCall();
  h.callUi = true;
  await vi.advanceTimersByTimeAsync(61_000);
  calls.onRing(MEETING);
  await h.handlers['ring:click']({}, 0, calls.ring?.title);
  calls.onRing(null);
  Object.assign(h, { callUi: false, afterCall: true });
  calls.onCall('');
  await vi.advanceTimersByTimeAsync(10_000);
  h.callUi = true; // the meeting's join screen
  await vi.advanceTimersByTimeAsync(30_000);
  expect(a.isDestroyed()).toBe(false);
  expect(h.logs.filter(l => l.startsWith('call: over'))).toEqual([]);
});

// A second call rings during a call and the user answers it by message: no join, so the call's end that follows is its end
// at once, not held 30 s as a join's (review of Q16: the window stood as a second chats window)
test('a ring answered by message during a call does not hold the call\'s end', async () => {
  const a = await openCall();
  h.callUi = true;
  await vi.advanceTimersByTimeAsync(61_000);
  calls.onRing({ kind: 'call', title: 'Олена Приклад', message: '', outline: '',
    buttons: [{ label: 'Прийняти', reject: false }, { label: 'Відхилити', reject: true }, { label: 'Повідомлення', reject: false }] });
  await h.handlers['ring:click']({}, 2, calls.ring?.title);
  calls.onRing(null);
  Object.assign(h, { callUi: false, afterCall: true }); // the other side hung up: Teams on the chat
  calls.onCall('');
  await vi.advanceTimersByTimeAsync(5_000);
  expect(a.isDestroyed()).toBe(true);
});

// A started meeting's card is kept 5 minutes after Teams' toast; its Join then opens the meeting's chat in the chats page,
// which a call leaves unloaded: during a call it would load the second Teams, or join unseen in the hidden window
test('during a call a started meeting\'s card goes with Teams\' toast', async () => {
  await openCall();
  calls.onRing(MEETING);
  calls.onRing(null);
  expect(calls.ring).toBe(null);
});
test('a call window takes away the card of a meeting kept after its toast', async () => {
  calls.onRing(MEETING);
  calls.onRing(null);
  expect(calls.ring?.live).toBe(false);
  await openCall();
  expect(calls.ring).toBe(null);
});

// The share picker is above all windows: the call over, nothing is left to share to
test('the share picker goes with the call window', async () => {
  const a = await openCall();
  const done = vi.fn();
  void calls.pickShare({ videoRequested: true, securityOrigin: 'https://teams.cloud.microsoft' } as never, done);
  await vi.advanceTimersByTimeAsync(10);
  const picker = h.wins.at(-1)!;
  a.close();
  await vi.advanceTimersByTimeAsync(100);
  expect(picker.isDestroyed()).toBe(true);
  expect(done).toHaveBeenCalledWith(null);
});

// A call with no "Other videos" in Teams' View menu (its test call): the user's press said nothing (2026-12-16)
test('others\' video pressed where Teams has no such switch: a card says so', async () => {
  await openCall();
  h.incoming = 'missing';
  expect(await calls.othersVideo(true, 'the tray')).toBe('missing');
  expect(h.toasts).toEqual(['others.missing']);
});
// Review minors of 2026-12-04: pressed while a Teams menu is open in the call window, nothing happened and nothing said why
test('others\' video pressed while a Teams menu is open: a card says to close it', async () => {
  await openCall();
  h.incoming = 'busy';
  expect(await calls.othersVideo(true, 'the tray')).toBe('busy');
  expect(h.toasts).toEqual(['others.busy']);
});
// ...and the weak connection's card is the call's: Teams' page comes back for the next call, the card must not act there
test('the weak connection\'s card from one call does nothing in the next', async () => {
  Object.assign(h, { netBad: true, back: true, status: 'call' }); // no chats page loaded during the call: its page comes back
  h.settings.poorNetVideo = true;
  const a = await openCall();
  await vi.advanceTimersByTimeAsync(5_100);
  const card = h.cards.find(c => c.title === 'toast.poorNet');
  expect(card).toBeDefined();
  h.settings.poorNetVideo = false;
  a.close();
  await vi.advanceTimersByTimeAsync(2_000);
  await openCall();
  h.logs = [];
  card.actions[0].run();
  await vi.advanceTimersByTimeAsync(10);
  expect(h.logs.filter(l => l.includes('others\' video'))).toEqual([]);
});
test('the weak connection\'s own try at it tells nothing', async () => {
  Object.assign(h, { netBad: true, incoming: 'missing' });
  h.settings.poorNetVideo = true;
  await openCall();
  await vi.advanceTimersByTimeAsync(5_100);
  expect(h.logs.some(l => l.includes('(weak connection): missing'))).toBe(true);
  expect(h.toasts).toEqual([]);
});

// The user's Leave, a chats page loaded during the call: the call's page closed 1 s after Teams' Leave, before Teams had
// left (its call screen goes ~1.2–1.5 s after the click): the others kept the user in the meeting, Teams' status stayed
// «Presenting» (2026-12-18). The page closes once its call is gone, and never comes back as a second chats page.
test('leaving with a chats page loaded: Teams\' Leave is waited for, then the page closes', async () => {
  const callView = h.view;
  const a = await openCall();
  h.back = true;
  a.close();
  await vi.advanceTimersByTimeAsync(3_000);
  expect(h.waits).toEqual([true]);
  expect(callView.webContents.closed).toBe(true);
  expect(h.view).not.toBe(callView);
});

// What the call brings in, every 20 s from the second look on (the first has nothing to count from), with the shared screen
// and others' video as they are: to learn whether hiding a shared screen lowers it (2026-12-18)
test('the call\'s incoming traffic in the log, with the shared screen as it is', async () => {
  await openCall();
  await vi.advanceTimersByTimeAsync(40_100);
  expect(h.logs.filter(l => l.startsWith('call net:'))).toEqual(['call net: 20 s; shared screen shown, others\' video on']);
});
// and at each press of the plaque's button, so the time hidden is counted apart from the time shown, however short: hidden for
// 13 s, it fell into one 20 s look with 7 s shown (2026-12-28). Presses within a second: one look
test('a shared screen hidden for 10 s has a traffic line of its own', async () => {
  await openCall();
  await vi.advanceTimersByTimeAsync(25_000);
  calls.othersClick('share');
  await vi.advanceTimersByTimeAsync(10_000);
  calls.othersClick('share');
  await vi.advanceTimersByTimeAsync(100);
  calls.othersClick('share');
  await vi.advanceTimersByTimeAsync(5_000);
  expect(h.logs.filter(l => l.startsWith('call net:')).map(l => l.split(',')[0])).toEqual(['call net: 5 s; shared screen shown',
    'call net: 10 s; shared screen hidden', 'call net: 5 s; shared screen hidden']);
});
// The plaque's second button hides a shared screen and brings it back; the page goes back to the chats with none hidden
test('a shared screen hidden from the plaque and back, and shown once the call window goes', async () => {
  const a = await openCall();
  for (let i = 0; i < 3; i++) { calls.othersClick('share'); await vi.advanceTimersByTimeAsync(10); }
  expect(h.logs.filter(l => l.startsWith('call: shared screen'))).toEqual(['call: shared screen hidden (the call window): one on the stage',
    'call: shared screen shown (the call window): one on the stage', 'call: shared screen hidden (the call window): one on the stage']);
  a.close();
  await vi.advanceTimersByTimeAsync(10);
  expect(h.hidden).toEqual([true, false, true, false]);
});

// Teams' own full screen has no rail and no header to crop: cropped all the same, the call's time at the top left was off the
// screen (2026-12-28)
test('Teams\' full screen: nothing cropped off the call, the crop back after it', async () => {
  const view = h.view, page = view.webContents;
  const a = await openCall();
  const cropped = { x: -68, y: -48, width: a.bounds.width + 68, height: a.bounds.height + 48 };
  expect(view.at).toEqual(cropped);
  page.emit('enter-html-full-screen');
  expect([view.at, h.plaque]).toEqual([{ x: 0, y: 0, width: a.bounds.width, height: a.bounds.height }, expect.objectContaining({ left: 0, top: 0 })]);
  a.setBounds({ width: 1920, height: 1080 });
  a.emit('resize');
  expect(view.at).toEqual({ x: 0, y: 0, width: 1920, height: 1080 });
  a.setBounds({ width: cropped.width - 68, height: cropped.height - 48 });
  page.emit('leave-html-full-screen');
  expect([view.at, h.plaque]).toEqual([cropped, expect.objectContaining({ left: 68, top: 48 })]);
  a.close();
  await vi.advanceTimersByTimeAsync(10);
  expect(page.ran).not.toContain('document.exitFullscreen()');
});
// Teams leaves it by its own button only: the page would come back to the main window still in it, with no header
test('a call left in full screen: its page leaves it, and the window listens to it no more', async () => {
  const page = h.view.webContents;
  const a = await openCall();
  page.emit('enter-html-full-screen');
  a.close();
  await vi.advanceTimersByTimeAsync(10);
  expect(page.ran).toContain('document.exitFullscreen()');
  expect([page.ev['enter-html-full-screen'], page.ev['leave-html-full-screen']]).toEqual([[], []]);
});

// Teams' left rail folded (Ctrl+\, the button in its header): 0 px wide, its header there. The 68 px of the rail were cropped off
// the call itself (2026-12-28: «слева обрезаны данные»); folded or unfolded in the middle of a call, the crop follows
test('Teams\' left rail folded and unfolded during a call: only what is there is cropped', async () => {
  const bar = { bottom: 48, height: 48 }, view = h.view;
  h.parts = { nav: { right: 0, width: 0 }, bar };
  const a = await openCall();
  h.callUi = true;
  const at = (left: number) => ({ x: 0 - left, y: -48, width: a.bounds.width + left, height: a.bounds.height + 48 });
  expect([view.at, h.plaque]).toEqual([at(0), expect.objectContaining({ left: 0, top: 48 })]);
  h.parts = { nav: { right: 68, width: 68 }, bar };
  await vi.advanceTimersByTimeAsync(2100);
  expect([view.at, h.plaque]).toEqual([at(68), expect.objectContaining({ left: 68, top: 48 })]);
  h.parts = { nav: { right: 0, width: 0 }, bar };
  await vi.advanceTimersByTimeAsync(2100);
  expect(view.at).toEqual(at(0));
  // Teams at 150%: its page tells CSS px
  view.webContents.setZoomFactor(1.5);
  await vi.advanceTimersByTimeAsync(2100);
  expect(view.at).toEqual({ x: 0, y: -72, width: a.bounds.width, height: a.bounds.height + 72 });
  view.webContents.setZoomFactor(1);
  await vi.advanceTimersByTimeAsync(2100);
  // Teams' full screen: no header, nothing measured; back as it was
  view.webContents.emit('enter-html-full-screen');
  h.parts = {};
  await vi.advanceTimersByTimeAsync(4100);
  expect(view.at).toEqual({ x: 0, y: 0, width: a.bounds.width, height: a.bounds.height });
  view.webContents.emit('leave-html-full-screen');
  expect(view.at).toEqual(at(0));
  expect(h.logs.filter(l => l.includes('crop'))).toHaveLength(5); // said when it changes, not at each look
  h.parts = { nav: { right: 68, width: 68 }, bar }; // for the tests after it
  await vi.advanceTimersByTimeAsync(2100);
});
test('neither the rail nor the header in Teams\' page: the last crop kept, said once', async () => {
  h.parts = {};
  const view = h.view, a = await openCall();
  h.callUi = true;
  await vi.advanceTimersByTimeAsync(10_000);
  h.parts = { bar: { bottom: 48, height: 48 } }; // the header alone: Teams has its rail under another name, not folded
  await vi.advanceTimersByTimeAsync(10_000);
  expect(view.at).toEqual({ x: -68, y: -48, width: a.bounds.width + 68, height: a.bounds.height + 48 });
  expect(h.logs.filter(l => l.includes('crop'))).toHaveLength(1);
});
// The page back in the main window is not the call window's to place any more: a measure still on its way does nothing
test('a crop measured as the call ends does not move the page back in the main window', async () => {
  const view = h.view, bar = { bottom: 48, height: 48 };
  h.parts = { nav: { right: 68, width: 68 }, bar };
  const a = await openCall();
  h.callUi = true;
  await vi.advanceTimersByTimeAsync(2100);
  Object.assign(h, { back: true, status: 'call' });
  let answer!: (c: object) => void;
  const run = view.webContents.executeJavaScript;
  view.webContents.executeJavaScript = function (code: string) { return code.includes('app-layout-area--nav') ? new Promise(r => { answer = r; }) : run.call(this, code); };
  await vi.advanceTimersByTimeAsync(2100); // asked, not answered yet
  a.close();
  const close = a.close;
  a.close = () => {}; // Windows takes the window away a moment later
  await vi.advanceTimersByTimeAsync(100);
  expect(h.view).toBe(view); // back
  const at = view.at = { main: true };
  answer({ left: 0, top: 48 });
  await vi.advanceTimersByTimeAsync(10);
  expect(view.at).toBe(at);
  a.close = close;
  a.close();
});

// The compact view folded to its bar at the top of the screen grows up when unfolded, its bottom kept: it went past the top
test('the compact view unfolded at the top of the screen stays on it', async () => {
  const a = await openCall();
  a.minimize();
  const mini = h.wins.at(-1)!;
  await h.handlers['mini:size']({ sender: mini.webContents }, 360, 60);
  mini.setBounds({ x: 800, y: 0 });
  await h.handlers['mini:size']({ sender: mini.webContents }, 360, 160);
  expect(mini.getBounds().y + 8).toBeGreaterThanOrEqual(0); // its card (compact.ts PAD.top 8) on the screen
});

// The meeting's join screen opened 3 minutes early, the meeting joined at its start and left early: the user was in it, no
// card. The call began at the join, not at the join screen (2026-12-16 review: taken for another call, the card came).
test('a meeting entered from its join screen opened early and left early: no card', async () => {
  const at = (h0: number, m: number, s = 0) => new Date(2027, 0, 5, h0, m, s).getTime(); // a Tuesday after every other test's time
  vi.setSystemTime(at(9, 27));
  h.settings.meetingCard = true;
  h.state.calls = [{ start: at(9, 30) - 86_400_000, end: at(9, 45) - 86_400_000, title: 'Daily' }];
  h.meetings = [{ id: 'm1', title: 'Daily', meeting: { startTime: new Date(2026, 11, 1, 9, 30).toISOString(), endTime: new Date(2026, 11, 1, 9, 45).toISOString(),
    eventType: 'RecurringMaster', patternType: 'Weekly', days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'] } }];
  h.events = [{ at: at(9, 30, 10), ended: false }];
  calls.onCall('prejoin-header-content');
  await vi.advanceTimersByTimeAsync(3 * 60_000 + 20_000);
  calls.onCall('hangup-button');
  await vi.advanceTimersByTimeAsync(5 * 60_000);
  callWindow().close();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(calls.ring).toBe(null);
  Object.assign(h, { meetings: [], events: [] });
  h.settings.meetingCard = false;
});

// Put across two monitors on purpose (no tuck there: the other screen is beside it): unfolded it stays across them, not pulled
// onto one (review of Q52)
test('the compact view across two screens stays there when unfolded', async () => {
  h.more = [{ id: 2, bounds: { x: 1920, y: 0, width: 1920, height: 1040 }, workArea: { x: 1920, y: 0, width: 1920, height: 1040 } }];
  const a = await openCall();
  a.minimize();
  const mini = h.wins.at(-1)!;
  await h.handlers['mini:size']({ sender: mini.webContents }, 360, 60);
  mini.setBounds({ x: 1800, y: 500 });
  await h.handlers['mini:size']({ sender: mini.webContents }, 360, 160);
  expect(mini.getBounds().x).toBe(1800);
  h.more = [];
});

// ---------- the mail's meeting at its start (mail.ts remind): «Зараз» in the ring card's window ----------
const LINK = 'https://teams.microsoft.com/l/meetup-join/19%3ameeting_AbC%40thread.v2/0?context=%7b%7d', CHAT = '19:meeting_AbC@thread.v2';
const mailed = (over: object = {}) => ({ title: 'Звіт', line: '10:00–10:30 · Кімната 5', link: LINK, chat: CHAT, start: Date.now(), ...over });
const CALL = { kind: 'call' as const, title: 'Олена', message: '', buttons: [{ label: 'Прийняти', reject: false }, { label: 'Відхилити', reject: true }], outline: '' };

test('a mail meeting\'s start: its card with Join, the sound; gone 10 minutes after the start, once', async () => {
  const m = mailed({ start: Date.now() - 60_000 }); // Soroka started a minute into it
  h.dings = 0;
  expect(calls.mailMeetingCard(m)).toBe(true);
  expect(calls.ring).toMatchObject({ kind: 'meeting', title: 'Звіт', message: '10:00–10:30 · Кімната 5', live: false, now: true, link: LINK, buttons: [{ label: 'mail.join', reject: false }] });
  expect([calls.ring!.chatId, h.dings]).toEqual([undefined, 1]);
  await vi.advanceTimersByTimeAsync(9 * 60_000 - 1_000);
  expect(calls.ring).not.toBe(null);
  await vi.advanceTimersByTimeAsync(1_000);
  expect(calls.ring).toBe(null);
  expect([calls.mailMeetingCard(m), calls.ring, h.dings]).toEqual([true, null, 1]); // shown already: nothing more
  expect(calls.mailMeetingCard(mailed({ link: undefined, chat: '' }))).toBe(true);
  expect(calls.ring!.buttons).toEqual([]);
});
test('a mail meeting whose Teams chat had Soroka\'s own card: none more, and the other way round', async () => {
  const at = (m: number, s = 0) => new Date(2027, 0, 6, 9, m, s).getTime();
  vi.setSystemTime(at(30, 20));
  h.settings.meetingCard = true;
  h.state.calls = [{ start: at(30) - 86_400_000, end: at(45) - 86_400_000, title: 'Звіт' }];
  h.meetings = [{ id: CHAT, title: 'Звіт', meeting: { startTime: new Date(2026, 11, 1, 9, 30).toISOString(), endTime: new Date(2026, 11, 1, 9, 45).toISOString(),
    eventType: 'RecurringMaster', patternType: 'Weekly', days: ['Tuesday', 'Wednesday', 'Thursday', 'Friday'] } }];
  h.events = [{ at: at(30, 10), ended: false }];
  await vi.advanceTimersByTimeAsync(20_000);
  expect(calls.ring?.chatId).toBe(CHAT);
  h.handlers['ring:dismiss']({}, calls.ring?.title);
  expect([calls.mailMeetingCard(mailed({ start: at(30) })), calls.ring]).toEqual([true, null]);
  vi.setSystemTime(at(30) + 86_400_000);
  h.events = [{ at: at(30, 10) + 86_400_000, ended: false }];
  expect(calls.mailMeetingCard(mailed())).toBe(true);
  h.handlers['ring:dismiss']({}, calls.ring?.title);
  await vi.advanceTimersByTimeAsync(40_000);
  expect(calls.ring).toBe(null);
  Object.assign(h, { meetings: [], events: [] });
  h.settings.meetingCard = false;
});
// 2026-12-30: joined on Soroka's card at 09:30:05, the mail's card of the same meeting came with its sound 6 s later, the call's window not there yet
test('a mail meeting just joined on its other card: no card of the mail\'s', async () => {
  h.dings = 0;
  calls.mailMeetingCard(mailed({ chat: '', start: Date.now() - 60_000 }));
  await h.handlers['ring:click']({}, 0, 'Звіт');
  expect([calls.mailMeetingCard(mailed({ chat: '19:other', start: Date.now() + 1 })), calls.ring, h.dings]).toEqual([true, null, 1]);
  await vi.advanceTimersByTimeAsync(31_000);
  expect([calls.mailMeetingCard(mailed({ chat: '19:other' })), calls.ring?.title]).toEqual([true, 'Звіт']);
});
test('a ring up at a mail meeting\'s start: its card waits its turn', async () => {
  const m = mailed();
  calls.onRing(CALL);
  expect([calls.mailMeetingCard(m), calls.ring?.kind]).toEqual([false, 'call']);
  calls.onRing(null);
  expect([calls.mailMeetingCard(m), calls.ring?.title]).toEqual([true, 'Звіт']);
  expect(calls.mailMeetingCard(mailed({ title: 'Інша', chat: '' }))).toBe(false); // two at once: the second after the first
});
test('a call ringing over the mail meeting\'s card: the card comes back after it, within its 10 minutes', async () => {
  calls.mailMeetingCard(mailed());
  calls.onRing(CALL);
  expect(calls.ring?.kind).toBe('call');
  await vi.advanceTimersByTimeAsync(60_000);
  calls.onRing(null);
  expect(calls.ring).toMatchObject({ title: 'Звіт', now: true });
  calls.onRing(CALL);
  await vi.advanceTimersByTimeAsync(9 * 60_000);
  calls.onRing(null);
  expect(calls.ring).toBe(null);
});
// Taken on the card, Teams' toast goes before the card's own end of it: that end closed the mail's card just back
test('a call answered over the mail meeting\'s card leaves that card', async () => {
  calls.mailMeetingCard(mailed());
  calls.onRing(CALL);
  h.pressed = () => calls.onRing(null);
  await h.handlers['ring:click']({}, 0, calls.ring?.title);
  h.pressed = null;
  expect(calls.ring).toMatchObject({ title: 'Звіт', now: true });
});
// Electron closes a window a few ms after close() (3 ms, measured 2026-12-24): a card sent to it meanwhile went with it
test('a card that comes as the ring\'s window closes has a window of its own', async () => {
  calls.onRing(CALL);
  const win = h.wins.at(-1)!, close = win.close.bind(win);
  win.close = () => { setTimeout(close, 3); };
  calls.onRing(null);
  calls.mailMeetingCard(mailed());
  await vi.advanceTimersByTimeAsync(10);
  expect([calls.ring?.title, h.wins.at(-1)!.destroyed]).toEqual(['Звіт', false]);
});
// The call ends as the user reaches for its button: the mail's card, just back under the pointer, took the press
test('a press meant for the card before this one does nothing to it', async () => {
  h.taken.length = 0;
  calls.mailMeetingCard(mailed());
  calls.onRing(CALL);
  calls.onRing(null);
  await h.handlers['ring:click']({}, 0, 'Олена');
  h.handlers['ring:dismiss']({}, 'Олена');
  expect([h.taken, calls.ring?.title]).toEqual([[], 'Звіт']);
  await h.handlers['ring:click']({}, 0, 'Звіт');
  expect([h.taken.length, calls.ring]).toEqual([1, null]);
});
test('the mail meeting joined by Teams\' own toast over its card: the card does not come back', async () => {
  await vi.advanceTimersByTimeAsync(30_000);
  calls.mailMeetingCard(mailed({ title: 'Echo' }));
  calls.onRing({ ...MEETING, title: 'Echo' });
  await openCall();
  calls.onRing(null);
  expect(calls.ring).toBe(null);
});
test('Join on the mail meeting\'s card: a Teams link opens in Soroka, another in the browser', async () => {
  await vi.advanceTimersByTimeAsync(30_000); // the Join of the test before: that meeting has no card of the mail's for 30 s
  h.taken.length = h.opened.length = 0;
  calls.mailMeetingCard(mailed());
  await h.handlers['ring:click']({}, 0, calls.ring?.title);
  expect([h.taken, h.opened, calls.ring]).toEqual([['msteams://teams.microsoft.com/l/meetup-join/19%3ameeting_AbC%40thread.v2/0?context=%7b%7d'], [], null]);
  await vi.advanceTimersByTimeAsync(1_000);
  calls.mailMeetingCard(mailed({ title: 'Zoom', link: 'https://example.zoom.us/j/123?pwd=x', chat: '' }));
  await h.handlers['ring:click']({}, 0, calls.ring?.title);
  expect([h.taken.length, h.opened, calls.ring]).toEqual([1, ['https://example.zoom.us/j/123?pwd=x'], null]);
});
// The page's title in these tests names the call «Echo»
test('the mail meeting\'s card over a call window: stays for another call, goes when the call is that meeting', async () => {
  await vi.advanceTimersByTimeAsync(30_000); // the Join of the test before names a call no more
  calls.mailMeetingCard(mailed());
  await openCall();
  expect(calls.ring?.title).toBe('Звіт');
  expect([calls.inMeeting('Echo'), calls.inMeeting('Звіт')]).toEqual([true, false]);
  (calls.callPage as any).getTitle = () => 'Microsoft Teams'; // names no call: not one without a subject either
  expect(calls.inMeeting('')).toBe(false);
  h.handlers['ring:dismiss']({}, calls.ring?.title);
  callWindow().close();
  await vi.advanceTimersByTimeAsync(2_000);
  expect(calls.inMeeting('Echo')).toBe(false);
  calls.mailMeetingCard(mailed({ title: 'Echo' }));
  await openCall();
  expect(calls.ring).toBe(null);
});

// 2026-12-23 review: a colleague in the recurring meeting's chat minutes early, Soroka's own card then, gone before the start:
// the start itself was told of by nothing
test('Soroka\'s own card of the meeting shown before its start: the mail\'s comes at the start, unless that one is still up', async () => {
  const at = (m: number, s = 0) => new Date(2027, 0, 12, 9, m, s).getTime();
  vi.setSystemTime(at(17));
  h.settings.meetingCard = true;
  h.state.calls = [{ start: at(30) - 86_400_000, end: at(45) - 86_400_000, title: 'Звіт' }];
  h.meetings = [{ id: CHAT, title: 'Звіт', meeting: { startTime: new Date(2026, 11, 1, 9, 30).toISOString(), endTime: new Date(2026, 11, 1, 9, 45).toISOString(),
    eventType: 'RecurringMaster', patternType: 'Weekly', days: ['Monday', 'Tuesday', 'Wednesday'] } }];
  h.events = [{ at: at(16, 50), ended: false }];
  await vi.advanceTimersByTimeAsync(20_000);
  expect(calls.ring?.chatId).toBe(CHAT);
  h.handlers['ring:dismiss']({}, calls.ring?.title);
  vi.setSystemTime(at(30));
  expect([calls.mailMeetingCard(mailed({ start: at(30) })), calls.ring?.now]).toEqual([true, true]);
  h.handlers['ring:dismiss']({}, calls.ring?.title);
  await vi.advanceTimersByTimeAsync(40_000);
  expect(calls.ring).toBe(null); // and Soroka's own not after the mail's
  vi.setSystemTime(at(27) + 86_400_000);
  h.events = [{ at: at(26, 50) + 86_400_000, ended: false }];
  await vi.advanceTimersByTimeAsync(20_000);
  expect(calls.ring?.chatId).toBe(CHAT);
  vi.setSystemTime(at(30) + 86_400_000);
  expect([calls.mailMeetingCard(mailed()), calls.ring?.now]).toEqual([true, undefined]);
  Object.assign(h, { meetings: [], events: [] });
  h.settings.meetingCard = false;
});
// The meeting before overruns: Join answered «a call is on» and the card was gone, nothing left to press after the call
test('Join on the mail meeting\'s card during another call: the card says why and stays for after it', async () => {
  await vi.advanceTimersByTimeAsync(30_000);
  h.taken.length = 0;
  await openCall();
  calls.mailMeetingCard(mailed());
  await expect(h.handlers['ring:click']({}, 0, calls.ring?.title)).rejects.toThrow('err.linkInCall');
  expect([h.taken, calls.ring?.title]).toEqual([[], 'Звіт']);
  callWindow().close();
  await vi.advanceTimersByTimeAsync(2_000);
  await h.handlers['ring:click']({}, 0, calls.ring?.title);
  expect([h.taken.length, calls.ring]).toEqual([1, null]);
});
// 2026-12-31: the Wi-Fi hung a few minutes round a meeting's start: Join closed the card and the meeting was lost
test('Join with no answer from Teams: either card says so and stays, joined by the next press; a meeting elsewhere is not held', async () => {
  await vi.advanceTimersByTimeAsync(30_000);
  h.taken.length = 0; h.answers = false;
  const join = () => h.handlers['ring:click']({}, 0, calls.ring?.title);
  calls.mailMeetingCard(mailed());
  await expect(join()).rejects.toThrow('err.noNet');
  expect([h.taken, calls.ring?.title]).toEqual([[], 'Звіт']);
  h.answers = true; h.asks = () => h.handlers['ring:dismiss']({}, calls.ring?.title); // closed by the user meanwhile
  await join(); h.asks = undefined;
  expect([h.taken, calls.ring]).toEqual([[], null]);
  calls.mailMeetingCard(mailed({ start: Date.now() + 1 })); await join();
  expect([h.taken.length, calls.ring]).toEqual([1, null]);
  await vi.advanceTimersByTimeAsync(31_000);
  h.answers = false; h.opened.length = 0;
  calls.mailMeetingCard(mailed({ title: 'Інша', chat: '', link: 'https://meet.example.test/abc' })); await join();
  expect([h.opened, h.taken.length]).toEqual([['https://meet.example.test/abc'], 1]);
  calls.onRing({ kind: 'meeting', title: 'Команда', message: '', chat: '19:g@thread.v2', buttons: [{ label: 'Приєднатися', reject: false }], outline: '' });
  calls.onRing(null); // Teams' own toast gone, the card stays
  h.joined.length = 0;
  await expect(join()).rejects.toThrow('err.noNet');
  expect([h.joined, calls.ring?.title]).toEqual([[], 'Команда']);
  h.answers = true; await join(); expect(h.joined).toEqual(['19:g@thread.v2']);
});
test('a missed call: its card, with its chat to open; one with no chat opens Teams', async () => {
  h.state.missedSeen = [];
  h.missed = [{ ids: ['c1', 'c2'], name: 'Іван Петренко', chatId: '19:x@unq.gbl.spaces', times: ['14:19', '14:25'], kind: 'TwoParty' }, { ids: ['c3'], name: '', chatId: '', times: ['15:00'], kind: 'TwoParty' }];
  await vi.advanceTimersByTimeAsync(120_000);
  expect(h.toasts).toEqual(['toast.missed: Іван Петренко', 'toast.missed']);
  expect(h.cards.slice(-2).map(c => [c.message, c.actions.length])).toEqual([['14:19, 14:25', 1], ['15:00', 0]]);
});

// ---------- the window Teams asks for itself (src/callWindow.ts) ----------
const SHOWN = { hangup: false, join: false, content: true, what: 'all-phased-rendering-complete' };
const JOIN = { hangup: false, join: true }, IN = { hangup: true, join: false }, NONE = { hangup: false, join: false };
const seen = (ui: typeof JOIN, now: number[] | null, settled = true, hung = 0, joined = 0, pressedAt = 0) => ({ ...ui, calls: now, settled, hung, joined, pressedAt });
const run = (steps: [at: number, ui: typeof JOIN, now: number[] | null, settled?: boolean, hung?: number, joined?: number, pressedAt?: number][]) =>
  steps.reduce((l, [at, ui, ...rest]) => own.life(l, seen(ui, ...rest), at), own.NEW);

test('a call\'s life: the join screen and the lobby are no call yet, and close nothing', () => {
  expect(run([[1000, JOIN, []], [3_600_000, JOIN, []]])).toMatchObject({ joinedAt: 0, close: false });
  expect(run([[1000, IN, [2]], [2000, IN, [10]]])).toMatchObject({ joinedAt: 0, close: false });
  expect(run([[1000, JOIN, []], [2000, NONE, [2]], [60_000, NONE, [2]]])).toMatchObject({ overAt: 0, close: false }); // between the two
});
test('a call\'s life: joined by Teams\' word and its hang-up button, by the button alone when Teams does not say', () => {
  for (const s of [3, 4, 5]) expect(run([[1000, IN, [2]], [2000, IN, [s]], [3000, IN, [s]]]).joinedAt).toBe(2000);
  expect(run([[1000, IN, null]]).joinedAt).toBe(1000);
});
test('a call\'s life: over closes 10 s later, unless the button comes back or the network is away', () => {
  expect(run([[1000, IN, [3]], [5000, NONE, []], [14_900, NONE, []]])).toMatchObject({ joinedAt: 1000, overAt: 5000, close: false });
  expect(run([[1000, IN, [3]], [5000, NONE, []], [15_000, NONE, []]]).close).toBe(true);
  expect(run([[1000, IN, null], [5000, NONE, null], [15_000, NONE, null]]).close).toBe(true); // Teams never says
  expect(run([[1000, IN, [3]], [5000, NONE, []], [9000, IN, [3]], [15_000, NONE, []]])).toMatchObject({ joinedAt: 1000, overAt: 15_000, close: false });
  expect(run([[1000, IN, [3]], [5000, NONE, []], [60_000, NONE, [], false]]).close).toBe(false);
  expect(run([[1000, IN, [3]], [5000, JOIN, []], [60_000, JOIN, []]])).toMatchObject({ overAt: 0, close: false }); // «Join again»
  expect(run([[1000, IN, [10]], [5000, NONE, []], [15_000, NONE, []]])).toMatchObject({ joinedAt: 0, close: true }); // not let in from the lobby
});

// 2026-12-31: Teams left its window standing after the user's Leave (its question about the call's quality, it may be), and it stood 11 s
test('a call\'s life: left by the user\'s press, it closes at the next look; with the call still on, or no press, as before', () => {
  const left = (now: number[] | null, at: number, pressedAt = 4700, settled = true) => run([[1000, IN, [3]], [5000, NONE, now, settled, 0, 0, pressedAt], [at, NONE, now, settled, 0, 0, pressedAt]]).close;
  expect([left([], 5700), left([], 5500), left([1], 5700)]).toEqual([true, false, true]);
  expect([left([1001], 60_000), left([3], 60_000), left([], 60_000, 4700, false)]).toEqual([false, false, false]); // transferred, still on, no network
  expect([left(null, 5700), left([], 5700, 1500), left([], 5700, 5600), left([], 15_000, 1500)]).toEqual([false, false, false, true]); // Teams not saying; pressed long before, and after it
});

// 2026-12-29 review: Teams draws its call screen anew as the call is transferred or connects again, and Soroka's close hung it up
test('a call\'s life: with no button and the call still on by Teams\' word, its window stands; the other window\'s call is not this one\'s', () => {
  expect(run([[1000, IN, [3]], [5000, NONE, [1001]], [60_000, NONE, [1001]]]).close).toBe(false);
  expect(run([[1000, IN, [3]], [5000, NONE, [4]], [60_000, NONE, [4]]]).close).toBe(false);
  expect(run([[1000, IN, [3]], [5000, NONE, [1]], [15_000, NONE, [1]]]).close).toBe(true); // another one ringing
  expect(run([[1000, IN, [4, 3], true, 1], [5000, NONE, [3], true, 1], [15_000, NONE, [3], true, 1]]).close).toBe(true);
  expect(run([[1000, IN, [4, 3], true, 1], [5000, NONE, [3, 1001], true, 1], [15_000, NONE, [3, 1001], true, 1]]).close).toBe(false);
});
test('a call\'s life: in the second meeting\'s lobby, the first one on hold is not its join', () => {
  expect(run([[1000, IN, [4, 10], true, 1, 1], [9000, IN, [4, 10], true, 1, 1]]).joinedAt).toBe(0);
  expect(run([[1000, IN, [4, 10], true, 1, 1], [9000, IN, [4, 3], true, 1, 1]]).joinedAt).toBe(9000);
});

type Child = ReturnType<typeof h.page> & { ui: typeof JOIN | null; gone: boolean; title: string; chat?: string; typed?: string; css: number; keys: number };
async function ask(ui: typeof JOIN | null, wait = 100, origin = 'https://teams.cloud.microsoft', chat?: string) { // Teams asks for a window, as session.ts lets it in
  h.mode = true;
  const page: any = { ...h.page(), ui, chat, css: 0, keys: 0, async insertCSS() { this.css++; return ''; }, focus() { this.keys++; }, getOSProcessId: () => 77, gone: false, title: 'Планування | Microsoft Teams', mainFrame: { origin }, once(n: string, f: () => void) { this.on(n, f); }, setBackgroundThrottling() {},
    getTitle() { if (this.gone) throw new Error('Object has been destroyed'); return this.title; }, isDestroyed() { return this.gone; }, close() { if (this.gone) return; this.gone = true; this.emit('destroyed'); } };
  const made = own.takeWindow() as { createWindow(o: object): unknown };
  expect(made.createWindow({ webContents: page, webPreferences: {}, width: 1331, height: 832 })).toBe(page);
  const win = h.wins.at(-1)!;
  await vi.advanceTimersByTimeAsync(wait);
  return { page: page as Child, win };
}
const after = (ms: number) => vi.advanceTimersByTimeAsync(ms);

test('Teams\' own window with a join screen: the call\'s window, no call yet; closed by the user, nothing is hung up or kept', async () => {
  h.state.calls.length = 0;
  const { page, win } = await ask(JOIN);
  expect([callWindow() === win, win.visible, own.ownCalls(), own.ownWindow(page as never)]).toEqual([true, true, 1, true]);
  await after(180_000);
  expect([win.destroyed, calls.callOn()]).toEqual([false, 0]);
  win.close(); await after(5000);
  expect([win.destroyed, page.gone, calls.callWin, own.ownCalls()]).toEqual([true, true, null, 0]);
  expect([h.waits, h.state.calls, h.overs]).toEqual([[], [], 1]);
});
test('the call joined in it: the pill from the join, gone with the call; its entry of the day', async () => {
  h.state.calls.length = 0;
  const { page, win } = await ask(JOIN);
  await after(20_000);
  page.ui = IN; h.calls = [3]; await after(2100);
  const joined = calls.callOn();
  expect(joined).toBeGreaterThan(Date.now() - 2200);
  calls.onCall('hangup-button'); calls.onCall(''); await after(12_000); // Teams' plate over a chat in the main page, come and gone
  expect([calls.callOn(), win.destroyed, h.wins.filter(w => !w.destroyed && w !== h.main).length]).toEqual([joined, false, 1]);
  await after(70_000);
  h.calls = []; page.ui = NONE; await after(2100);
  expect([calls.callOn(), win.destroyed]).toEqual([0, false]); // Teams' to close
  page.close(); await after(1000);
  expect(h.state.calls).toMatchObject([{ start: joined, title: 'Планування' }]);
  expect([win.destroyed, h.overs]).toEqual([true, 1]);
  expect(h.logs.some(l => l === 'call window: over, by Teams')).toBe(true);
});
test('Teams leaves its window standing after the call: closed 10 s later', async () => {
  const { page, win } = await ask(IN);
  h.calls = [3]; await after(4000);
  h.calls = []; page.ui = NONE; await after(9000);
  expect(win.destroyed).toBe(false);
  await after(6000);
  expect([win.destroyed, h.waits]).toEqual([true, []]);
});
test('left by the user: Teams\' own Leave first, then the window; the pill at once', async () => {
  const { page, win } = await ask(IN);
  h.calls = [3]; await after(4000);
  win.close();
  expect([win.visible, win.destroyed, calls.callOn()]).toEqual([false, false, 0]);
  h.calls = []; await after(900);
  expect([h.waits, page.gone, win.destroyed, h.overs]).toEqual([[true], true, true, 0]); // what waits may load Teams: its word of the leave goes out 0.1 s later
  await after(1000);
  expect(h.overs).toBe(1);
});
test('a second call\'s window closed: the first one\'s again, with its pill', async () => {
  const one = await ask(IN); h.calls = [3]; await after(4000);
  const joined = calls.callOn();
  const two = await ask(IN); h.calls = [4, 3]; await after(4000);
  expect([callWindow() === two.win, calls.callOn() > joined, own.ownCalls()]).toEqual([true, true, 2]);
  h.calls = [3]; two.page.close(); await after(2100);
  expect([callWindow() === one.win, calls.callOn(), h.overs]).toEqual([true, joined, 0]); // not over: nothing that waits runs
  h.calls = []; one.page.close(); await after(1000);
  expect(h.overs).toBe(1);
});
test('its page crashed, and Teams with it: the window goes, Teams loads again', async () => {
  const { page, win } = await ask(IN); h.calls = [3]; await after(4000);
  h.calls = null; page.emit('render-process-gone'); await after(1000);
  expect([win.destroyed, h.overs, h.reloads, own.ownCalls()]).toEqual([true, 1, 1, 0]);
});
test('Teams loaded again under it: its window goes, nothing in it answers any more', async () => {
  const { win } = await ask(IN); h.calls = [3]; await after(4000);
  h.calls = []; h.view.webContents.emit('did-navigate'); await after(1000);
  expect([win.destroyed, h.overs, h.reloads]).toEqual([true, 1, 0]);
});
test('a window with no call in it: a plain one with Teams\' title and size, and a call\'s once a call shows in it', async () => {
  const { page, win } = await ask(NONE);
  expect([win.visible, own.ownCalls()]).toEqual([false, 1]); // not known yet: taken for a call
  await after(3000);
  expect([win.visible, win.title, win.bounds.width, calls.callWin, own.ownCalls(), own.ownWindows()]).toEqual([true, 'Планування | Microsoft Teams', 1331, null, 0, 1]);
  page.ui = JOIN; await after(2100);
  expect([callWindow() === win, own.ownCalls()]).toEqual([true, 1]);
});
// 2026-12-30, the daily: Teams drew the join screen 6 s after it asked for the window; an empty one of Teams' size came at 3 s and gave way to the call's
test('Join pressed on a card: the call\'s window at once, empty till Teams draws in it, the same one in the same place after', async () => {
  h.still = false; h.settings.callMotion = 'main'; h.main.visible = true;
  calls.mailMeetingCard({ title: 'Планування', line: '', link: LINK, chat: '', start: Date.now() });
  await h.handlers['ring:click']({}, 0, 'Планування');
  const { page, win } = await ask(NONE), at = win.getBounds();
  expect([win.visible, h.motions.length, own.ownCalls(), calls.callWin]).toEqual([true, 1, 1, null]);
  await after(6000);
  page.ui = JOIN; await after(100);
  expect([callWindow() === win, win.getBounds(), h.motions.length, page.css]).toEqual([true, at, 1, 1]); // css: Teams' strip with the title, right under the window's
  expect(h.logs.filter(l => l.startsWith('Teams\' other window'))).toEqual([]);
  h.settings.callMotion = 'off'; h.main.visible = false;
  win.close(); await after(15_000);
});
test('a site\'s window in a Teams tab is not shown for a call either', async () => {
  calls.mailMeetingCard({ title: 'Планування', line: '', link: LINK, chat: '', start: Date.now() });
  await h.handlers['ring:click']({}, 0, 'Планування');
  const { win } = await ask(NONE, 100, 'https://app.example.test');
  expect(win.visible).toBe(false);
  await after(3000); expect(win.destroyed).toBe(true);
  await after(15_000);
});
test('left by a press or by Teams\' keys: its window goes within a second of the button, Teams or not', async () => {
  for (const leave of [['before-mouse-event', { type: 'mouseUp' }], ['before-input-event', { type: 'keyDown', control: true, shift: true, code: 'KeyH' }]] as const) {
    const { page, win } = await ask(JOIN);
    page.ui = IN; h.calls = [3]; await after(4900);
    page.emit(leave[0], {}, leave[1]); await after(500);
    page.ui = NONE; h.calls = []; await after(600); // gone by the look at 1000 ms
    expect(win.destroyed, leave[0]).toBe(false);
    await after(700); expect(win.destroyed, leave[0]).toBe(true);
    await after(5000);
  }
});
test('the share list, which stops the whole app while it is read, waits for the picker', async () => {
  const { page, win } = await ask(JOIN);
  page.ui = IN; h.calls = [3]; await after(20_000); expect(h.lists).toBe(0);
  void calls.pickShare({ videoRequested: true, securityOrigin: 'https://teams.cloud.microsoft' } as never, () => {});
  const picker = h.wins.at(-1)!; await after(1000); expect([picker.visible, h.lists]).toEqual([false, 0]);
  picker.emit('ready-to-show'); expect([picker.visible, h.lists]).toEqual([true, 0]); // in sight first
  await after(200); expect(h.lists).toBe(1);
  h.calls = []; win.close(); await after(5000);
});
const askChat = (id: string) => ask(NONE, 100, undefined, id);
test('a chat\'s own window: shown once its chat is there, where the last one stood, the next one a step lower; no call of any kind', async () => {
  h.state.chatBounds = null;
  const one = await askChat('19:a');
  expect([one.win.visible, one.win.title, one.win.bounds.width, own.ownCalls(), own.ownWindows()]).toEqual([true, 'Планування | Microsoft Teams', 1331, 0, 1]);
  one.win.bounds = { x: 300, y: 200, width: 700, height: 600 }; one.win.close(); await after(100);
  expect([one.win.destroyed, h.state.chatBounds]).toEqual([true, { x: 300, y: 200, width: 700, height: 600 }]);
  h.state.zoom = 1.25;
  const two = await askChat('19:a'), three = await askChat('19:b');
  expect([two.win.bounds, three.win.bounds]).toEqual([{ x: 300, y: 200, width: 700, height: 600 }, { x: 328, y: 228, width: 700, height: 600 }]);
  expect([one.page.zoomed, two.page.zoomed, own.chatPages()]).toEqual([1, 1.25, [two.page, three.page]]); // Teams' zoom (zoom.ts)
  h.state.zoom = 1;
  two.win.close(); three.win.close(); await after(2000);
  expect([own.ownWindows(), calls.callWin]).toEqual([0, null]);
});
test('a shared screen taken out of the call: its window at once, off the call\'s, no call of its own; its place kept when Teams closes it', async () => {
  h.state.contentBounds = null; h.state.zoom = 1.25;
  const call = await ask(IN); h.calls = [3]; await after(4000);
  const { page, win } = await ask(SHOWN as never);
  expect([call.page.zoomed, page.zoomed, call.page.zoomMode]).toEqual([1, 1, 'isolated']); h.state.zoom = 1; // Teams' zoom is the chats' only; Chromium keeps one by the address, theirs alike
  expect([win.visible, own.ownCalls(), callWindow() === call.win, win.bounds]).toEqual([true, 1, true, { x: call.win.bounds.x + 28, y: call.win.bounds.y + 28, width: 1331, height: 832 }]);
  win.bounds = { x: 900, y: 40, width: 900, height: 700 }; page.close(); await after(100);
  expect([win.destroyed, h.state.contentBounds, callWindow() === call.win, calls.callOn() > 0]).toEqual([true, { x: 900, y: 40, width: 900, height: 700 }, true, true]);
  const two = await ask(SHOWN as never); expect(two.win.bounds.x).toBe(900);
  two.win.close(); await after(100); expect([two.win.destroyed, h.waits]).toEqual([true, []]); // by the user: the call is not left
  h.calls = []; call.page.close(); await after(1000);
});
test('a chat\'s own window that a call takes is at 100%, as any call\'s', async () => {
  h.state.zoom = 1.25;
  const { page, win } = await askChat('19:a'), was = page.zoomed;
  page.ui = JOIN; page.chat = undefined; await after(2100); h.state.zoom = 1;
  expect([was, page.zoomed, own.chatPages()]).toEqual([1.25, 1, []]);
  win.close(); await after(5000);
});
test('the chat in a window of its own is brought to the front, and the one in front is known', async () => {
  const { page, win } = await askChat('19:a');
  expect([own.showChat('19:b'), own.chatInFront()]).toEqual([false, undefined]);
  expect([own.hasWindow('19:a'), own.hasWindow('19:b'), own.drawnIn(), page.keys]).toEqual([true, false, [77], 1]);
  expect([own.ownWindows(), own.ownWindows(true)]).toEqual([1, 0]); // in sight behind other programs: only a load that is due may take it
  win.minimize(); // still "visible" by Windows' word
  expect([own.ownWindows(), own.drawnIn()]).toEqual([0, []]); // minimized, it holds no load of Teams, nor its memory
  expect([own.showChat('19:a'), win.minimized, win.visible, own.chatInFront(), page.keys]).toEqual([true, false, true, '19:a', 2]);
  expect(own.ownWindows(true)).toBe(1); // the user is in it
  page.chat = '19:new'; await after(2100); // someone added to a one-on-one: Teams goes on in a new chat
  expect([own.chatInFront(), own.showChat('19:a')]).toEqual(['19:new', false]);
  win.close(); await after(100);
  expect([own.showChat('19:new'), own.chatInFront()]).toEqual([false, undefined]);
});
test('the chats\' windows a load of Teams took away come back where they stood, behind the user\'s; one closed by the user does not', async () => {
  const a = await askChat('19:a'), b = await askChat('19:b'), c = await askChat('19:c');
  a.win.bounds = { x: 50, y: 60, width: 500, height: 510 }; a.win.top = true; b.win.minimize(); c.win.close(); await after(100);
  h.view.webContents.emit('did-navigate'); await after(100);
  expect([a.win.destroyed, b.win.destroyed]).toEqual([true, true]);
  h.canOpen = false; await own.chatsAgain(); // a sign-in page meanwhile
  h.canOpen = true; h.apart.length = 0; await own.chatsAgain();
  expect(h.apart).toEqual(['19:a', '19:b']);
  const a2 = await askChat('19:a'), b2 = await askChat('19:b');
  expect([a2.win.bounds, a2.win.behind, b2.win.minimized, b2.win.visible, a2.page.keys]).toEqual([{ x: 50, y: 60, width: 500, height: 510 }, true, true, false, 0]);
  expect([a2.win.top, b2.win.top, a2.win.item]).toEqual([true, false, true]); // on top of all, if the user had put it there
  h.apart.length = 0; await own.chatsAgain(); expect(h.apart).toEqual([]);
  a2.page.emit('render-process-gone'); await after(100); // the page crashed: the same
  h.mode = false; await own.chatsAgain(); h.mode = true; await own.chatsAgain(); expect(h.apart).toEqual([]); // Teams' windows turned off: none
  b2.win.close(); await after(100);
});
test('a chat\'s window Teams did not bring back in 10 s is a new one when the user opens it', async () => {
  const a = await askChat('19:a'); h.view.webContents.emit('did-navigate'); await after(100);
  expect(a.win.destroyed).toBe(true);
  await own.chatsAgain(); await after(10_100);
  const again = await askChat('19:a');
  expect([again.win.visible, again.win.behind]).toEqual([true, false]);
  again.win.close(); await after(100);
});
test('what was typed in a chat\'s window comes back with it after a load, once its editor is there; not over what is typed by then', async () => {
  const a = await askChat('19:a'), b = await askChat('19:b'); a.page.typed = '<p>чернетка</p>'; b.page.typed = '<p>друга</p>'; await after(2100);
  h.view.webContents.emit('did-navigate'); await after(100); await own.chatsAgain();
  const a2 = await askChat('19:a');
  expect(a2.page.typed).toBe('<p>чернетка</p>');
  h.noBox = true; const b2 = await askChat('19:b'); await after(1000); expect(b2.page.typed).toBeUndefined();
  b2.page.typed = '<p>вже інше</p>'; h.noBox = false; await after(500); expect(b2.page.typed).toBe('<p>вже інше</p>');
  await after(2100); a2.page.typed = ''; await after(2100); // sent meanwhile: nothing to bring back
  h.view.webContents.emit('did-navigate'); await after(100); await own.chatsAgain();
  h.noBox = true; const a3 = await askChat('19:a'), b3 = await askChat('19:b'); await after(1000); h.noBox = false; await after(500);
  expect([a3.page.typed, b3.page.typed]).toEqual([undefined, '<p>вже інше</p>']); // the editor came later than the header
  a3.win.close(); b3.win.close(); await after(100);
});
test('two looks at one load open a chat\'s window once; one Teams has no command for is given up after the second load', async () => {
  await askChat('19:a'); h.view.webContents.emit('did-navigate'); await after(100);
  h.apart.length = 0; await Promise.all([own.chatsAgain(), own.chatsAgain()]);
  expect(h.apart).toEqual(['19:a']);
  await after(10_100);
  await askChat('19:b'); h.view.webContents.emit('did-navigate'); await after(100);
  h.canOpen = false; await own.chatsAgain(); await own.chatsAgain(); h.apart.length = 0; await own.chatsAgain(); h.canOpen = true;
  expect(h.apart).toEqual([]);
  const { win } = await ask(NONE); await after(3000);
  expect(win.visible).toBe(true); // no window waits longer for it
  win.close(); await after(100);
});
test('the page a call took the old way is closed with the call: the chats\' windows it drew go, and open again from the present one', async () => {
  const a = await askChat('19:a'), old = h.view.webContents;
  h.view = h.makeView(); h.apart.length = 0; old.emit('destroyed'); await after(100);
  expect([a.win.destroyed, h.apart]).toEqual([true, ['19:a']]);
  const a2 = await askChat('19:a'), old2 = h.view.webContents; // the present page still away: once it is loaded (pageLoad.ts)
  h.view = h.makeView(); h.status = 'call'; h.apart.length = 0; old2.emit('destroyed'); await after(100);
  expect([a2.win.destroyed, h.apart]).toEqual([true, []]);
  await own.chatsAgain(); expect(h.apart).toEqual(['19:a']);
  await after(10_100);
});
test('a chat drawn later than 3 s: its window goes to its place and loses Teams\' strip then', async () => {
  h.state.chatBounds = { x: 300, y: 200, width: 700, height: 600 };
  const { page, win } = await ask(NONE); await after(3000);
  expect([win.visible, win.bounds.width, page.css]).toEqual([true, 1331, 0]);
  page.chat = '19:a'; await after(4100);
  expect([win.bounds, page.css]).toEqual([{ x: 300, y: 200, width: 700, height: 600 }, 1]);
  win.close(); await after(100);
});
test('a chat\'s window is whole on the screen: beside a call window at its edge, a step lower than a full-height one, off a screen unplugged', async () => {
  h.state.chatBounds = null; h.state.callBounds = { x: 900, y: 200, width: 1000, height: 800 };
  const one = await askChat('19:a');
  expect(one.win.bounds).toEqual({ x: 1920 - 1331, y: 200, width: 1331, height: 832 });
  one.win.bounds = { x: 100, y: 0, width: 700, height: 1040 }; one.win.close(); await after(100);
  const two = await askChat('19:a'), three = await askChat('19:b');
  expect([two.win.bounds, three.win.bounds]).toEqual([{ x: 100, y: 0, width: 700, height: 1040 }, { x: 128, y: 0, width: 700, height: 1040 }]);
  three.win.close(); two.win.bounds = { x: 3000, y: 100, width: 700, height: 600 }; await after(100);
  h.view.webContents.emit('did-navigate'); await after(100); await own.chatsAgain();
  const back = await askChat('19:a'), b = back.win.bounds;
  expect(b.x >= 0 && b.x + b.width <= 1920 && b.y + b.height <= 1040).toBe(true);
  back.win.close(); await after(100); h.state.chatBounds = h.state.callBounds = null;
});
test('a call begun in a chat\'s own window that gets none is found 3 s on, as one begun in the main window', async () => {
  const { page, win } = await askChat('19:a');
  h.inPage = false; h.calls = [2]; page.emit('before-mouse-event', {}, { type: 'mouseDown' });
  await after(5700); expect(h.plates).toBe(1); // the chat's window just opened is not waited for as if the call might show in it
  h.calls = []; win.close(); await after(500);
});
test('a window is let in from the main Teams page only, in Teams\' mode, with no call gone the old way', async () => {
  const main = h.view.webContents as never;
  h.mode = true;
  expect(own.letIn(main)).toBe(true);
  expect(own.letIn(h.page() as never)).toBe(false);
  h.mode = false; expect(own.letIn(main)).toBe(false); h.mode = true;
  await ask(IN); expect(own.letIn(main)).toBe(true); // a second call
  callWindow().close(); await after(3000);
  h.mode = false; await openCall(); h.mode = true;
  expect(own.letIn(h.view.webContents as never)).toBe(false);
});

// ---------- which way a call goes, in Teams' mode ----------
test('a call with no window: the plate after 2 s, the old way 2 s after that', () => {
  const at = (alone: boolean, aloneAt: number, pressedAt: number, now: number) => own.nextStep({ alone, aloneAt, pressedAt, now });
  expect(at(false, 0, 0, 9000)).toBe('wait'); // no call at all yet
  expect([at(true, 1000, 0, 2900), at(true, 1000, 0, 3000)]).toEqual(['wait', 'plate']);
  expect([at(true, 1000, 3000, 4900), at(true, 1000, 3000, 5000)]).toEqual(['wait', 'old']); // no plate in the page: the same
  expect([at(false, 1000, 0, 2000), at(false, 1000, 3000, 4000)]).toEqual(['done', 'done']); // a late window, or the call over
});
const isOwn = () => own.ownWindow(calls.callPage);

test('a call taken on the card: Teams opens its window, and the main one goes back to the chat it was on', async () => {
  h.mode = true; h.inPage = false;
  const went = own.expectCall('card: call', { id: 'c1' });
  await after(600); await ask(JOIN); await after(400);
  expect([await went, isOwn(), h.backs, h.came, h.plates, h.misses]).toEqual(['came', true, ['c1'], 1, 0, 0]);
});
test('Teams has the call and asks for no window: its plate pressed, then the old way, counted', async () => {
  h.mode = true; h.calls = [3];
  void own.expectCall('hangup-button');
  await after(2600); expect([h.plates, calls.callWin]).toEqual([1, null]);
  await after(2000); expect([callWindow() !== null, isOwn(), h.misses, h.came]).toEqual([true, false, 1, 0]);
  expect(own.letIn(h.view.webContents as never)).toBe(false);
});
test('the plate\'s button opened Teams\' window after all: not the old way', async () => {
  h.mode = true; h.calls = [3];
  void own.expectCall('hangup-button');
  await after(2600); expect(h.plates).toBe(1);
  await ask(IN); await after(5000);
  expect([isOwn(), h.misses, h.came]).toEqual([true, 0, 1]);
});
test('no call came after all: nothing is pressed, and nothing opens', async () => {
  h.mode = true; h.inPage = false;
  const went = own.expectCall('card: meeting');
  await after(16_000);
  expect([await went, h.plates, h.misses, calls.callWin]).toEqual(['none', 0, 0, null]);
});
test('a call screen in the main page, in the mode: Teams\' window is waited for; without the mode the page moves at once', async () => {
  h.mode = true; h.calls = [2];
  calls.onCall('hangup-button'); await after(1000);
  expect(calls.callWin).toBe(null);
  await ask(IN); await after(5000);
  expect([isOwn(), h.misses, h.plates]).toEqual([true, 0, 0]);
  callWindow().close(); h.calls = []; await after(2000);
  h.mode = false; await openCall();
  expect(isOwn()).toBe(false);
});
test('a second call rings during Teams\' own: its card\'s button is pressed in the main page, and its window awaited', async () => {
  const one = await ask(IN); h.calls = [3]; await after(4000);
  calls.onRing({ kind: 'call', title: 'Олена Приклад', message: '', buttons: [{ label: 'Прийняти', reject: false }], outline: '' });
  h.handlers['ring:click']({}, 0, 'Олена Приклад'); await after(500);
  expect(h.rung).toEqual([undefined]); // not the call window's page, which has no toast
  h.calls = [4, 3]; const two = await ask(IN); await after(6000);
  expect([callWindow() === two.win, one.win.destroyed, h.plates, h.misses]).toEqual([true, false, 0, 0]);
  h.calls = []; two.win.close(); one.win.close(); await after(2000);
});
test('a call begun by a press in Teams that shows nothing in the main page is found 3 s on', async () => {
  h.mode = true; h.calls = [2];
  own.pressedInTeams(); await after(1000); own.pressedInTeams();
  await after(2500); expect(h.plates).toBe(0);
  await after(3000); expect(h.plates).toBe(1);
  h.calls = []; h.inPage = false; await after(500); // over: nothing waits on into the next test
});
test('its window gone and Teams still in the call: looked after as a call with none', async () => {
  const { page } = await ask(IN); h.calls = [3]; await after(4000);
  page.close(); await after(6000);
  expect([h.plates, h.overs]).toEqual([1, 0]);
});
test('a call gone the old way in the mode: its page does not come back as the chats page, Teams starts anew', async () => {
  h.mode = true; h.calls = [3];
  void own.expectCall('hangup-button'); await after(4600);
  expect(callWindow().item).toBe(true); // «On top of all windows» in its title's menu, as in Teams' own
  const old = calls.callPage as unknown as ReturnType<typeof h.page>;
  h.status = 'call'; h.back = true; // the page could come back: no chats page loaded, its call gone
  callWindow().close(); await after(3000);
  expect([old.closed, h.view.webContents === old]).toEqual([true, false]);
});
test('Teams\' window comes out of the main window to its own place, the main one staying', async () => {
  h.still = false; h.settings.callMotion = 'main'; h.main.visible = true; h.main.bounds = { x: 100, y: 50, width: 1200, height: 800 };
  const { win } = await ask(IN);
  expect(h.motions).toEqual([['button', true, h.main.getBounds(), win.getBounds()]]);
  expect([win.visible, h.main.visible]).toEqual([true, true]);
  h.settings.callMotion = 'off'; h.main.visible = false;
});
test('a second call with no window of its own stays in the main window: the old way would take the page with both', async () => {
  const one = await ask(IN); h.calls = [3]; await after(4000);
  h.calls = [4, 3];
  void own.expectCall('hangup-button'); await after(5000);
  expect([callWindow() === one.win, one.win.destroyed, h.plates, h.misses, h.wins.filter(w => !w.destroyed && w !== h.main).length]).toEqual([true, false, 1, 1, 1]);
});

// ---------- the review of 2026-12-29 ----------
// A site in a Teams tab opens windows from the main page too: its own would have had the microphone and the camera unasked
test('a window opened by a site in a Teams tab is closed unseen, and is not Teams\' own; none from the sign-in page', async () => {
  for (const ui of [IN, NONE]) {
    const { page, win } = await ask(ui, 100, 'https://app.example.test');
    expect([own.teamsOwn(page as never), win.visible, calls.callWin]).toEqual([false, false, null]);
    await after(3000);
    expect([page.gone, win.destroyed, win.visible, own.ownWindows()]).toEqual([true, true, false, 0]);
  }
  const { page } = await ask(IN);
  expect(own.teamsOwn(page as never)).toBe(true);
  expect(own.letIn({ ...h.view.webContents } as never)).toBe(false);
  const main = h.view.webContents as any; main.getURL = () => 'https://login.microsoftonline.com/common/';
  expect(own.letIn(main)).toBe(false);
});
// The scan of 2026-12-30: its page could name a chat of the user's, and a card's click brought the site's window up as that chat
test('a site\'s own window is not read at all: it is no chat\'s, whatever its page says, and is not opened again after a crash', async () => {
  const { page } = await ask(NONE, 100, 'https://app.example.test', 'c7');
  expect([own.hasWindow('c7'), own.showChat('c7'), own.chatPages(), page.gone]).toEqual([false, false, [], false]);
  page.emit('render-process-gone');
  await after(100);
  expect([page.gone, h.apart]).toEqual([true, []]);
});
test('a second call left in the main window is not looked for again, nor counted twice; the first one\'s end takes it', async () => {
  const one = await ask(IN); h.calls = [3]; await after(4000);
  h.calls = [4, 3];
  void own.expectCall('hangup-button'); await after(5000);
  expect([h.plates, h.misses, h.shows]).toEqual([1, 1, 1]);
  own.pressedInTeams(); await after(9000); void own.callSeen('hangup-button'); await after(9000);
  expect([h.plates, h.misses, h.shows]).toEqual([1, 1, 1]);
  h.calls = [4, 3, 3]; own.pressedInTeams(); await after(8000); // a third one
  expect([h.plates, h.misses]).toEqual([2, 2]);
  h.calls = [3]; await after(2100); h.calls = [3, 3]; own.pressedInTeams(); await after(8000); // both over, then another
  expect([h.plates, h.misses]).toEqual([3, 3]);
  h.inPage = false; h.calls = [3]; one.page.close(); await after(8000);
  expect([h.misses, callWindow() !== null, isOwn()]).toEqual([3, true, false]);
});
test('a call over in its window, one left in the main window going on: closed 10 s later all the same', async () => {
  const one = await ask(IN); h.calls = [3]; await after(4000);
  h.calls = [4, 3]; void own.expectCall('hangup-button'); await after(5000);
  h.calls = [4]; one.page.ui = NONE; await after(13_000);
  expect(one.win.destroyed).toBe(true);
});
test('Teams\' window whose call is drawn 7 s on: not taken for a call without one', async () => {
  h.mode = true; h.calls = [2];
  const went = own.expectCall('hangup-button'); await after(500);
  const { page, win } = await ask(NONE, 6500);
  expect([h.plates, h.misses, calls.callWin]).toEqual([0, 0, null]);
  page.ui = IN; h.calls = [3]; await after(2500);
  expect([await went, callWindow() === win, h.plates, h.misses]).toEqual(['came', true, 0, 0]);
});
test('a plain window that turns out a call\'s stands where the call window does, not at Teams\' size', async () => {
  delete h.state.callBounds;
  const { page, win } = await ask(NONE, 3200);
  expect(win.bounds.width).toBe(1331);
  page.ui = JOIN; await after(2100);
  const { width, height } = calls.callArea();
  expect([win.bounds.width, win.bounds.height]).toEqual([width, height]);
});
test('the first call\'s window closed: the second one\'s compact view, share picker and plaque stay', async () => {
  const one = await ask(IN); h.calls = [3]; await after(4000);
  one.win.minimize(); const old = h.wins.at(-1)!;
  const two = await ask(IN); h.calls = [4, 3]; await after(4000);
  expect(old.destroyed).toBe(true); // the first one's compact view goes: the second call is the one to see
  two.win.minimize(); const mini = h.wins.at(-1)!;
  void calls.pickShare({ videoRequested: true, securityOrigin: 'https://teams.cloud.microsoft' } as never, () => {}); await after(10);
  const picker = h.wins.at(-1)!;
  h.calls = [3]; one.page.close(); await after(1000);
  expect([mini.destroyed, picker.destroyed, picker !== mini]).toEqual([false, false, true]);
  h.plaque = null; calls.othersClick('share'); await after(10);
  expect(h.plaque).not.toBe(null);
});
test('three calls\' windows: the second closed, then the third: the first one is the call again', async () => {
  const one = await ask(IN); h.calls = [3]; await after(4000);
  const joined = calls.callOn();
  one.win.minimize();
  const two = await ask(IN); h.calls = [4, 3]; await after(4000);
  const three = await ask(IN); h.calls = [4, 4, 3]; await after(4000);
  h.calls = [4, 3]; two.page.close(); await after(1000);
  expect(callWindow() === three.win).toBe(true);
  h.calls = [3]; three.page.close(); await after(1000);
  expect([callWindow() === one.win, calls.callOn()]).toEqual([true, joined]);
  expect([h.wins.at(-1) === three.win, h.wins.at(-1)!.destroyed]).toEqual([false, false]); // minimized: its compact view again
});
test('its page gone and its window still on the way to the tray: a new call\'s window is let in, nothing asks the page', async () => {
  Object.assign(h, { still: false, tray: { x: 1800, y: 1000, width: 24, height: 24 } }); h.settings.callMotion = 'tray';
  const { page, win } = await ask(IN); h.calls = [3]; await after(4000);
  Object.assign(h, { slow: 500, calls: [] });
  page.close(); await after(100);
  expect([win.destroyed, own.ownMode(), own.letIn(h.view.webContents as never), calls.inMeeting('Планування')]).toEqual([false, true, true, false]);
  await after(1000);
  expect(win.destroyed).toBe(true);
  h.settings.callMotion = 'off';
});
test('the app quits with Teams still leaving the call: the call\'s entry is kept', async () => {
  h.state.calls.length = 0;
  const { page, win } = await ask(IN); h.calls = [3]; await after(70_000);
  h.slow = 3000;
  win.close(); await after(1000);
  expect(page.gone).toBe(false);
  win.destroy(); page.close(); // as Electron quits
  expect(h.state.calls).toMatchObject([{ title: 'Планування' }]);
});

// ---------- the second review of 2026-12-29 ----------
test('a call left in the main window, a window with no call in it opened and closed meanwhile: not looked for again', async () => {
  for (const ui of [NONE, JOIN]) {
    Object.assign(h, { plates: 0, misses: 0, shows: 0 });
    const one = await ask(IN); h.calls = [3]; await after(4000);
    h.calls = [4, 3]; void own.expectCall('hangup-button'); await after(5000);
    const other = await ask(ui); await after(5000);
    other.page.close(); await after(2000);
    own.pressedInTeams(); await after(9000);
    expect([h.plates, h.misses, h.shows]).toEqual([1, 1, 1]);
    h.calls = []; h.inPage = false; one.page.close(); await after(3000);
    h.inPage = true;
  }
});
test('in a third meeting\'s lobby, a call left in the main window on hold is not its join', async () => {
  await ask(IN); h.calls = [3]; await after(4000);
  h.calls = [4, 3]; void own.expectCall('hangup-button'); await after(5000);
  h.calls = [4, 4, 10]; const { win } = await ask(IN); await after(4000);
  expect([callWindow() === win, calls.callOn()]).toEqual([true, 0]);
  h.calls = [4, 4, 3]; await after(2100);
  expect(calls.callOn()).toBeGreaterThan(Date.now() - 2200);
  for (const w of h.wins) if (w !== h.main && w !== win) w.close();
  h.calls = []; h.inPage = false; await after(3000);
});
// Electron closes a window a few ms after close(): the second call's compact view was still there as the first one's was to show
test('both calls minimized, the second one over: the first one\'s compact view comes', async () => {
  const one = await ask(IN); h.calls = [3]; await after(4000);
  const two = await ask(IN); h.calls = [4, 3]; await after(4000);
  one.win.minimize(); two.win.minimize();
  const mini = h.wins.at(-1)!, close = mini.close.bind(mini);
  mini.close = () => { setTimeout(close, 3); };
  h.calls = [3]; two.page.close(); await after(1000);
  expect([callWindow() === one.win, mini.destroyed, h.wins.at(-1) !== mini, h.wins.at(-1)!.destroyed]).toEqual([true, true, true, false]);
});
// A site's own window sent to a Teams page and on: it was Teams' own for that moment, and stayed on screen with the site in it
test('a window that leaves the empty page Teams draws in is closed, wherever it goes', async () => {
  for (const url of ['https://teams.cloud.microsoft/v2/', 'https://app.example.test/']) {
    const { page, win } = await ask(NONE);
    page.emit('did-navigate', {}, 'about:blank?minHeight=360'); await after(10);
    expect(page.gone).toBe(false);
    page.emit('did-navigate', {}, url); await after(10);
    expect([page.gone, win.destroyed, win.visible]).toEqual([true, true, false]);
  }
});
// Last: the app stays "quitting" from here on
test('the app quits in a call: held till Teams has left it, and a second more for its word to reach the others', async () => {
  const { win } = await ask(IN); h.calls = [3]; await after(4000);
  let held = 0;
  h.onQuit!({ preventDefault: () => { held++; } });
  h.calls = []; await after(900);
  expect([held, h.waits, win.destroyed, h.quits]).toEqual([1, [true], true, 0]); // quit at once, the user stayed in the meeting (tried 2026-12-29)
  await after(200);
  expect(h.quits).toBe(1);
  h.onQuit!({ preventDefault: () => { held++; } });
  await after(5000);
  expect([held, h.overs]).toEqual([1, 0]); // nothing loads as it quits
});
