// The tray's menu (src/tray.ts): the state line says what the cards really do, and a chat's name keeps its "&".
import { expect, test, vi } from 'vitest';

const h = vi.hoisted(() => ({ menu: [] as any[], mode: 'notify', recent: [] as { at: number; title: string; click?: () => void }[], logs: [] as string[],
  quiet: { till: null as Date | null, hour: false }, state: { quietUntil: 0 } }));
vi.mock('electron', () => ({
  app: { quit() {} },
  Menu: { buildFromTemplate: (items: any[]) => { h.menu = items; return items; } },
  Tray: class { setImage() {} setToolTip() {} setContextMenu() {} on() {} isDestroyed() { return false; } },
}));
vi.mock('../src/base', () => ({ log: (...a: unknown[]) => { h.logs.push(a.join(' ')); }, state: h.state, saveState() {}, settings: { wakeMode: 'drafts', quietFrom: '', quietTo: '' }, pending: () => [], image: () => ({}) }));
vi.mock('../src/i18n', () => ({ t: (k: string, p?: Record<string, unknown>) => (p ? `${k} ${JSON.stringify(p)}` : k) }));
vi.mock('../src/signin', () => ({ signInAsked: false, signIn() {} }));
vi.mock('../src/toast', () => ({ recent: h.recent }));
vi.mock('../src/summary', () => ({ showSummary() {} }));
vi.mock('../src/watcher', () => ({ tick() {} }));
vi.mock('../src/network', () => ({ netShown: () => ({ kind: 'on' }) }));
vi.mock('../src/aiuse', () => ({ aiReady: () => true, mode: () => h.mode }));
vi.mock('../src/schedule', () => ({ quietState: () => h.quiet, hhmm: () => '00:00' }));
vi.mock('../src/calls', () => ({ callWin: null, othersOff: false, othersVideo() {} }));
vi.mock('../src/teamsWindow', () => ({ showTeams() {}, windowInUse: () => false, currentChat() {} }));
vi.mock('../src/pageLoad', () => ({ status: 'ready' }));
vi.mock('../src/panel', () => ({ showDrafts() {}, showSettings() {} }));
vi.mock('../src/titleBar', () => ({ pushStrip() {}, ACTIONS: {} }));
vi.useFakeTimers();
const { startTray, refreshTray } = await import('../src/tray');
startTray();

// "suggest replies at once" picked, but only AIs with tools ready: the cards only notify (aiuse.ts mode), and so says the tray
test('the state line: the mode the cards follow, not the one picked', () => {
  refreshTray();
  expect(h.menu.find(i => i.label?.startsWith('tray.state')).label).toContain('mode.notify');
});

// Windows takes a lone "&" for the next letter's underline: «R&D» showed as «RD»
test('recent: a chat named with "&" keeps it', () => {
  h.recent.push({ at: Date.now(), title: 'R&D' });
  refreshTray();
  expect(h.menu.find(i => i.label === 'tray.recent').submenu[0].label).toMatch(/ {2}R&&D$/);
});

// Review minor of 2026-12-05: the hour's look began only after Teams loaded, so a start stuck on a sign-in kept «тиша до…»
// and «Закінчити годину тиші» in the tray past the hour's end
test('the quiet hour\'s end shows in the tray a minute on, before Teams has loaded', async () => {
  h.quiet = { till: new Date(), hour: true };
  await vi.advanceTimersByTimeAsync(60_000);
  expect(h.menu.some(i => i.label?.startsWith('tray.quietOff'))).toBe(true);
  h.quiet = { till: null, hour: false };
  await vi.advanceTimersByTimeAsync(60_000);
  expect(h.menu.some(i => i.label === 'tray.quietHour')).toBe(true);
});

// The same: a click on the hour's end after it had run out logged «quiet hour: off» though nothing was on
test('a stale click on the quiet hour\'s end logs nothing', () => {
  h.quiet = { till: new Date(), hour: true };
  refreshTray();
  h.state.quietUntil = Date.now() - 1;
  h.logs.length = 0;
  h.menu.find(i => i.label?.startsWith('tray.quietOff')).click();
  expect(h.logs).toEqual([]);
  h.quiet = { till: null, hour: false };
});
