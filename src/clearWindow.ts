// A window whose page draws its own shape: a card with its shadow (toast.ts), the call's compact view (calls.ts), its flight (callMotion.ts),
// the controls of the user's share (ownShare.ts). All of them are left out of a shared screen, and Windows itself is asked whether they are.
import { BrowserWindow, type BaseWindow } from 'electron';
import { log, errorText } from './base';

type Native = { affinity(win: number, value: Buffer): boolean; blur(win: number, how: object): number; region(x: number, y: number, right: number, bottom: number): number };
let native: Native | null | undefined;
function win32(): Native | null {
  if (native === undefined) try {
    if (process.platform !== 'win32') throw new Error('not Windows');
    const koffi = require('koffi') as typeof import('koffi');
    koffi.struct('TbBlur', { flags: 'uint32_t', enable: 'int', region: 'uintptr_t', maximized: 'int' }); // DWM_BLURBEHIND
    native = { affinity: koffi.load('user32.dll').func('bool __stdcall GetWindowDisplayAffinity(uintptr_t win, void *value)'), blur: koffi.load('dwmapi.dll').func('long __stdcall DwmEnableBlurBehindWindow(uintptr_t win, TbBlur *how)'),
      region: koffi.load('gdi32.dll').func('uintptr_t __stdcall CreateRectRgn(int x, int y, int right, int bottom)') };
  } catch (e) { native = null; if (process.platform === 'win32') log('clear window:', errorText(e)); }
  return native;
}
const handleOf = (win: BaseWindow) => Number(win.getNativeWindowHandle().readBigUInt64LE());

// Electron's own `transparent` will not do: with no GPU (base.ts) such a window, drawn before it is shown as a card is, Windows refuses to
// keep out of a capture (error 8), and everyone in the call saw the cards (measured 2026-12-30). This is an ordinary window whose page's alpha Windows' compositor
// takes: «blur behind» with an empty region, so nothing is blurred.
export function clearWindow(options: Electron.BrowserWindowConstructorOptions): BrowserWindow {
  const w = win32(), win = new BrowserWindow({ show: false, frame: false, hasShadow: false, roundedCorners: false, resizable: false, ...(w ? { backgroundColor: '#00000000', thickFrame: false } : { transparent: true }), ...options });
  if (w) try {
    const how = w.blur(handleOf(win), { flags: 3, enable: 1, region: w.region(0, 0, -1, -1), maximized: 0 });
    if (how) log(`clear window: Windows says ${how}`);
  } catch (e) { log('clear window:', errorText(e)); }
  win.setContentProtection(true);
  return win;
}

// Left out of every capture (WDA_EXCLUDEFROMCAPTURE, 17), as Windows itself says; asked once the window is shown. Less, and the viewers see
// the window, or a black place where it is (Windows before 2004)
export function unseen(win: BaseWindow): boolean {
  const value = Buffer.alloc(4);
  return process.platform !== 'win32' || !!win32()?.affinity(handleOf(win), value) && value.readUInt32LE() === 17;
}
