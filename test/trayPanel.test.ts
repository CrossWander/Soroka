// The tray icon's panel as a window (trayPanel.ts): where it stands, and that it comes and goes as a menu does.
import { beforeEach, expect, test, vi } from 'vitest';
import { EventEmitter } from 'node:events';

const h = vi.hoisted(() => ({ logs: [] as string[], wins: [] as any[], on: {} as Record<string, (e: any, ...a: any[]) => unknown>, deaf: false }));
class Win extends EventEmitter {
  seen = false; focused = false; dead = false; webContents = Object.assign(new EventEmitter(), { send() {} });
  constructor(public options: unknown) { super(); h.wins.push(this); }
  setAlwaysOnTop() {} async loadFile() {} isVisible() { return this.seen; } isDestroyed() { return this.dead; } isFocused() { return this.focused; }
  show() { this.seen = true; this.focus(); } focus() { this.focused = !h.deaf; } destroy() { this.dead = true; this.seen = false; this.emit('closed'); }
  leave() { this.focused = false; this.emit('blur'); }
}
const WA = { x: 0, y: 0, width: 1920, height: 1040 };
vi.mock('electron', () => ({ screen: { getDisplayMatching: () => ({ workArea: WA }), getCursorScreenPoint: () => ({ x: 1700, y: 1060 }) } }));
vi.mock('../src/base', () => ({ built: (n: string) => n, preload: 'p', APP_ICON: 'i', APP_ICON_URL: 'u', log: (...a: unknown[]) => { h.logs.push(a.join(' ')); }, handle: (c: string, fn: never) => { h.on[c] = fn; } }));
vi.mock('../src/clearWindow', () => ({ clearWindow: (o: unknown) => new Win(o) }));
vi.useFakeTimers();
const m = await import('../src/trayPanel');
const ICON = { x: 1700, y: 1048, width: 24, height: 24 }, broken = vi.fn();
const open = () => { m.openPanel(ICON, broken); const w = h.wins.at(-1) as Win; h.on['tray:ready']!({ sender: w.webContents }); return w; };
beforeEach(() => { m.closePanel('the last test'); vi.advanceTimersByTime(5000); h.logs.length = h.wins.length = 0; h.deaf = false; broken.mockClear(); });

test('over the icon, inside the screen; from the top where the taskbar is', () => {
  expect(m.placeAt(ICON, WA)).toEqual({ width: 352, height: 800, x: 1536, y: 240, top: false });
  expect(m.placeAt({ ...ICON, x: 1890 }, WA).x).toBe(1920 - 352);
  expect(m.placeAt({ ...ICON, y: 4 }, { ...WA, y: 40 })).toMatchObject({ y: 40, top: true });
  expect(m.placeAt({ x: 2000, y: 700, width: 24, height: 24 }, { x: 1920, y: 0, width: 1366, height: 728 })).toMatchObject({ x: 1920, y: 0, height: 728 });
});
test('shown once its page has drawn, with the focus; a click elsewhere takes it away, and the press on the icon that did so does not bring it back', () => {
  m.openPanel(ICON, broken); const w = h.wins[0] as Win; expect([w.seen, m.panelUp()]).toEqual([false, true]);
  vi.advanceTimersByTime(200); h.on['tray:ready']!({ sender: {} }); expect(w.seen).toBe(false);
  h.on['tray:ready']!({ sender: w.webContents }); expect(w.seen && w.focused).toBe(true); expect(h.logs).toEqual(['tray panel: 200 ms after the click']);
  vi.advanceTimersByTime(3000); expect(broken).not.toHaveBeenCalled();
  w.leave(); vi.advanceTimersByTime(50); expect([w.dead, m.panelUp()]).toEqual([true, false]); expect(h.logs.at(-1)).toBe('tray panel: closed by a click elsewhere');
  vi.advanceTimersByTime(100); m.openPanel(ICON, broken); expect(h.wins).toHaveLength(1);
  vi.advanceTimersByTime(300); m.openPanel(ICON, broken); expect(h.wins).toHaveLength(2);
});
test('a second click on the icon closes it', () => { const w = open(); m.openPanel(ICON, broken); expect(w.dead).toBe(true); expect(h.wins).toHaveLength(1); });
// Review of 2026-12-30: two quick clicks closed a panel not seen yet, so nothing came
test('a second click before it has drawn: it still comes', () => {
  m.openPanel(ICON, broken); vi.advanceTimersByTime(150); m.openPanel(ICON, broken);
  const w = h.wins[0] as Win; h.on['tray:ready']!({ sender: w.webContents }); expect([w.seen, w.dead, h.wins.length]).toEqual([true, false, 1]);
});
// The same review: Windows may keep the focus where it was; then no blur ever came, and the panel stood over everything
test('without the focus it goes by itself; with it, it stays as long as it is used', () => {
  h.deaf = true; const w = open(); expect(h.logs).toEqual(['tray panel: 0 ms after the click, without the focus']);
  vi.advanceTimersByTime(5900); expect(w.dead).toBe(false); vi.advanceTimersByTime(200); expect(w.dead).toBe(true); expect(h.logs.at(-1)).toBe('tray panel: closed by no use of it');
  vi.advanceTimersByTime(1000); h.deaf = false; const used = open(); vi.advanceTimersByTime(60_000); expect(used.dead).toBe(false);
});
test('the taskbar still taking the press does not close it', () => {
  const w = open(); w.leave(); vi.advanceTimersByTime(50);
  expect([w.dead, w.focused]).toEqual([false, true]);
});
test('a choice that opens a window closes it under the choice\'s name', () => {
  const w = open(); vi.advanceTimersByTime(1000); w.leave(); m.closePanel('drafts'); vi.advanceTimersByTime(100);
  expect(h.logs.at(-1)).toBe('tray panel: closed by drafts');
});
test('a page that never comes: the plain menu in its place, once', () => {
  m.openPanel(ICON, broken); const w = h.wins[0] as Win; w.webContents.emit('render-process-gone', {}, { reason: 'oom' }); vi.advanceTimersByTime(4000);
  m.openPanel(null, broken); vi.advanceTimersByTime(4000);
  expect(broken).toHaveBeenCalledTimes(2); expect(h.logs).toEqual(['tray panel: closed by oom', 'tray panel: closed by no page']);
});
