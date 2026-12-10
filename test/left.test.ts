// The chat in sight before a call: Teams' page has left it for the call stage by the time the call window comes
// (calls.ts popOutCall), so the last one seen in the last 2 minutes stands in (seen: 15 calls, "the chat before it not
// found" every time). The page's script runs here on a small fake document.
import { expect, test, vi } from 'vitest';
import { attach, leftOff, leftBefore, watchChats, keepLeft } from '../src/teams';

let header: string | null = 'chat-header-19:abc@thread.v2', covered = false; // covered: Soroka's "on watch" over the chat
let changed: (() => void) | undefined; // the page's MutationObserver
let onMessage: ((e: unknown, method: string, params: { name: string; payload: string }) => void) | undefined;
Object.assign(globalThis, {
  window: globalThis,
  MutationObserver: class { constructor(cb: () => void) { changed = cb; } observe() {} disconnect() {} },
  document: {
    body: {},
    documentElement: { hasAttribute: () => covered },
    querySelector: (s: string) => (s.startsWith('[id^="chat-header-"]') ? (header ? { id: header } : null) : null),
    querySelectorAll: () => [],
  },
});
// a page's undefined may come back as null (Chromium's value conversion): the code must not tell them apart
attach({ getURL: () => 'https://teams.cloud.microsoft/', executeJavaScript: async (code: string) => (0, eval)(code) ?? null,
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

// Under the "on watch" cover the user is in no chat (nothing to go back to), whatever was seen before it came back
test('under the "on watch" cover there is nothing to go back to', async () => {
  header = 'chat-header-19:c@thread.v2';
  await leftOff();
  covered = true;
  expect(await leftOff()).toBeUndefined();
  expect(leftBefore(Date.now())).toBeUndefined();
  covered = false;
});

// A chat Soroka opens for its own work (reading, sending: teamsWindow.ts inChat) is not where the user was
test("a chat Soroka opens for its own work is not taken for the user's", async () => {
  header = 'chat-header-19:a@thread.v2';
  await leftOff();
  await keepLeft(async () => {
    header = 'chat-header-19:x@thread.v2';
    await leftOff();
    expect(leftBefore(Date.now() + 121_000)).toEqual({ id: '19:a@thread.v2' }); // a long read on screen: still the user's
  });
  expect(leftBefore(Date.now())).toEqual({ id: '19:a@thread.v2' });
});
