// Leaving a call in its window (teamsCalls.hangUp, from calls.ts leave): Teams' own Leave, then the call gone from the page;
// only then does the page come back as the chats page. The window's close waits for it, so a page that stopped answering (a
// hung renderer) must not hold it for ever: it counts as a call still on, and the page goes with its window.
import { afterEach, expect, test, vi } from 'vitest';
import { hangUp, LEAVE, CALL_UI } from '../src/teamsCalls';

const h = { left: 0, onScreen: 0, asks: false, open: false, buttons: ['stay', 'leave'], answers: [] as string[] }; // presses on Leave; looks the call screen stays for; Teams' question while the user shares, and the buttons pressed in it
Object.assign(globalThis, { document: {
  querySelector: (s: string) => (s === LEAVE ? { click: () => h.left++ } : s === CALL_UI ? (h.onScreen-- > 0 ? {} : null) : null),
  querySelectorAll: (s: string) => (s === '[data-tid="hangup-button-popover"] button' && h.asks && (h.left || h.open) ? h.buttons.map(b => ({ click: () => { h.answers.push(b); h.asks = false; h.onScreen = 0; } })) : []) } });
const page = (hung = false) => ({ isDestroyed: () => false,
  executeJavaScript: (code: string) => (hung ? new Promise(() => {}) : Promise.resolve((0, eval)(code))) });
afterEach(() => { vi.useRealTimers(); h.left = h.onScreen = 0; h.asks = h.open = false; h.buttons = ['stay', 'leave']; h.answers = []; });

test('Leave pressed, the call screen gone a moment later: the page comes back', async () => {
  vi.useFakeTimers();
  h.onScreen = 2;
  const back = hangUp(page() as never, true);
  await vi.advanceTimersByTimeAsync(1000);
  expect(await back).toBe(true);
  expect(h.left).toBe(1);
});

test('Teams asks first while the user shares: answered with its Leave, once', async () => {
  vi.useFakeTimers();
  Object.assign(h, { onScreen: 100, asks: true });
  const back = hangUp(page() as never, true);
  await vi.advanceTimersByTimeAsync(3000);
  expect(await back).toBe(true);
  expect(h.answers).toEqual(['leave']);
});

test('the question is there already, by the user\'s own press in Teams: answered, not pressed away', async () => {
  vi.useFakeTimers();
  Object.assign(h, { onScreen: 100, asks: true, open: true });
  const back = hangUp(page() as never, true);
  await vi.advanceTimersByTimeAsync(3000);
  expect([await back, h.left, h.answers]).toEqual([true, 0, ['leave']]);
});

test('another question, with more to choose from (the meeting ended for all, it may be): left to the user', async () => {
  vi.useFakeTimers();
  Object.assign(h, { onScreen: 100, asks: true, buttons: ['stay', 'leave', 'end for all'] });
  const back = hangUp(page() as never, true);
  await vi.advanceTimersByTimeAsync(3000);
  expect([await back, h.answers]).toEqual([false, []]);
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
