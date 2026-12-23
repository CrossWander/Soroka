// The panel on the right of the Teams window (src/panel.ts): the mail's list counts as looked at only while the window is in
// sight (the review of 2026-12-23), and comes up fresh each time.
import { beforeEach, expect, test, vi } from 'vitest';

const h = vi.hoisted(() => ({ id: 0, seen: 0, sent: [] as string[], runs: new Map<number, { abort: () => void }>(), stopped: 0, width: 1400, teams: 0, settings: { summaryBackground: false } }));
vi.mock('electron', () => {
  class WebContentsView {
    webContents = { id: ++h.id, loadFile() {}, on() {}, once() {}, close() {}, focus() {}, isLoadingMainFrame: () => false, send: (e: string) => { h.sent.push(e); } };
    setBackgroundColor() {} setBounds() {} getBounds() { return { x: 0, y: 0, width: 360, height: 800 }; }
  }
  return { WebContentsView, nativeTheme: { shouldUseDarkColors: false }, systemPreferences: { getAnimationSettings: () => ({ prefersReducedMotion: true }) } };
});
vi.mock('../src/base', () => ({ built: () => '', log() {}, handle() {}, saveState() {}, pending: () => [], settings: h.settings, preload: '', APP_ICON_URL: '' }));
vi.mock('../src/badge', () => ({ badge: () => ({}) }));
vi.mock('../src/icon', () => ({ magpiePicture: () => '' }));
vi.mock('../src/summary', () => ({ summaryRuns: h.runs }));
vi.mock('../src/titleBar', () => ({ raised: null, top: () => 0, below: () => ({ x: 0, y: 0, width: h.width, height: 800 }), caption() {}, pushStrip() {}, hotkey() {} }));
vi.mock('../src/teamsWindow', () => ({ teamsWin: { isDestroyed: () => false, contentView: { addChildView() {}, removeChildView() {} } }, teamsPage: { focus() {}, executeJavaScript: async () => {} },
  teamsView: { setBounds: (b: { width: number }) => { h.teams = b.width; } }, showTeams() {} }));
vi.mock('../src/notices', () => ({ noticesSeen: () => { h.seen++; } }));
vi.mock('../src/quickView', () => ({ placeQuick() {} }));
const panel = await import('../src/panel');
beforeEach(() => { h.runs.clear(); panel.closePanel(); Object.assign(h, { seen: 0, sent: [], stopped: 0 }); });

test('the list opened again, its page kept while the replies were on: it asks for its lines again', () => {
  panel.showNotices();
  panel.showDrafts();
  h.sent = [];
  panel.showNotices();
  expect([panel.panelTab, h.sent]).toEqual(['notices', ['notices']]);
});
test('the window out of sight: the list goes, looked at; the replies stay', () => {
  panel.showNotices();
  panel.noticesAway();
  expect([panel.panelTab, h.seen]).toEqual([null, 1]);
  panel.showDrafts();
  panel.noticesAway();
  expect([panel.panelTab, h.seen]).toEqual(['drafts', 1]);
});
test('a summary going on under the list is not stopped by the window going out of sight: its page comes back', () => {
  panel.openPanel('summary');
  h.runs.set(h.id, { abort: () => { h.stopped++; } });
  panel.showNotices();
  panel.noticesAway();
  expect([panel.panelTab, h.seen, h.stopped]).toEqual(['summary', 1, 0]);
});
// the window as narrow as desktop Teams' own (360): the panel's 360 left Teams' page no width at all
test('the panel beside Teams, over it where that would leave Teams under 360', async () => {
  panel.showDrafts();
  await new Promise(r => setTimeout(r));
  const at = (width: number) => { h.width = width; panel.layout(); return h.teams; };
  expect([1400, 720, 500, 360].map(at)).toEqual([1040, 360, 360, 360]);
  panel.closePanel();
  expect([500, 360, 1400].map(at)).toEqual([500, 360, 1400]);
});
test('the app quits with the list up: looked at', () => {
  panel.showNotices();
  panel.panelLeft();
  expect(h.seen).toBe(1);
});
