// «On top of all windows» in the menu of a window's title (right click on it, Alt+Space), among Windows' own items: for a call's
// window, a chat's and a shared screen's. Windows' menu, so through koffi: Electron's own would take the usual items' place.
import type { BaseWindow } from 'electron';
import { log, errorText } from './base';
import { t } from './i18n';

const ITEM = 0x5a0, WM_SYSCOMMAND = 0x0112, SC_CLOSE = 0xf060, SEPARATOR = 0x800, CHECKED = 8; // ITEM's last four bits are zero: Windows uses them
let u32: { menu(win: number, revert: boolean): number; insert(menu: number, before: number, flags: number, id: number, text: string | null): boolean; check(menu: number, id: number, flags: number): number } | null | undefined;
function user32() {
  if (u32 === undefined) try {
    if (process.platform !== 'win32') throw new Error('not Windows');
    const lib = (require('koffi') as typeof import('koffi')).load('user32.dll');
    u32 = { menu: lib.func('uintptr_t __stdcall GetSystemMenu(uintptr_t win, bool revert)'), insert: lib.func('bool __stdcall InsertMenuW(uintptr_t menu, uint32_t before, uint32_t flags, uintptr_t id, str16 text)'),
      check: lib.func('uint32_t __stdcall CheckMenuItem(uintptr_t menu, uint32_t id, uint32_t flags)') };
  } catch (e) { u32 = null; if (process.platform === 'win32') log('on top:', errorText(e)); }
  return u32;
}
const menuOf = (win: BaseWindow) => user32()?.menu(Number(win.getNativeWindowHandle().readBigUInt64LE()), false) ?? 0;
export function setOnTop(win: BaseWindow, on: boolean) {
  win.setAlwaysOnTop(on);
  user32()?.check(menuOf(win), ITEM, on ? CHECKED : 0);
}
export function onTopItem(win: BaseWindow) {
  const menu = menuOf(win);
  if (!menu) return;
  user32()!.insert(menu, SC_CLOSE, 0, ITEM, t('win.onTop')); user32()!.insert(menu, SC_CLOSE, SEPARATOR, 0, null);
  win.hookWindowMessage(WM_SYSCOMMAND, wParam => {
    if ((wParam.readUInt32LE() & 0xfff0) !== ITEM) return;
    setOnTop(win, !win.isAlwaysOnTop());
    log(`Teams' window: ${win.isAlwaysOnTop() ? 'on top of all windows' : 'among the others again'}`);
  });
}
