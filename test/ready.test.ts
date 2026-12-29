// When Teams' page is ready for work. Its loading screen stays over the page after the chats are drawn under it: it fades, and in
// a hidden window, where nothing is animated, it stood there 3 s more (measured 2026-12-29). Teams marks it aria-hidden as the fade begins.
import { expect, test } from 'vitest';
import { attach, ready } from '../src/teams';

let rail = true, screen: { boxes: number; hidden: string | null } | null = null;
Object.assign(globalThis, { document: { querySelector: () => (rail ? {} : null),
  getElementById: () => screen && { getClientRects: () => ({ length: screen!.boxes }), getAttribute: () => screen!.hidden } } });
attach({ getURL: () => 'https://teams.cloud.microsoft/', executeJavaScript: async (code: string) => (0, eval)(code),
  debugger: { isAttached: () => true, attach() {}, sendCommand: async () => ({}) } } as never);

test.each([
  ['the loading screen over it', true, { boxes: 1, hidden: null }, false],
  ['the loading screen fading, the chats drawn under it', true, { boxes: 1, hidden: 'true' }, true],
  ['the loading screen not drawn', true, { boxes: 0, hidden: null }, true],
  ['the loading screen gone', true, null, true],
  ['no rail yet', false, null, false],
  ['no rail yet, the loading screen fading', false, { boxes: 1, hidden: 'true' }, false],
] as const)('%s', async (_name, r, s, is) => {
  rail = r; screen = s;
  expect(await ready()).toBe(is);
});
