// The chat in sight before a call: Teams' page has left it for the call stage by the time the call window comes
// (calls.ts popOutCall), so the last one seen in the last 2 minutes stands in (seen: 15 calls, "the chat before it not
// found" every time). The page's script runs here on a small fake document.
import { expect, test, vi } from 'vitest';
import { attach, leftOff, leftBefore, watchChats } from '../src/teams';

let header: string | null = 'chat-header-19:abc@thread.v2';
let changed: (() => void) | undefined; // the page's MutationObserver
let onMessage: ((e: unknown, method: string, params: { name: string; payload: string }) => void) | undefined;
Object.assign(globalThis, {
  window: globalThis,
  MutationObserver: class { constructor(cb: () => void) { changed = cb; } observe() {} disconnect() {} },
  document: {
    body: {},
    documentElement: { hasAttribute: () => false },
    querySelector: (s: string) => (s.startsWith('[id^="chat-header-"]') ? (header ? { id: header } : null) : null),
    querySelectorAll: () => [],
  },
});
attach({ getURL: () => 'https://teams.cloud.microsoft/', executeJavaScript: async (code: string) => (0, eval)(code),
  debugger: { isAttached: () => true, attach() {}, listenerCount: () => (onMessage ? 1 : 0), on: (_: string, fn: typeof onMessage) => { onMessage = fn; },
    sendCommand: async (method: string, p: { name: string }) => { // a DevTools binding: the page calls it, the app hears it
      if (method === 'Runtime.addBinding') Object.assign(globalThis, { [p.name]: (payload: string) => onMessage?.({}, 'Runtime.bindingCalled', { name: p.name, payload }) });
    } } } as never);

test('the chat seen last stands in once the page has left it, for 2 minutes', async () => {
  expect(await leftOff()).toEqual({ id: '19:abc@thread.v2' });
  header = null; // the call stage
  expect(await leftOff()).toBeUndefined();
  expect(leftBefore(Date.now())).toEqual({ id: '19:abc@thread.v2' });
  expect(leftBefore(Date.now() + 121_000)).toBeUndefined();
});

// The watcher looks every 30 s; a call made from a chat the user opened since must not lead back to the one seen at that look
test('a chat opened between two looks is the one a call goes back to', async () => {
  header = 'chat-header-19:c@thread.v2';
  await leftOff(); // the watcher's look: chat C
  await watchChats(() => {});
  header = 'chat-header-19:a@thread.v2'; // the user opens chat A, Teams redraws the page
  changed!();
  await vi.waitFor(() => expect(leftBefore(Date.now())).toEqual({ id: '19:a@thread.v2' }), { timeout: 2000 });
});
