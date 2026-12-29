// The zoom of Teams (zoom.ts): Ctrl + / Ctrl − / Ctrl 0 and Ctrl with the wheel, as in the Teams app, kept between the starts.
import { beforeEach, expect, test, vi } from 'vitest';

type Page = { at: number; on(ev: string, fn: (...a: any[]) => void): void; setZoomFactor(f: number): void; key(code: string, more?: object): boolean; wheel(to: string): void };
const h = vi.hoisted(() => ({ state: { zoom: 1 }, saved: 0, pushed: 0, looks: 0, chats: [] as unknown[], main: null as unknown }));
vi.mock('../src/base', () => ({ log() {}, state: h.state, saveState: () => { h.saved++; } }));
vi.mock('../src/teamsWindow', () => ({ get teamsPage() { return h.main; } }));
vi.mock('../src/callWindow', () => ({ chatPages: () => h.chats }));
vi.mock('../src/titleBar', () => ({ pushPage: () => { h.pushed++; } }));
vi.mock('../src/calls', () => ({ measureCrop: async () => { h.looks++; } }));
vi.mock('../src/quickView', () => ({ keepLook: async () => { h.looks++; } }));
const { zoomKeys } = await import('../src/zoom');
const page = (mine = () => true): Page => {
  const on: Record<string, (...a: any[]) => void> = {};
  const p: Page = { at: 1, on: (ev, fn) => { on[ev] = fn; }, setZoomFactor: f => { p.at = f; },
    key: (code, more = {}) => { let took = false; on['before-input-event']({ preventDefault: () => { took = true; } }, { type: 'keyDown', code, key: code.at(-1), control: true, alt: false, shift: false, meta: false, ...more }); return took; },
    wheel: to => on['zoom-changed']({}, to) };
  zoomKeys(p as never, mine);
  return p;
};
let main: Page, chat: Page;
beforeEach(() => { h.state.zoom = 1; h.saved = h.pushed = 0; h.main = main = page(); h.chats = [chat = page()]; });

test('Ctrl + and Ctrl − go by steps, Ctrl 0 back to 100%: the Teams page and the chats\' windows alike, kept', () => {
  expect(main.key('Equal')).toBe(true);
  expect([main.at, chat.at, h.state.zoom, h.saved, h.pushed]).toEqual([1.1, 1.1, 1.1, 1, 1]); // pushed: the header is measured anew
  chat.key('NumpadAdd');
  expect([main.at, chat.at]).toEqual([1.25, 1.25]);
  main.key('Minus'); main.key('NumpadSubtract'); main.key('Minus');
  expect(main.at).toBe(0.9);
  main.key('Digit0');
  expect([main.at, h.state.zoom]).toEqual([1, 1]);
});
test('«+» typed with Shift is Ctrl + too; with Alt, without Ctrl, a key let go, another key: Teams\' own', () => {
  expect(main.key('Equal', { shift: true })).toBe(true);
  expect(main.at).toBe(1.1);
  expect([main.key('Digit0', { shift: true }), main.key('Equal', { alt: true }), main.key('Equal', { control: false }), main.key('Equal', { type: 'keyUp' }), main.key('KeyN')]).toEqual([false, false, false, false, false]);
  expect(main.at).toBe(1.1);
});
test('Ctrl and Ins of the number pad with NumLock off copies, as everywhere', () => {
  main.key('Equal');
  expect([main.key('Numpad0', { key: 'Insert' }), main.at, main.key('Numpad0'), main.at]).toEqual([false, 1.1, true, 1]);
});
// Taken 10 s after a load, the header's picture and the call's crop were of the old zoom until the next one
test('what is measured of Teams for a call is measured again, once the zoom is chosen', () => {
  vi.useFakeTimers();
  main.key('Equal'); main.key('Equal'); vi.advanceTimersByTime(900);
  expect(h.looks).toBe(0);
  vi.advanceTimersByTime(200); vi.useRealTimers();
  expect(h.looks).toBe(2);
});
test('Ctrl and the wheel; no further than half and double', () => {
  main.wheel('in');
  expect(main.at).toBe(1.1);
  for (let i = 0; i < 20; i++) main.wheel('in');
  expect(main.at).toBe(2);
  for (let i = 0; i < 20; i++) main.wheel('out');
  expect(main.at).toBe(0.5);
  h.saved = 0; main.wheel('out');
  expect(h.saved).toBe(0); // nothing changed
});
test('a page that is not Teams\' own any more (a call\'s window) leaves its keys and wheel alone', () => {
  const call = page(() => false);
  expect(call.key('Equal')).toBe(false);
  call.wheel('in');
  expect(h.state.zoom).toBe(1);
});
