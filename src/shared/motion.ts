// How the call window comes and goes (src/calls.ts), the user's picks of 2026-12-15:
// - 'main': in the main window's place, with no motion; after the call the main window takes its place back. A picture
//   gliding between the two (the demo's pick) looked bad live: the call first in the main window, the main window changing
//   behind the picture, then Teams laying the call out again;
// - 'button': out of the button pressed, on a calm spring, as iOS opens an app; closing, a 0.15 s fade;
// - 'tray': out of the tray icon and back into it, 0.35 s, as macOS's scale effect;
// - 'off'.
// The last two play on an overlay (src/callMotion.ts, web/motion). Pure: a frame is a function of the time alone, so the
// page and the tests agree on it.
export type Rect = { x: number; y: number; w: number; h: number };
export type Motion = 'main' | 'button' | 'tray' | 'off';
export type Moving = 'button' | 'tray';
export type Frame = { rect: Rect; opacity: number; radius: number; done: boolean };

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const lerp = (a: number, b: number, x: number) => a + (b - a) * x;
const between = (a: Rect, b: Rect, x: number): Rect => ({ x: lerp(a.x, b.x, x), y: lerp(a.y, b.y, x), w: lerp(a.w, b.w, x), h: lerp(a.h, b.h, x) });
const easeInOut = (t: number) => { t = clamp(t); return t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2; };

// a spring from 0 to 1 as UIKit's, calm (damping 0.9: no overshoot to speak of), integrated in 1/480 s steps from the start
const K = 220, C = 2 * 0.9 * Math.sqrt(K), SPRING_MAX = 0.5;
function spring(t: number) {
  let x = 0, v = 0;
  for (let at = 0; at < t; at += 1 / 480) { v += (-K * (x - 1) - C * v) / 480; x += v / 480; }
  return { x, settled: t >= SPRING_MAX || (Math.abs(x - 1) < 0.002 && Math.abs(v) < 0.02) };
}

// from: the button or the tray icon; to: the call window
export function motionFrame(kind: Moving, open: boolean, t: number, from: Rect, to: Rect): Frame {
  const end = (rect: Rect, opacity: number): Frame => ({ rect: { ...rect }, opacity, radius: 0, done: true });
  if (kind === 'tray') {
    if (t >= 0.35) return end(open ? to : from, open ? 1 : 0);
    const x = open ? easeInOut(t / 0.35) : 1 - easeInOut(t / 0.35);
    return { rect: between(from, to, x), opacity: clamp(x / 0.15), radius: 0, done: false };
  }
  if (!open) return t >= 0.15 ? end(to, 0) : { rect: { ...to }, opacity: 1 - t / 0.15, radius: 0, done: false };
  const { x, settled } = spring(t);
  return settled ? end(to, 1) : { rect: between(from, to, x), opacity: 1, radius: lerp(12, 0, clamp(x)), done: false };
}

// What plays: the main window's place only while it is up (a place, no motion: with Windows' animations off too), else out
// of the button pressed, else (a call that came in by itself) out of the tray icon; nothing when Windows' animations are off
// (still)
export function motionKind(choice: Motion, still: boolean, mainShown: boolean, button: boolean): Motion {
  if (choice === 'main' && mainShown) return 'main';
  if (still || choice === 'off' || choice === 'tray') return still ? 'off' : choice;
  return button ? 'button' : 'tray';
}

// main → the overlay page (web/motion): a job (a card in the call screen's colour, dark or light), its start, the fade of
// its last frame once the real window is up under it, its end
export type MotionMsg = { op: 'play'; kind: Moving; open: boolean; from: Rect; to: Rect; dark: boolean }
  | { op: 'go' } | { op: 'fade' } | { op: 'clear' };
