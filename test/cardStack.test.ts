// Soroka's cards (src/toast.ts): out of a shared screen, as the call window and its compact view.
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
const { cardWindow } = await import('../src/toast');

test('cardWindow: out of a share and of screenshots', () => {
  const win = cardWindow() as any;
  expect(h.made).toContain(win);
  expect(win.protection).toEqual([true]);
});
