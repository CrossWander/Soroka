// The tray's menu (src/tray.ts): the state line says what the cards really do, and a chat's name keeps its "&".
import { expect, test, vi } from 'vitest';

const h = vi.hoisted(() => ({ menu: [] as any[], mode: 'notify', recent: [] as { at: number; title: string; click?: () => void }[] }));
vi.mock('electron', () => ({
  app: { quit() {} },
  Menu: { buildFromTemplate: (items: any[]) => { h.menu = items; return items; } },
  Tray: class { setImage() {} setToolTip() {} setContextMenu() {} on() {} isDestroyed() { return false; } },
}));
vi.mock('../src/base', () => ({ log() {}, state: { quietUntil: 0 }, saveState() {}, settings: { wakeMode: 'drafts', quietFrom: '', quietTo: '' }, pending: () => [], image: () => ({}) }));
vi.mock('../src/i18n', () => ({ t: (k: string, p?: Record<string, unknown>) => (p ? `${k} ${JSON.stringify(p)}` : k) }));
vi.mock('../src/signin', () => ({ signInAsked: false, signIn() {} }));
vi.mock('../src/toast', () => ({ recent: h.recent }));
vi.mock('../src/summary', () => ({ showSummary() {} }));
vi.mock('../src/watcher', () => ({ tick() {} }));
vi.mock('../src/network', () => ({ netShown: () => ({ kind: 'on' }) }));
vi.mock('../src/aiuse', () => ({ aiReady: () => true, mode: () => h.mode }));
vi.mock('../src/schedule', () => ({ quietState: () => ({ till: null, hour: false }), hhmm: () => '00:00' }));
vi.mock('../src/calls', () => ({ callWin: null, othersOff: false, othersVideo() {} }));
vi.mock('../src/teamsWindow', () => ({ showTeams() {}, windowInUse: () => false, currentChat() {} }));
vi.mock('../src/pageLoad', () => ({ status: 'ready' }));
vi.mock('../src/panel', () => ({ showDrafts() {}, showSettings() {} }));
vi.mock('../src/titleBar', () => ({ pushStrip() {}, ACTIONS: {} }));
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
