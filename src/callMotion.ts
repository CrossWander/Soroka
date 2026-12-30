// The call window's own motion instead of Windows' (the user's picks, 2026-12-15): Windows' open and close animations go off
// for the window (DWM), and, when the call does not open in the main window's place, a transparent overlay over the screen
// draws a card's motion (web/motion, src/shared/motion.ts), then the real window takes its place under it. The overlay never takes the mouse or the focus, and is out of screenshots and of
// a shared screen, as the call window is.
import { nativeTheme, screen, type BaseWindow, type BrowserWindow } from 'electron';
import { clearWindow } from './clearWindow';
import { built, handle, log, errorText, preload } from './base';
import type { Moving, MotionMsg, Rect } from './shared/motion';

const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
export const toRect = (b: Electron.Rectangle): Rect => ({ x: b.x, y: b.y, w: b.width, h: b.height });

// DWMWA_TRANSITIONS_FORCEDISABLED (3): no open, close, minimize animation of Windows' own for this window; off false gives
// them back (the main window, after its swap with the call window)
let dwm: ((hwnd: bigint, attr: number, value: Buffer, size: number) => number) | null | undefined;
export function noTransitions(win: BaseWindow, off = true) {
  if (process.platform !== 'win32' || dwm === null) return;
  try {
    dwm ??= (require('koffi') as typeof import('koffi')).load('dwmapi.dll').func('long __stdcall DwmSetWindowAttribute(uintptr_t hwnd, uint32_t attr, const void *value, uint32_t size)');
    const value = Buffer.alloc(4); value.writeInt32LE(off ? 1 : 0);
    dwm!(win.getNativeWindowHandle().readBigUInt64LE(0), 3, value, 4);
  } catch (e) { dwm = null; log('motion: transitions:', errorText(e)); }
}

// the page's answers: its first frame drawn, its last one
let answered: ((what: 'ready' | 'done') => void) | null = null;
handle('motion:state', (_e, what) => { answered?.(what); });
const answer = (what: 'ready' | 'done', ms: number) => new Promise<boolean>(done => {
  const timer = setTimeout(() => { answered = null; done(false); }, ms);
  answered = w => { if (w === what) { clearTimeout(timer); answered = null; done(true); } };
});

// one overlay, made ahead of the first call (warmMotion) and kept hidden between motions; over the whole display (the
// taskbar too: the tray)
let overlay: BrowserWindow | null = null, loaded: Promise<unknown> | null = null;
function overlayOver(r: Rect) {
  const at = screen.getDisplayMatching({ x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.w), height: Math.round(r.h) }).bounds;
  if (!overlay || overlay.isDestroyed()) {
    overlay = clearWindow({ ...at, movable: false, focusable: false,
      skipTaskbar: true, alwaysOnTop: true, webPreferences: { preload, backgroundThrottling: false } });
    overlay.setAlwaysOnTop(true, 'screen-saver');
    noTransitions(overlay);
    loaded = overlay.loadFile(built('motion'));
  } else overlay.setBounds(at);
  return { win: overlay, at };
}
// made 10 s after Teams' first load (pageLoad.ts), so the first call does not wait ~1–2 s for a new window and its page
export const warmMotion = () => { if (!overlay || overlay.isDestroyed()) overlayOver(toRect(screen.getPrimaryDisplay().bounds)); };

// The motion from one place to another, the source window going (hide) once the overlay covers it and the target coming
// (show) at its end. hide may take its time (the call page moving to its window): the overlay holds the first frame meanwhile.
// Whatever fails, both run once: a motion never leaves a call window unshown.
export async function playMotion(kind: Moving, open: boolean, from: Rect, to: Rect, swap: { hide(): void | Promise<void>; show(): void }) {
  let hidden = false, shown = false;
  const hide = async () => { if (!hidden) { hidden = true; await swap.hide(); } }, show = () => { if (!shown) { shown = true; swap.show(); } };
  let o: ReturnType<typeof overlayOver> | null = null;
  try {
    o = overlayOver(open ? to : from);
    await loaded;
    const rel = (r: Rect): Rect => ({ x: r.x - o!.at.x, y: r.y - o!.at.y, w: r.w, h: r.h });
    const send = (m: MotionMsg) => o!.win.webContents.send('motion', m);
    const ready = answer('ready', 2000);
    send({ op: 'play', kind, open, from: rel(from), to: rel(to), dark: nativeTheme.shouldUseDarkColors });
    if (!(await ready)) throw new Error('the overlay did not draw in 2 s');
    o.win.showInactive();
    o.win.setIgnoreMouseEvents(true); // once it is shown: before that, Windows takes the protection off (measured 2026-12-29)
    await wait(50);
    await hide();
    const done = answer('done', 2000);
    send({ op: 'go' });
    await done;
    show();
    send({ op: 'fade' });
    await wait(90);
  } catch (e) { log('motion:', errorText(e)); }
  finally {
    await hide().catch(() => {}); show();
    if (o && !o.win.isDestroyed()) { o.win.hide(); o.win.webContents.send('motion', { op: 'clear' } satisfies MotionMsg); }
  }
}

// a window fading out by its own opacity, for a close with no motion to anywhere
export async function fadeOut(win: BaseWindow, ms: number) {
  const t0 = Date.now();
  for (let x = 0; x < 1 && !win.isDestroyed(); x = (Date.now() - t0) / ms) { win.setOpacity(1 - x); await wait(16); }
  if (!win.isDestroyed()) win.setOpacity(0);
}
