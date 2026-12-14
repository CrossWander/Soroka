// Soroka's cards (src/toast.ts): out of a shared screen, as the call window and its compact view; standing above the compact
// view while it is in their corner (the bottom right of a 1920×1040 work area, the column 392 px).
import { expect, test, vi } from 'vitest';

const h = vi.hoisted(() => ({ made: [] as any[] }));
vi.mock('electron', () => ({
  app: { isPackaged: false, getAppPath: () => '.' },
  screen: { getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 1920, height: 1040 } }) },
  BrowserWindow: class { protection: boolean[] = []; constructor(public opts: unknown) { h.made.push(this); } setContentProtection(on: boolean) { this.protection.push(on); } },
}));
vi.mock('../src/base', () => ({ built: (n: string) => n, handle() {}, log() {}, errorText: String, settings: {}, APP_ICON: '', APP_ICON_URL: '', preload: '' }));
vi.mock('../src/i18n', () => ({ t: (k: string) => k }));
vi.mock('../src/signin', () => ({ signInCard: null }));
vi.mock('../src/handoff', () => ({ marksOf: () => [] }));
vi.mock('../src/main', () => ({ quitting: false }));
vi.mock('../src/panel', () => ({ showDrafts() {} }));
vi.mock('../src/tray', () => ({ refreshTray() {} }));
const { cardWindow, corner, setMiniBox } = await import('../src/toast');

test('cardWindow: out of a share and of screenshots', () => {
  const win = cardWindow() as any;
  expect(h.made).toContain(win);
  expect(win.protection).toEqual([true]);
});

const placed = (box: { x: number; y: number; width: number; height: number } | null) => {
  setMiniBox(box);
  const win = { setBounds: vi.fn() };
  corner(win as any, 200);
  return win.setBounds.mock.calls[0][0];
};
test('corner: the view in the corner lifts the card', () =>
  expect(placed({ x: 1544, y: 906, width: 360, height: 118 })).toEqual({ width: 392, height: 200, x: 1528, y: 706 }));
test('corner: no view, the floor is the bottom', () => expect(placed(null).y).toBe(840));
test('corner: a view high up leaves the card down', () => expect(placed({ x: 1544, y: 100, width: 360, height: 118 }).y).toBe(840));
