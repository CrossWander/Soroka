// The Teams window (teamsWindow.ts): the hide's memory trim waits in the queue and must not land on a window shown again
// meanwhile; Soroka's work in a chat (inChat) refused while Teams waits for a sign-in, and the user's view back after it.
import path from 'node:path';
import { afterEach, expect, test, vi } from 'vitest';

const h = vi.hoisted(() => ({ zoomed: [] as number[], sounds: false, callWin: null as unknown, age: 60_000, drawn: [] as number[], local: true, channel: '', summed: [] as unknown[][], toasts: 0, queue: Promise.resolve() as Promise<unknown>, visible: false, backInGc: false, front: undefined as string | undefined, apart: '', status: 'ready', stuck: false, call: false, trims: [] as string[],
  navAt: 0, current: undefined as string | undefined, view: undefined as undefined | (() => Promise<void>), opened: [] as string[], done: [] as string[],
  win: undefined as undefined | { handlers: Record<string, () => void>; opts: object }, page: {} as Record<string, (...a: any[]) => void>,
  // the quick view (quickView.ts): what was opened and closed, whether it is up; the store's state; a call's chats page away
  quick: [] as string[][], bars: [] as unknown[], up: false, storeState: 'ok', away: false, at: [] as unknown[][],
  // the chat Teams is still on, read after each opening (teams.settledChat), in turn; a hook run as Teams opens one
  settled: [] as (string | undefined)[], onOpen: undefined as undefined | (() => void),
  // where the user stopped in the view's chat (quickView.ts quickSpot), and Teams' scrolls back to a place (teams.backTo)
  spot: undefined as undefined | { chat: string; mid: string; at: number }, backs: [] as string[],
  // how far Teams moved the place after it was put there (teams.backTo's moved), and the log
  moves: [] as number[], logs: [] as string[], prefs: undefined as undefined | Record<string, unknown> }));
vi.mock('electron', () => {
  class BrowserWindow {
    handlers: Record<string, () => void> = {};
    webContents = { on() {} }; contentView = { addChildView() {} };
    constructor(public opts: object) { h.win = this; }
    on(ev: string, fn: () => void) { this.handlers[ev] = fn; }
    removeMenu() {} loadFile() {} hide() {} show() {} focus() {} restore() {}
    isVisible() { return h.visible; } isMinimized() { return false; } isFocused() { return false; } getContentBounds() { return { x: 0, y: 0 }; }
  }
  class WebContentsView { constructor(public opts?: any) { h.prefs = opts?.webPreferences; } webContents = { on: (ev: string, fn: (...a: any[]) => void) => { h.page[ev] = fn; }, focus() {}, getURL: () => '', setZoomFactor: (f: number) => { h.zoomed.push(f); } }; setBackgroundColor() {} getBounds() { return { x: 0, y: 0 }; } }
  return { BrowserWindow, WebContentsView, nativeTheme: { on() {} }, session: { fromPartition: () => ({}) } };
});
vi.mock('../src/base', () => ({ built: () => '', log: (...a: unknown[]) => { h.logs.push(a.join(' ')); }, errorText: String, settings: {}, preload: '', APP_ICON: '', APP_ICON_URL: '',
  serial: (fn: () => unknown) => { const r = h.queue.then(fn); h.queue = r.catch(() => {}); return r; } }));
vi.mock('../src/teams', () => ({
  TEAMS_PAGE: /^https:\/\/teams\.cloud\.microsoft\//, get channelInSight() { return h.channel; }, onChannelShown() {}, attach() {}, ownPress: () => false, ownPressAt: 0,
  get ownNavAt() { return h.navAt; },
  pageHidden: async () => false,
  trimMemory: async () => { h.trims.push('gc'); if (h.backInGc) h.visible = true; },
  currentChatId: async () => h.current, leftOff: async () => (h.current ? { id: h.current } : undefined), keepLeft: (fn: () => unknown) => fn(),
  viewBack: async () => h.view, history: async (c: { id: string }) => { h.opened.push(`read ${c.id}`); return []; },
  openChat: async (c: { id: string }) => { h.opened.push(`list ${c.id}`); throw new Error('not found'); }, // a chat past the drawn list
  openAt: async (c: { id: string }, msg?: string) => { h.opened.push(`at ${c.id}`); h.at.push([c, msg]); h.onOpen?.(); },
  darkenSignIn: async () => {}, settledChat: async () => { const id = h.settled.shift(); h.opened.push(`still ${id ?? '-'}`); return id; },
  openPlace: async (p: string) => { h.opened.push(`place ${p}`); return true; }, openActivity: async () => {}, openPost: async () => {}, plain: (s: string) => s,
  backTo: async (c: { id: string; spot?: { mid: string; at: number } }, _stop: unknown, moved?: (px: number) => void) => {
    h.backs.push(`${c.id}${c.spot ? ` ${c.spot.mid} ${c.spot.at}` : ''}`); h.moves.forEach(px => moved?.(px)); return true; },
}));
vi.mock('../src/memory', () => ({ trimRam: () => { h.trims.push('ram'); }, memoryBack() {}, sounding: () => h.sounds }));
vi.mock('../src/pageLoad', () => ({ get status() { return h.status; }, teamsStuck: () => h.stuck, watch: async () => {}, chatsBack: async () => {}, chatsAwayInCall: () => h.away, callHere: async () => h.call, pageAge: () => h.age }));
vi.mock('../src/quickView', () => ({ quickUp: () => h.up, quickPage: () => undefined, openQuick: (target: string) => { h.quick.push(['open', target]); },
  closeQuick: (why: string) => { h.quick.push(['close', why]); h.up = false; },
  quickSpot: (chat: string) => (h.spot?.chat === chat ? { mid: h.spot.mid, at: h.spot.at } : undefined) }));
vi.mock('../src/store', () => ({ state: () => h.storeState, readChats: async () => [{ id: 'c1', title: 'Олена Приклад' }], place: async () => 'Команда · Загальний', history: async () => h.local && ({ msgs: [{ id: 'm9', text: 'Глянь макет' }] }) }));
vi.mock('../src/network', () => ({ online: () => true }));
vi.mock('../src/i18n', () => ({ t: (k: string) => k }));
vi.mock('../src/teamsUi', () => ({ pickHint: async () => {}, UI_CSS: '' }));
vi.mock('../src/panel', () => ({ layout() {}, panelBg: () => '', closeSettings() {} }));
vi.mock('../src/session', () => ({ teamsSession() {}, flushSession() {} }));
vi.mock('../src/titleBar', () => ({ overlay: () => ({}), caption() {}, onBar: (b: unknown) => { h.bars.push(b); }, pushStrip() {}, pushPage() {}, hotkey() {} }));
vi.mock('../src/callWindow', () => ({ pressedInTeams() {}, chatInFront: () => h.front, showChat: (id: string) => id === h.apart, drawnIn: () => h.drawn }));
vi.mock('../src/main', () => ({ quitting: false }));
vi.mock('../src/tray', () => ({ refreshTray() {} }));
vi.mock('../src/calls', () => ({ get callWin() { return h.callWin; } }));
vi.mock('../src/zoom', () => ({ zoom: () => 1.5, zoomKeys() {} }));
vi.mock('../src/summary', () => ({ showSummary: (...a: unknown[]) => { h.summed.push([a[0], a[3]]); } }));
vi.mock('../src/toast', () => ({ toast: () => { h.toasts++; } }));
vi.doMock('../src/icon', () => ({}));
const tw = await import('../src/teamsWindow');
const { serial } = await import('../src/base');
tw.createTeamsWindow();

afterEach(() => { h.call = h.visible = h.backInGc = h.stuck = h.up = h.away = false; h.status = 'ready'; h.storeState = 'ok'; h.quick.length = h.at.length = 0; h.trims.length = h.opened.length = h.done.length = 0; h.current = h.view = h.onOpen = undefined; h.navAt = 0; h.settled.length = 0; h.backs.length = 0; h.spot = undefined; h.moves.length = h.logs.length = 0; });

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

// A chat's own window in sight is drawn by this page too (callWindow.ts)
test("the hide's trim makes no garbage collection under a chat's own window in sight", async () => {
  h.drawn = [77];
  h.win!.handlers.hide();
  await h.queue; h.drawn = [];
  expect(h.trims).toEqual(['ram']);
});

// The call in its own window is drawn by this page (callWindow.ts): its memory given back, the call would stutter
test("a hidden window's page with a call in it keeps its memory", async () => {
  h.call = true;
  h.win!.handlers.hide();
  await h.queue;
  expect(h.trims).toEqual([]);
});

// A call gone the old way is a page of its own: the word of short memory goes to every page, the call's too
test('no garbage collection beside a call in a page of its own; none of the two under a ring\'s card or a voice message', async () => {
  h.callWin = {};
  await tw.trimHidden();
  h.callWin = null; h.sounds = true;
  await tw.trimHidden(); h.sounds = false;
  expect(h.trims).toEqual(['ram']);
});
// Teams opens its own last chat by itself up to 3.5 s after a load (22 of 86 loads in the log): the calendar gave way to it
test('a task of the taskbar\'s menu right after a load waits for the chat Teams opens by itself; later it opens at once', async () => {
  h.age = 200; h.settled.push('c9');
  tw.openPlace('calendar'); await h.queue;
  h.age = 60_000; tw.openPlace('chat'); await h.queue;
  expect(h.opened).toEqual(['still c9', 'place calendar', 'place chat']);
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

// Work that opens nothing (sendDirect.ts): refused as the work in a chat is, and nothing of the user's view touched
test('work that opens nothing: refused while Teams waits for a sign-in or does not load; else done in the queue, no chat opened or brought back', async () => {
  h.status = 'login';
  await expect(tw.withTeams(async () => { h.done.push('sent'); })).rejects.toThrow('teams.login');
  Object.assign(h, { status: 'starting', stuck: true });
  await expect(tw.withTeams(async () => { h.done.push('sent'); })).rejects.toThrow('teams.stuck');
  Object.assign(h, { status: 'ready', stuck: false, visible: true, current: 'c1', navAt: Date.now() + 1000 });
  void serial(async () => { await new Promise(r => setTimeout(r, 5)); h.done.push('before'); });
  await tw.withTeams(async () => { h.done.push('sent'); });
  expect([h.done, h.opened]).toEqual([['before', 'sent'], []]);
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

// An agent's note opened «(вы)» under the user's typing: the rest of their words went there (the final review's remark of
// 2026-12-13). Work in a chat waits till the keys rest 2 s, 20 s at most; a window not in sight holds nothing.
test('work in a chat waits while the user types in the window', async () => {
  vi.useFakeTimers({ now: Date.now() - 60_000 }); // its keys are past for the tests after it
  const key = () => h.page['before-input-event']({}, { type: 'keyDown' }), work = () => tw.inChat('c', async () => { h.done.push('sent'); });
  h.visible = true;
  key();
  void work();
  await vi.advanceTimersByTimeAsync(1_500);
  key();
  await vi.advanceTimersByTimeAsync(1_500);
  expect(h.done).toEqual([]);
  await vi.advanceTimersByTimeAsync(1_000);
  expect(h.done).toEqual(['sent']);
  const typing = setInterval(key, 500);
  key();
  void work();
  await vi.advanceTimersByTimeAsync(18_000);
  expect(h.done.length).toBe(1);
  await vi.advanceTimersByTimeAsync(4_000);
  expect(h.done.length).toBe(2);
  clearInterval(typing);
  key();
  h.visible = false;
  void work();
  await vi.advanceTimersByTimeAsync(0);
  expect(h.done.length).toBe(3);
  vi.useRealTimers();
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

// 2026-12-18 («что у нас и так все что было есть на момент запуска созвона, почему нельзя по этому восстановить»): the main
// window opened during a call shows Soroka's view of the chats from Teams' saved data at once, Teams loading under it
const opened = () => h.quick.filter(q => q[0] === 'open').map(q => q[1]);
const closed = () => h.quick.filter(q => q[0] === 'close').map(q => q[1]);
const inCall = () => Object.assign(h, { status: 'call', away: true });

test('during a call the window opens on the quick view of the chat before the call', async () => {
  inCall();
  tw.rememberLeft({ id: 'L' } as never);
  tw.showTeams();
  expect(opened()).toEqual(['L']);
  await h.queue;
});

test("a card's chat comes first", async () => {
  inCall();
  tw.openInTeams('C');
  expect(opened()).toEqual(['C']);
  await h.queue;
});

test('a card of a chat that has a window of its own brings that window up; the chat in front there is being read', async () => {
  h.apart = 'C'; tw.openInTeams('C', { text: 'Глянь макет', time: '' }); await h.queue;
  expect([h.opened, h.quick]).toEqual([[], []]);
  h.apart = ''; h.front = 'C';
  expect([await tw.readsChat('C'), await tw.readsChat('D')]).toEqual([true, false]);
  h.front = undefined;
});
test('an Activity item, a post or a link opens no quick view', async () => {
  inCall();
  tw.openActivity('a');
  tw.openPostInTeams('conv', 'mid');
  tw.showTeamsPlain(); // a Teams link (linkHandler.ts takeLink)
  expect(opened()).toEqual([]);
  await h.queue;
});

test('no quick view with the store off, or Teams loaded', async () => {
  tw.showTeams(); // ready
  inCall();
  h.storeState = 'off';
  tw.showTeams();
  expect(opened()).toEqual([]);
  await h.queue;
});

// The window hidden and shown again while the chats page still loads for the call (status 'starting' meanwhile): the view again
test('the quick view comes while the call\'s chats page loads', async () => {
  Object.assign(h, { status: 'starting', away: true });
  tw.showTeams();
  expect(opened()).toEqual(['']);
  await h.queue;
});

test("the card's chat keeps its way to the message", async () => {
  inCall();
  tw.openInTeams('C', { text: 'Глянь макет' } as never);
  tw.openWhenLoaded('C'); // the view's first chat is the card's
  h.status = 'ready';
  await h.queue; await h.queue;
  expect(h.at).toEqual([[{ id: 'C', title: 'C' }, 'm9']]);
});

// A summary's link (summary:open): the chat at the message itself, during a call once Teams' page is back
test.each([['1766664120000', '1766664120000'], ['x', undefined]])("a summary's link to %s opens the chat there", async (mid, at) => {
  inCall();
  tw.openAtMessage('C', mid);
  expect(opened()).toEqual(['C']);
  tw.openWhenLoaded('C');
  h.status = 'ready';
  await h.queue; await h.queue;
  expect(h.at).toEqual([[{ id: 'C', title: 'C' }, at]]);
});

// the message pressed, not the place the user had scrolled that chat to in the view before (the review, 2026-12-25)
test.each([['a link', () => tw.openAtMessage('C', '1766664120000'), '1766664120000'], ['a card', () => tw.openInTeams('C', { text: 'Глянь макет', time: '' }), 'm9']])('%s pressed during a call wins over a scroll in the view', async (_, press, mid) => {
  inCall();
  h.spot = { chat: 'C', mid: 'm5', at: 30 }; h.settled.push('C');
  press();
  h.up = true; h.status = 'ready';
  await h.queue; await h.queue;
  expect([h.at, h.backs]).toEqual([[[{ id: 'C', title: 'C' }, mid]], []]);
});

// Review Focus 3: hidden while Teams loads and opened again before it is ready, then Teams ready
test('Teams opens the chat the view shows, then the view goes', async () => {
  inCall();
  tw.showTeams();
  h.up = true;
  tw.openWhenLoaded('P'); // the view's chat (quick:get, or a click: quick:pick)
  h.win!.handlers.hide();
  tw.showTeams();
  h.up = true;
  h.status = 'ready'; // the load done
  await h.queue; await h.queue;
  expect(opened()).toEqual(['', 'P']);
  expect(h.at).toEqual([[{ id: 'P', title: 'P' }, undefined]]); // no title: openAt's failure line goes to the log
  expect(closed()).toEqual(['hidden', 'Teams ready']);
});

// Review of 9ccd090: the page a call left in the main window has no Teams header yet; the old page's stayed up (13:56 today)
// Review minor 2026-12-18: the window minimized during a call and restored from the taskbar got no quick view, the tray's
// click did; a restore show() makes itself (a link, an Activity item) opens none
test('a restore from the taskbar during a call opens the quick view, not one show() makes', async () => {
  inCall();
  tw.rememberLeft({ id: 'L' } as never);
  const now = Date.now() + 5_000;
  vi.spyOn(Date, 'now').mockReturnValue(now);
  h.win!.handlers.restore();
  expect(opened()).toEqual(['L']);
  tw.showTeamsPlain();
  h.win!.handlers.restore();
  expect(opened()).toEqual(['L']);
  vi.restoreAllMocks();
  await h.queue;
});

test('a new Teams page in the main window has no header yet', () => {
  h.bars.length = 0;
  tw.newTeamsPage();
  expect(h.bars).toEqual([null]);
  h.page['did-navigate']({}, 'https://teams.cloud.microsoft/');
  expect(h.zoomed).toEqual([1.5]); // the user's zoom of Teams, from the last run too (zoom.ts)
});
test('its process gone or not answering: the tray offers the reload, till it answers or loads anew', () => {
  const seen = [tw.teamsHung()], after = (event: string, ...a: unknown[]) => { h.page[event]({}, ...a); seen.push(tw.teamsHung()); };
  after('unresponsive'); after('responsive'); after('render-process-gone', { reason: 'oom', exitCode: 1 }); after('did-navigate', 'https://teams.cloud.microsoft/');
  expect(seen).toEqual([false, true, false, true, false]);
});

// 2026-12-18, recorded (16:28): Teams opened its own last chat 1.3 s after Soroka's, the view gone by then — «видно скачек»,
// «он не выбран после загрузки»; and a chat clicked in the view while Teams opened the first was left for the next focus
const handOver = async (...settled: (string | undefined)[]) => {
  inCall();
  tw.showTeams();
  h.up = true;
  tw.openWhenLoaded('P');
  h.settled.push(...settled);
  h.status = 'ready';
  await h.queue; await h.queue;
};
test("the view goes once Teams is still on the view's chat", async () => {
  await handOver('P');
  expect(h.opened).toEqual(['at P', 'still P']);
  expect(closed()).toEqual(['Teams ready']);
});

test("Teams going to its own chat after the view's gets the view's chat again", async () => {
  await handOver('X', 'P');
  expect(h.opened).toEqual(['at P', 'still X', 'at P', 'still P']);
  expect(closed()).toEqual(['Teams ready']);
});

test('a chat clicked in the view while Teams opens the first opens too, before the view goes', async () => {
  h.onOpen = () => { h.onOpen = undefined; tw.openWhenLoaded('Q'); }; // the click lands as Teams opens P
  await handOver('P', 'Q');
  expect(h.opened).toEqual(['at P', 'still P', 'at Q', 'still Q']);
  expect(closed()).toEqual(['Teams ready']);
});

test('Teams never still on the chat: the view goes all the same, the chat opened at most three times', async () => {
  await handOver('X', 'Y', 'Z', 'W');
  expect(h.opened).toEqual(['at P', 'still X', 'at P', 'still Y', 'at P', 'still Z']);
  expect(closed()).toEqual(['Teams ready']);
});

// 2026-12-18, recorded: the view scrolled up to older messages, Teams opened the chat at its newest — the messages changed
// under the blur. Teams goes where the user stopped, as after a call (teams.backTo), before the view goes; not for another chat
test('Teams opens the chat where the user stopped in the view, before the view goes', async () => {
  h.spot = { chat: 'P', mid: 'm5', at: 30 };
  await handOver('P');
  expect([h.backs, closed()]).toEqual([['P m5 30'], ['Teams ready']]);
  h.quick.length = 0; h.opened.length = 0;
  h.spot = { chat: 'Q', mid: 'm7', at: 12 }; // a place in another chat than the one Teams is on
  await handOver('P');
  expect(h.backs).toEqual(['P m5 30']);
});
test("the log tells how far Teams moved the user's place after it was put there", async () => {
  h.spot = { chat: 'P', mid: 'm5', at: 30 }; h.moves.push(-104);
  await handOver('P');
  expect(h.logs.filter(l => l.includes("user's place"))).toEqual(["quick view: Teams still on the chat, at the user's place (Teams moved it, put back by -104 px)"]);
});
// 2026-12-23: the window went down to a small rectangle; desktop Teams stops at 360×360 (its mainWindowMinimumSize)
test("the Teams page runs callMode's script before its own; the renderer keeps picture-in-picture, the call window's video needs it", () => {
  tw.newTeamsPage();
  expect(path.basename(String(h.prefs?.preload))).toBe('teamsPreload.js');
  expect(h.prefs?.disableBlinkFeatures).toBeUndefined();
});

test('the window no smaller than desktop Teams\' own', () => {
  expect(h.win!.opts).toMatchObject({ minWidth: 360, minHeight: 360 });
});

// 2026-12-27: «я за чат, личный или канал»
test('what is open in Teams, for a summary: the chat or the channel; Ctrl+Shift+S in a channel sums it up', async () => {
  const at = async (channel: string, chat?: string) => { h.channel = channel; h.current = chat; h.summed = []; h.toasts = 0; const id = await tw.openId(); await tw.summaryHere(); return [id, h.summed, h.toasts]; };
  expect(await at('', 'c1')).toEqual(['c1', [['c1', 'Олена Приклад']], 0]);
  expect(await at('19:ch@thread.tacv2')).toEqual(['19:ch@thread.tacv2', [['19:ch@thread.tacv2', 'Команда · Загальний']], 0]);
  expect(await at('?')).toEqual([undefined, [], 1]); // a channel whose id is not found
  expect(await at('')).toEqual([undefined, [], 1]);
  h.channel = '';
});

// without Teams' local data a chat is read on screen, which opens it and marks it read; it may wait long for its turn
test('reading on screen, stopped before its turn: its chat is not opened', async () => {
  h.local = false; h.opened = []; h.status = 'ready'; h.stuck = false;
  const stop = new AbortController();
  await tw.readHistory({ id: 'c1', title: 'Олена Приклад' }, 50, { signal: stop.signal });
  expect(h.opened).toEqual(['read c1']);
  h.opened = []; stop.abort();
  await expect(tw.readHistory({ id: 'c1', title: 'Олена Приклад' }, 50, { signal: stop.signal })).rejects.toThrow('err.stopped');
  expect(h.opened).toEqual([]);
  h.local = true;
});
test('a channel whose id Teams\' page did not give: the log says so, the summary tab gets the chat there is', async () => {
  h.channel = '?'; h.current = 'c1'; h.logs = [];
  expect([await tw.openId(), h.logs]).toEqual(['c1', ['summary tab: a channel is open, its id was not found']]);
  h.channel = ''; h.logs = [];
  expect([await tw.openId(), h.logs]).toEqual(['c1', []]);
  h.current = undefined;
});
