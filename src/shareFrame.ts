// The red frame around what the user shares (src/ownShare.ts), seen by the user alone: around a screen, or around one window and moving
// with it. One window with no page in it, cut to a ring: four thin ones do not work, Windows has a least size of a window.
import { BaseWindow, screen } from 'electron';
import { log, errorText } from './base';
import { unseen } from './clearWindow';

type Rect = Electron.Rectangle;
export type Place = 'shown' | 'minimized' | 'away'; // away: gone, hidden to the tray, or on another virtual desktop
export const THICK = 5, THIN = 2, THICK_MS = 2500;
const RED = '#ff0000', AMBER = '#ffb900';

export const ring = ({ width, height }: Electron.Size, w: number): Rect[] => [{ x: 0, y: 0, width, height: w }, { x: 0, y: height - w, width, height: w },
  { x: 0, y: 0, width: w, height }, { x: width - w, y: 0, width: w, height }];
// Just outside a window; a maximized or full-screen one has no outside on its screen: along its own edges
export function around(win: Rect, display: Rect, maximized: boolean, w: number): Rect {
  const right = Math.min(win.x + win.width, display.x + display.width), bottom = Math.min(win.y + win.height, display.y + display.height);
  const x = Math.max(win.x, display.x), y = Math.max(win.y, display.y);
  const full = maximized || (x === display.x && y === display.y && right - x === display.width && bottom - y === display.height);
  return full ? { x, y, width: right - x, height: bottom - y } : { x: win.x - w, y: win.y - w, width: win.width + 2 * w, height: win.height + 2 * w };
}

// ---------- Windows' own word on a window (Electron knows only the app's) ----------
type Native = { get(win: number, what: number, value: Buffer, size: number): number; rect(win: number, r: Buffer): boolean; there(win: number): boolean; seen(win: number): boolean; iconic(win: number): boolean;
  zoomed(win: number): boolean; next(win: number, which: number): number; put(win: number, after: number, x: number, y: number, w: number, h: number, flags: number): boolean;
  show(win: number, how: number): boolean; front(win: number): boolean };
let native: Native | null | undefined;
function win32(): Native | null {
  if (native === undefined) try {
    if (process.platform !== 'win32') throw new Error('not Windows');
    const koffi = require('koffi') as typeof import('koffi'), u = koffi.load('user32.dll'), dwm = koffi.load('dwmapi.dll');
    native = { get: dwm.func('long __stdcall DwmGetWindowAttribute(uintptr_t win, uint32_t what, void *value, uint32_t size)'), rect: u.func('bool __stdcall GetWindowRect(uintptr_t win, void *r)'),
      there: u.func('bool __stdcall IsWindow(uintptr_t win)'), seen: u.func('bool __stdcall IsWindowVisible(uintptr_t win)'), iconic: u.func('bool __stdcall IsIconic(uintptr_t win)'), zoomed: u.func('bool __stdcall IsZoomed(uintptr_t win)'),
      next: u.func('uintptr_t __stdcall GetWindow(uintptr_t win, uint32_t which)'), put: u.func('bool __stdcall SetWindowPos(uintptr_t win, uintptr_t after, int x, int y, int w, int h, uint32_t flags)'),
      show: u.func('bool __stdcall ShowWindow(uintptr_t win, int how)'), front: u.func('bool __stdcall SetForegroundWindow(uintptr_t win)') };
  } catch (e) { native = null; if (process.platform === 'win32') log('share: frame:', errorText(e)); }
  return native;
}
const handleOf = (win: BaseWindow) => Number(win.getNativeWindowHandle().readBigUInt64LE());
const PREV = 3, KEEP = 0x13, RESTORE = 9, BOUNDS = 9, CLOAKED = 14; // KEEP: not moved, not resized, not activated
// The window as it is seen, without the invisible borders Windows adds to it, in Electron's pixels
function rectOf(w: Native, hwnd: number): Rect {
  const r = Buffer.alloc(16);
  if (w.get(hwnd, BOUNDS, r, 16)) w.rect(hwnd, r);
  const [x, y, right, bottom] = [0, 4, 8, 12].map(i => r.readInt32LE(i));
  return screen.screenToDipRect(null, { x, y, width: right - x, height: bottom - y });
}

export type Frame = { paused(on: boolean): void; display(): Electron.Display; restore(): void; close(): void };
// onPlace: the shared window minimized, or back
export function shareFrame(source: { id: string; display_id: string }, onPlace: (place: Place) => void): Frame {
  const hwnd = Number(/^window:(\d+)/.exec(source.id)?.[1] ?? 0), w = win32();
  // refused at once on macOS: with no setShape there it would be a red screen
  let win: BaseWindow | null = null, colour = RED, shownAt = 0, drawn = '', refused = process.platform === 'darwin', movedAt = 0, place: Place | '' = '', timer: NodeJS.Timeout | undefined, closed = false;
  // which of several is not known: no frame rather than one around another screen
  const ofScreen = () => { const all = screen.getAllDisplays(); return all.find(d => String(d.id) === source.display_id) ?? (all.length === 1 ? all[0] : null); };
  const display = () => (hwnd && w?.there(hwnd) && !w.iconic(hwnd) ? screen.getDisplayMatching(rectOf(w, hwnd)) : ofScreen() ?? screen.getPrimaryDisplay());
  const hide = () => { const old = win; win = null; drawn = ''; if (old && !old.isDestroyed()) old.destroy(); };
  // Made anew each time it comes: hidden and shown again, a window the mouse passes through may lose its protection
  function draw(rect: (thick: number) => Rect) {
    const now = Date.now();
    if (!win) shownAt = now;
    const thick = now - shownAt < THICK_MS ? THICK : THIN, at = rect(thick), key = JSON.stringify([at, thick]);
    if (key === drawn) return;
    if (drawn) movedAt = now;
    drawn = key;
    if (win) { win.setBounds(at); win.setShape(ring(at, thick)); return; }
    const made = win = new BaseWindow({ ...at, show: false, frame: false, thickFrame: false, roundedCorners: false, hasShadow: false, resizable: false, focusable: false, skipTaskbar: true, alwaysOnTop: !hwnd, backgroundColor: colour, title: 'Soroka' });
    win.on('closed', () => { if (win === made) { win = null; refused = true; } }); // the app quits
    if (!hwnd) win.setAlwaysOnTop(true, 'screen-saver');
    win.setBounds(at); // a new window's bounds are held to the screen's work area
    win.setShape(ring(at, thick));
    // In this order alone it stays out of the share (measured 2026-12-29): the click-through set before the window is shown takes the protection off
    win.setContentProtection(true);
    win.showInactive();
    win.setIgnoreMouseEvents(true);
  }
  function look() {
    let now: Place = 'shown';
    if (hwnd && w) {
      const cloaked = Buffer.alloc(4);
      w.get(hwnd, CLOAKED, cloaked, 4);
      now = !w.there(hwnd) || !w.seen(hwnd) ? 'away' : w.iconic(hwnd) ? 'minimized' : cloaked.readUInt32LE() ? 'away' : 'shown';
    }
    if (now !== 'shown') hide();
    else if (!refused && (!hwnd || w)) {
      if (hwnd) { const r = rectOf(w!, hwnd), d = screen.getDisplayMatching(r).bounds, full = w!.zoomed(hwnd); draw(thick => around(r, d, full, thick)); } else {
        const b = ofScreen()?.bounds; // a pixel short of the screen: a window over all of it is a full-screen app to Windows, which then holds every notification, and so does Soroka (measured 2026-12-30)
        if (b) draw(() => ({ ...b, height: b.height - 1 }));
      }
      if (hwnd && win) { // right above its window: what covers the window covers the frame too
        const mine = handleOf(win), above = w!.next(hwnd, PREV);
        if (above !== mine) w!.put(mine, above, 0, 0, 0, 0, KEEP);
      }
      if (win && !unseen(win)) { // asked at each look, not only as it is shown
        refused = true;
        log('share: no frame: Windows would show it to the viewers');
        hide();
      }
    }
    if (now !== place) { place = now; onPlace(now); }
    if (!closed) timer = setTimeout(look, hwnd ? (Date.now() - movedAt < 500 ? 16 : 100) : 500);
  }
  look();
  return {
    paused(on) { colour = on ? AMBER : RED; if (win && !win.isDestroyed()) win.setBackgroundColor(colour); },
    display,
    restore() { if (hwnd && w?.iconic(hwnd)) { w.show(hwnd, RESTORE); w.front(hwnd); } },
    close() { closed = true; clearTimeout(timer); hide(); },
  };
}
