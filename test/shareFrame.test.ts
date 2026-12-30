// The red frame around what the user shares (src/shareFrame.ts): where it stands, how thick it is and when, and the order of the steps
// that keeps it out of the share. Windows' calls and Electron's window are stand-ins.
import { createRequire } from 'node:module';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

type Win = { did: string[]; at: any; shape: any[]; color: string; dead: boolean };
const h = vi.hoisted(() => ({ wins: [] as Win[], logs: [] as string[], affinity: 17, there: true, seen: true, iconic: false, zoomed: false, cloaked: 0, rect: [100, 100, 900, 700], put: [] as unknown[][], shown: [] as unknown[][],
  displays: [{ id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 } }, { id: 2, bounds: { x: 1920, y: 0, width: 1280, height: 1024 } }] }));
vi.mock('electron', () => ({
  BaseWindow: class { did: string[] = []; at: any; shape: any[] = []; color: string; dead = false;
    constructor(o: any) { this.at = { x: o.x, y: o.y, width: o.width, height: o.height }; this.color = o.backgroundColor; h.wins.push(this); }
    on() {} setAlwaysOnTop() {} setBounds(b: any) { this.at = b; } setShape(s: any[]) { this.shape = s; } setBackgroundColor(c: string) { this.color = c; }
    setContentProtection() { this.did.push('protected'); } showInactive() { this.did.push('shown'); } setIgnoreMouseEvents() { this.did.push('mouse passes'); }
    isDestroyed() { return this.dead; } destroy() { this.dead = true; } getNativeWindowHandle() { const b = Buffer.alloc(8); b.writeBigUInt64LE(777n); return b; } },
  screen: { getAllDisplays: () => h.displays, getPrimaryDisplay: () => h.displays[0], getDisplayMatching: (r: any) => h.displays.find(d => r.x < d.bounds.x + d.bounds.width) ?? h.displays[0], screenToDipRect: (_w: unknown, r: any) => r },
}));
vi.mock('../src/base', () => ({ log: (...a: unknown[]) => { h.logs.push(a.join(' ')); }, errorText: String }));
const require = createRequire(import.meta.url), calls: Record<string, (...a: any[]) => unknown> = {
  DwmGetWindowAttribute: (_w, what, out: Buffer) => { if (what === 14) out.writeUInt32LE(h.cloaked); else h.rect.forEach((v, i) => out.writeInt32LE(v, i * 4)); return 0; },
  GetWindowRect: () => true, IsWindow: () => h.there, IsWindowVisible: () => h.seen, IsIconic: () => h.iconic, IsZoomed: () => h.zoomed, GetWindow: () => 55, SetWindowPos: (...a) => { h.put.push(a.slice(0, 2)); return true; },
  ShowWindow: (...a) => { h.shown.push(a); return true; }, SetForegroundWindow: () => true, GetWindowDisplayAffinity: (_w, out: Buffer) => { out.writeUInt32LE(h.affinity); return true; } };
require.cache[require.resolve('koffi')] = { exports: { struct: () => {}, load: () => ({ func: (s: string) => calls[/(\w+)\(/.exec(s)![1]] }) } } as unknown as NodeJS.Module;

const { ring, around, shareFrame, THICK, THIN } = await import('../src/shareFrame');
const DISPLAY = h.displays[0].bounds, last = () => h.wins.at(-1)!;
const windows = process.platform === 'win32'; // elsewhere there is nobody to ask about a window
let frame: ReturnType<typeof shareFrame> | undefined;
beforeEach(() => { vi.useFakeTimers(); Object.assign(h, { affinity: 17, there: true, seen: true, iconic: false, zoomed: false, cloaked: 0, rect: [100, 100, 900, 700] }); h.wins.length = h.logs.length = h.put.length = h.shown.length = 0; });
afterEach(() => { frame?.close(); frame = undefined; vi.useRealTimers(); });

test('a ring is four sides, and nothing in the middle', () => {
  expect(ring({ width: 100, height: 50 }, 5)).toEqual([{ x: 0, y: 0, width: 100, height: 5 }, { x: 0, y: 45, width: 100, height: 5 }, { x: 0, y: 0, width: 5, height: 50 }, { x: 95, y: 0, width: 5, height: 50 }]);
});
test('around a window: just outside it; a maximized or full-screen one along its own edges, never off the screen', () => {
  expect(around({ x: 100, y: 100, width: 800, height: 600 }, DISPLAY, false, 5)).toEqual({ x: 95, y: 95, width: 810, height: 610 });
  expect(around({ x: 0, y: 0, width: 1920, height: 1040 }, DISPLAY, true, 5)).toEqual({ x: 0, y: 0, width: 1920, height: 1040 });
  expect(around({ x: 0, y: 0, width: 1920, height: 1080 }, DISPLAY, false, 5)).toEqual(DISPLAY); // a slide show
  expect(around({ x: -8, y: -8, width: 1936, height: 1056 }, DISPLAY, true, 5)).toEqual({ x: 0, y: 0, width: 1920, height: 1048 }); // the borders Windows hides past the edge
});
test('a screen: around it, a pixel short of all of it (else Windows holds every notification); thick for 2.5 s and thin after; amber on a pause', () => {
  frame = shareFrame({ id: 'screen:1:0', display_id: '2' }, () => {});
  expect([last().at, last().shape[0].height, last().color]).toEqual([{ x: 1920, y: 0, width: 1280, height: 1023 }, THICK, '#ff0000']);
  vi.advanceTimersByTime(2000); expect(last().shape[0].height).toBe(THICK);
  vi.advanceTimersByTime(1000); expect(last().shape[0].height).toBe(THIN);
  frame.paused(true); expect(last().color).toBe('#ffb900');
  frame.paused(false); expect(last().color).toBe('#ff0000');
  expect(h.wins).toHaveLength(1);
});
// Measured 2026-12-29: in any other order Windows takes the protection off, and the frame is in the share
test('protected first, then shown, and only then the mouse passes through it', () => {
  frame = shareFrame({ id: 'screen:1:0', display_id: '1' }, () => {});
  expect(last().did).toEqual(['protected', 'shown', 'mouse passes']);
});
test.runIf(windows)('Windows does not leave it out of a capture: no frame at all, tried once', () => {
  h.affinity = 0;
  frame = shareFrame({ id: 'screen:1:0', display_id: '1' }, () => {});
  vi.advanceTimersByTime(3000);
  expect([h.wins.length, last().dead, h.logs]).toEqual([1, true, ['share: no frame: Windows would show it to the viewers']]);
});
test.runIf(windows)('the protection is lost later: the frame goes at the next look, and stays away', () => {
  frame = shareFrame({ id: 'screen:1:0', display_id: '1' }, () => {});
  vi.advanceTimersByTime(3000); expect(last().dead).toBe(false);
  h.affinity = 0; vi.advanceTimersByTime(600); expect(last().dead).toBe(true);
  h.affinity = 17; vi.advanceTimersByTime(3000); expect(h.wins).toHaveLength(1);
});
test('which of two screens is not known: no frame, rather than one around the other', () => {
  frame = shareFrame({ id: 'screen:9:0', display_id: '' }, () => {});
  vi.advanceTimersByTime(3000);
  expect(h.wins).toHaveLength(0);
});
test.runIf(windows)('a window: the frame goes with it, right above it; minimized, it is gone and told of, and comes anew', () => {
  const places: string[] = [];
  frame = shareFrame({ id: 'window:4242:0', display_id: '' }, p => places.push(p));
  expect([last().at, h.put]).toEqual([{ x: 95, y: 95, width: 810, height: 610 }, [[777, 55]]]);
  h.rect = [300, 200, 1100, 800]; vi.advanceTimersByTime(100);
  expect([last().at.x, last().at.y, h.wins.length]).toEqual([295, 195, 1]);
  h.iconic = true; vi.advanceTimersByTime(600);
  expect([last().dead, places]).toEqual([true, ['shown', 'minimized']]);
  frame.restore(); expect(h.shown).toEqual([[4242, 9]]);
  h.iconic = false; frame.restore(); expect(h.shown).toHaveLength(1); // a maximized one would be made small
  vi.advanceTimersByTime(100);
  expect([h.wins.length, last().did, last().shape[0].height, places]).toEqual([2, ['protected', 'shown', 'mouse passes'], THICK, ['shown', 'minimized', 'shown']]);
  h.cloaked = 2; vi.advanceTimersByTime(600);
  expect([last().dead, places.at(-1)]).toEqual([true, 'away']); // on another virtual desktop
  h.cloaked = 0; vi.advanceTimersByTime(100); h.seen = false; vi.advanceTimersByTime(600);
  expect([last().dead, places.slice(-2)]).toEqual([true, ['shown', 'away']]); // hidden to the tray
});
test('closed: gone, and it does not come back', () => {
  frame = shareFrame({ id: 'screen:1:0', display_id: '1' }, () => {});
  frame.close(); vi.advanceTimersByTime(5000);
  expect([h.wins.length, last().dead]).toEqual([1, true]);
});
