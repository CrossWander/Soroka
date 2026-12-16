// Leaving a call in its window (teamsCalls.hangUp, from calls.ts leave): Teams' own Leave, then the call gone from the page;
// only then does the page come back as the chats page. The window's close waits for it, so a page that stopped answering (a
// hung renderer) must not hold it for ever: it counts as a call still on, and the page goes with its window.
import { afterEach, expect, test, vi } from 'vitest';
import { hangUp, LEAVE, CALL_UI } from '../src/teamsCalls';

const h = { left: 0, onScreen: 0 }; // presses on Leave; looks the call screen stays for
Object.assign(globalThis, { document: { querySelector: (s: string) =>
  (s === LEAVE ? { click: () => h.left++ } : s === CALL_UI ? (h.onScreen-- > 0 ? {} : null) : null) } });
const page = (hung = false) => ({ isDestroyed: () => false,
  executeJavaScript: (code: string) => (hung ? new Promise(() => {}) : Promise.resolve((0, eval)(code))) });
afterEach(() => { vi.useRealTimers(); h.left = h.onScreen = 0; });

test('Leave pressed, the call screen gone a moment later: the page comes back', async () => {
  vi.useFakeTimers();
  h.onScreen = 2;
  const back = hangUp(page() as never, true);
  await vi.advanceTimersByTimeAsync(1000);
  expect(await back).toBe(true);
  expect(h.left).toBe(1);
});

test('the call still on 2 s after Leave: the page goes', async () => {
  vi.useFakeTimers();
  h.onScreen = 100;
  const back = hangUp(page() as never, true);
  await vi.advanceTimersByTimeAsync(3000);
  expect(await back).toBe(false);
});

test('a page that stopped answering: given up in 5 s, the page goes', async () => {
  vi.useFakeTimers();
  let done: boolean | undefined;
  void hangUp(page(true) as never, true).then(b => { done = b; });
  await vi.advanceTimersByTimeAsync(5_100);
  expect(done).toBe(false);
});

test('while the app quits: Leave only, no wait', async () => {
  h.onScreen = 100;
  expect(await hangUp(page() as never, false)).toBe(false);
  expect(h.left).toBe(1);
});
