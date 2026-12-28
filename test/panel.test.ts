// The panel on the right of the Teams window (src/panel.ts): the mail's list comes up fresh each time; the panel's place beside Teams.
import { beforeEach, expect, test, vi } from 'vitest';

const h = vi.hoisted(() => ({ handlers: {} as Record<string, (...a: unknown[]) => void>, id: 0, looks: 0, sent: [] as string[], runs: new Map<string, { abort: () => void }>(), closed: 0, width: 1400, teams: 0, settings: { summaryBackground: false } }));
vi.mock('electron', () => {
  class WebContentsView {
    webContents = { id: ++h.id, loadFile() {}, on() {}, once() {}, close() { h.closed++; }, focus() {}, isLoadingMainFrame: () => false, send: (e: string, what?: string) => { h.sent.push(what ? `${e} ${what}` : e); } };
    setBackgroundColor() {} setBounds() {} getBounds() { return { x: 0, y: 0, width: 360, height: 800 }; }
  }
  return { WebContentsView, nativeTheme: { shouldUseDarkColors: false }, systemPreferences: { getAnimationSettings: () => ({ prefersReducedMotion: true }) } };
});
vi.mock('../src/base', () => ({ built: () => '', log() {}, handle: (ch: string, fn: () => void) => { h.handlers[ch] = fn; }, saveState() {}, pending: () => [], settings: h.settings, preload: '', APP_ICON_URL: '' }));
vi.mock('../src/badge', () => ({ badge: () => ({}) }));
vi.mock('../src/icon', () => ({ magpiePicture: () => '' }));
vi.mock('../src/summary', () => ({ summaryRuns: h.runs }));
vi.mock('../src/titleBar', () => ({ raised: null, top: () => 0, below: () => ({ x: 0, y: 0, width: h.width, height: 800 }), caption() {}, pushStrip() {}, hotkey() {} }));
vi.mock('../src/teamsWindow', () => ({ teamsWin: { isDestroyed: () => false, contentView: { addChildView() {}, removeChildView() {} } }, teamsPage: { focus() {}, executeJavaScript: async () => {} },
  teamsView: { setBounds: (b: { width: number }) => { h.teams = b.width; } }, showTeams() {} }));
vi.mock('../src/letters', () => ({ lookNow: () => { h.looks++; } }));
vi.mock('../src/quickView', () => ({ placeQuick() {} }));
const panel = await import('../src/panel');
beforeEach(() => { h.runs.clear(); panel.closePanel(); Object.assign(h, { looks: 0, sent: [] }); });

test('the list opened again, its page kept while the replies were on: it asks for its lines again, and the mailbox is looked at', () => {
  panel.showNotices();
  panel.showDrafts();
  h.sent = [];
  panel.showNotices();
  expect([panel.panelTab, h.sent, h.looks]).toEqual(['notices', ['notices open'], 2]); // open: the letters, whichever tab was left on
});
// a toast's click leads to its own card, not to the top of the list; the ▤ button after it to no card
test('«Відповіді» opened for a card: the page takes its number once; opened from ▤, none', () => {
  panel.showDrafts(true, '7');
  expect([panel.cardAt(), panel.cardAt()]).toEqual(['7', undefined]);
  panel.showDrafts(true, '7');
  panel.showDrafts();
  expect(panel.cardAt()).toBeUndefined();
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

test('the «Підсумок» tab pressed: its page, kept while another tab was on, is told to look which chat is open', () => {
  const press = (tab: string) => { h.sent = []; h.handlers['panel:tab']({}, tab); return [panel.panelTab, h.sent]; };
  expect(press('summary')).toEqual(['summary', ['summary:shown']]);
  expect(press('drafts')).toEqual(['drafts', []]);
  expect(press('settings')).toEqual(['drafts', []]);
});

test('closed with summaries going on: their page is kept and they go on, or, with that off in the settings, all are stopped', () => {
  const stopped: string[] = [], start = () => { for (const id of ['c1', 'c2']) h.runs.set(id, { abort: () => stopped.push(id) }); };
  const shut = () => { h.handlers['panel:tab']({}, 'summary'); start(); h.closed = 0; panel.closePanel(); return h.closed; };
  h.settings.summaryBackground = true;
  expect([shut(), stopped]).toEqual([0, []]);
  h.settings.summaryBackground = false;
  expect([shut(), stopped]).toEqual([1, ['c1', 'c2']]);
});
