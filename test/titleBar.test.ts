// The title bar (titleBar.ts) while the quick view of the chats is up over the loading Teams (quickView.ts): Teams' header,
// found mid-load, waits under the strip, which keeps its drag area and shows the call; it comes up once the view goes.
import { expect, test, vi } from 'vitest';

const h = vi.hoisted(() => ({ zoom: 1, up: false, head: null as unknown, handlers: {} as Record<string, (...a: unknown[]) => any>,
  call: 0, share: null as { since: number; paused: boolean } | null, shown: 0, status: 'starting', uis: [] as any[], tab: null as string | null, unread: 0, mail: true, did: [] as string[], settings: null as object | null })); // call: a call's join in its own window (calls.ts callOn); uis: what Teams' header was given
vi.mock('electron', () => ({ nativeTheme: { shouldUseDarkColors: false } }));
vi.mock('../src/base', () => ({ log() {}, errorText: String, settings: {}, handle: (c: string, fn: (...a: unknown[]) => unknown) => { h.handlers[c] = fn; } }));
vi.mock('../src/teamsUi', () => ({ showUi: async (ui: unknown) => { h.uis.push(ui); } }));
vi.mock('../src/i18n', () => ({ t: (k: string) => k }));
vi.mock('../src/aiuse', () => ({ aiReady: () => false, explainAi() {} }));
vi.mock('../src/agentuse', () => ({ pickAgent: () => null }));
vi.mock('../src/drafts', () => ({ suggestHere: async () => {}, improveHere: async () => {} }));
vi.mock('../src/network', () => ({ netShown: () => ({ kind: 'on', since: 0 }) }));
vi.mock('../src/schedule', () => ({ hhmm: () => '' }));
vi.mock('../src/teamsWindow', () => ({ teamsPage: {}, summaryHere: async () => {},
  teamsWin: { isDestroyed: () => false, isFocused: () => true, getContentSize: () => [1000, 800], setTitleBarOverlay() {}, webContents: { send() {} } } }));
vi.mock('../src/pageLoad', () => ({ get status() { return h.status; }, refresh() {} }));
vi.mock('../src/notices', () => ({ mailUnread: () => h.unread })); // the mail's list
vi.mock('../src/accounts', () => ({ mailOn: () => h.mail }));
vi.mock('../src/panel', () => ({ panelPages: {}, get panelTab() { return h.tab; }, showNotices: () => { h.did.push('list'); }, panelView: null, panelGoing: null, get settingsView() { return h.settings; }, settingsCover: false,
  layout() {}, badgeNow: () => ({ red: 0, dot: false }), closePanel: () => { h.did.push('close'); }, showDrafts: () => { h.did.push('replies'); }, showSettings() {}, closeSettings: () => { h.did.push('settings gone'); h.settings = null; } }));
vi.mock('../src/quickView', () => ({ quickUp: () => h.up, quickHead: () => h.head }));
vi.mock('../src/zoom', () => ({ zoom: () => h.zoom }));
vi.mock('../src/ownShare', () => ({ sharing: () => h.share }));
vi.mock('../src/calls', () => ({ callOn: () => h.call, showCall: () => { h.shown++; } }));
const tb = await import('../src/titleBar');

// Review Focus 4: a header raised over the view would leave the strip's chip and the window's drag area under Teams' page
test("Teams' header found while the quick view is up stays under the strip till it goes", async () => {
  vi.useFakeTimers();
  h.up = true;
  tb.onBar({ height: 48, bg: '#101010', fg: '#ffffff' });
  await vi.advanceTimersByTimeAsync(1000); // the fallback raise
  h.handlers['strip:covered'](); // the strip's own answer, had it hidden itself
  expect(tb.top()).toBe(32);
  expect(h.handlers['strip:get']()).toMatchObject({ covered: false, quick: true });
  h.up = false;
  tb.quickGone();
  expect(h.handlers['strip:get']()).toMatchObject({ covered: true, quick: false });
  await vi.advanceTimersByTimeAsync(1000);
  expect(tb.top()).toBe(0);
  vi.useRealTimers();
});

// Review of 9ccd090: a call left Teams' header up (the 13:56 call today: no "teams bar: none" in it). The page's load says
// there is none: it goes down with the view up, or the view sits at the window's top over the strip for its whole life.
test("a header gone while the quick view is up goes down: the view under the strip", async () => {
  vi.useFakeTimers();
  h.up = false;
  tb.onBar({ height: 48, bg: '#202020', fg: '#ffffff' });
  await vi.advanceTimersByTimeAsync(1000);
  expect(tb.top()).toBe(0);
  h.up = true;
  tb.onBar(null); // the load's new document, or the new page a call left
  expect(tb.top()).toBe(32);
  h.up = false;
  vi.useRealTimers();
});

test("Teams' page is told its zoom, for its header's height on the screen and the room for Windows' buttons", () => {
  h.status = 'ready'; h.zoom = 1.25; h.uis.length = 0;
  tb.pushPage();
  expect(h.uis.at(-1).bar).toMatchObject({ zoom: 1.25, controls: 138, window: 1000 });
  h.zoom = 1; h.status = 'starting';
});

// 2026-12-18, recorded: the view faded while Teams' page was still under the strip, 32 px lower; Teams up first, then the fade
test("the view's fade waits for Teams' page up at the window's top; without Teams' header it starts at once", () => {
  h.up = true;
  tb.onBar({ height: 48, bg: '#303030', fg: '#ffffff' });
  h.up = false;
  let faded = 0;
  tb.quickGone(() => faded++);
  expect(faded).toBe(0);
  h.handlers['strip:covered'](); // the strip hid itself: Teams' page goes up
  expect([faded, tb.top()]).toEqual([1, 0]);
  tb.onBar(null);
  tb.quickGone(() => faded++);
  expect(faded).toBe(2);
});

test("while the quick view draws Teams' header, the title bar has its height and colours, and the strip its picture", () => {
  tb.onBar(null); // no Teams' header up: the page a call left
  h.up = true;
  h.head = { pic: 'data:,', width: 1000, height: 48, bg: '#0a0a0a', fg: '#fafafa', group: { x: 800, w: 72 }, brand: 'b', brandFg: 'f' };
  expect([tb.top(), tb.overlay()]).toEqual([48, { height: 48, color: '#0a0a0a', symbolColor: '#fafafa' }]);
  expect(h.handlers['strip:get']().head).toEqual(h.head);
  h.head = null; h.up = false;
  expect(tb.top()).toBe(32);
});

// 2026-12-18, «звонок триває нужно в пилюлю поместить и светить всегда»: the call's pill while a call goes on in its own window,
// in the strip and in Teams' header, from the user's join; none once it is over; a click shows the call window
test("the call's pill: in the strip and Teams' header while a call goes on in its window, from the join; a click shows the call", () => {
  h.status = 'ready'; h.call = 1_700_000_000_000;
  tb.pushStrip();
  expect(h.handlers['strip:get']()).toMatchObject({ call: 1_700_000_000_000, quick: false });
  expect(h.uis.at(-1).bar.call).toEqual({ since: 1_700_000_000_000, label: 'call.pill', tip: 'call.pillTip' });
  h.share = { since: 1_700_000_100_000, paused: false }; // the user shares a screen: red, with the share's own time
  tb.pushStrip();
  expect([h.handlers['strip:get']().share, h.uis.at(-1).bar.call]).toEqual([h.share, { since: 1_700_000_100_000, label: 'sharing.pill', tip: 'call.pillTip', share: 'on' }]);
  h.share.paused = true; tb.pushStrip();
  expect(h.uis.at(-1).bar.call).toMatchObject({ label: 'sharing.pillPaused', share: 'paused' });
  h.share = null; h.call = 0;
  tb.pushStrip();
  expect([h.handlers['strip:get']().call, h.uis.at(-1).bar.call]).toEqual([0, null]);
  tb.ACTIONS.call();
  expect(h.shown).toBe(1);
  h.status = 'starting';
});

// Each button opens its own page of the panel, and closes the panel only while that is up (▤: the summary's tab too, as before)
test('✉ and ▤: each opens its own, closes its own', () => {
  const press = (tab: string | null) => { h.tab = tab; h.did = []; tb.ACTIONS.mail(); tb.ACTIONS.drafts(); return h.did; };
  expect([null, 'notices', 'drafts', 'summary'].map(press)).toEqual([['list', 'replies'], ['close', 'replies'], ['list', 'close'], ['list', 'close']]);
});
test('✉ in the strip and in Teams\' header: its unread, pressed while the list is up; ▤ is not pressed then; no mail: none', () => {
  h.status = 'ready';
  Object.assign(h, { tab: null, unread: 3 });
  tb.pushStrip();
  expect(h.handlers['strip:get']()).toMatchObject({ mail: { unread: 3, open: false }, panel: false });
  expect(h.uis.at(-1).bar).toMatchObject({ mail: { unread: 3, open: false }, panel: false, tips: { mail: 'strip.mailTip' } });
  Object.assign(h, { tab: 'notices', unread: 0 });
  tb.pushStrip();
  expect(h.handlers['strip:get']()).toMatchObject({ mail: { unread: 0, open: true }, panel: false });
  expect(h.uis.at(-1).bar).toMatchObject({ mail: { unread: 0, open: true }, panel: false });
  h.tab = 'summary';
  expect(h.handlers['strip:get']()).toMatchObject({ mail: { open: false }, panel: true });
  h.mail = false;
  tb.pushStrip();
  expect([h.handlers['strip:get']().mail, h.uis.at(-1).bar.mail]).toEqual([null, null]);
  h.mail = true;
  Object.assign(h, { tab: null, status: 'starting' });
});
// the panel opened under them, or the one there already closed unseen
test('✉ and ▤ with the settings open over the panel: they go, the panel shows', () => {
  const press = (tab: string | null) => { h.tab = tab; h.did = []; for (const b of ['mail', 'drafts']) { h.settings = {}; tb.ACTIONS[b](); } return h.did; };
  for (const tab of [null, 'notices', 'drafts']) expect(press(tab), String(tab)).toEqual(['settings gone', 'list', 'settings gone', 'replies']);
  h.tab = null;
});
