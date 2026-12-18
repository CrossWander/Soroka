// The title bar (titleBar.ts) while the quick view of the chats is up over the loading Teams (quickView.ts): Teams' header,
// found mid-load, waits under the strip, which keeps its drag area and shows the call; it comes up once the view goes.
import { expect, test, vi } from 'vitest';

const h = vi.hoisted(() => ({ up: false, head: null as unknown, handlers: {} as Record<string, (...a: unknown[]) => any> }));
vi.mock('electron', () => ({ nativeTheme: { shouldUseDarkColors: false } }));
vi.mock('../src/base', () => ({ log() {}, errorText: String, settings: {}, handle: (c: string, fn: (...a: unknown[]) => unknown) => { h.handlers[c] = fn; } }));
vi.mock('../src/teamsUi', () => ({ showUi: async () => {} }));
vi.mock('../src/i18n', () => ({ t: (k: string) => k }));
vi.mock('../src/aiuse', () => ({ aiReady: () => false, explainAi() {} }));
vi.mock('../src/agentuse', () => ({ pickAgent: () => null }));
vi.mock('../src/drafts', () => ({ suggestHere: async () => {}, improveHere: async () => {} }));
vi.mock('../src/network', () => ({ netShown: () => ({ kind: 'on', since: 0 }) }));
vi.mock('../src/schedule', () => ({ hhmm: () => '' }));
vi.mock('../src/teamsWindow', () => ({ teamsPage: {}, summaryHere: async () => {},
  teamsWin: { isDestroyed: () => false, isFocused: () => true, getContentSize: () => [1000, 800], setTitleBarOverlay() {}, webContents: { send() {} } } }));
vi.mock('../src/pageLoad', () => ({ status: 'starting', refresh() {} }));
vi.mock('../src/panel', () => ({ panelPages: {}, panelTab: null, panelView: null, panelGoing: null, settingsView: null, settingsCover: false,
  layout() {}, badgeNow: () => ({ red: 0, dot: false }), closePanel() {}, showDrafts() {}, showSettings() {}, closeSettings() {} }));
vi.mock('../src/quickView', () => ({ quickUp: () => h.up, quickHead: () => h.head }));
vi.mock('../src/calls', () => ({ callStart: () => 1_800_000_000_000 }));
const tb = await import('../src/titleBar');

// Review Focus 4: a header raised over the view would leave the strip's chip and the window's drag area under Teams' page
test("Teams' header found while the quick view is up stays under the strip till it goes", async () => {
  vi.useFakeTimers();
  h.up = true;
  tb.onBar({ height: 48, bg: '#101010', fg: '#ffffff' });
  await vi.advanceTimersByTimeAsync(1000); // the fallback raise
  h.handlers['strip:covered'](); // the strip's own answer, had it hidden itself
  expect(tb.top()).toBe(32);
  expect(h.handlers['strip:get']()).toMatchObject({ covered: false, quick: 1_800_000_000_000 });
  h.up = false;
  tb.quickGone();
  expect(h.handlers['strip:get']()).toMatchObject({ covered: true, quick: 0 });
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
