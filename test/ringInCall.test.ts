// A second call ringing during a call: Teams shows it in the call window's page, the chats page waiting unloaded meanwhile
// (calls.ts popOutCall). The card's button is pressed where the ring is; pressed in the chats page it failed, and the card's
// fallback loaded the second Teams.
import { expect, test } from 'vitest';
import { attach } from '../src/teams';
import { ringClick } from '../src/teamsCalls';

const attrs = new Set<string>();
const button = { scrollIntoView() {}, closest: () => null, getBoundingClientRect: () => ({ x: 10, y: 20, width: 40, height: 20 }) };
Object.assign(globalThis, { document: {
  documentElement: { setAttribute: (a: string) => attrs.add(a), removeAttribute: (a: string) => attrs.delete(a) },
  querySelectorAll: (s: string) => (s.startsWith('[data-tb-ring="0"]') ? [button] : []),
} });
const page = (url: string, sent: string[]) => ({ getURL: () => url, executeJavaScript: async (code: string) => (0, eval)(code),
  debugger: { isAttached: () => true, attach() {}, sendCommand: async (m: string, p: { type: string }) => { sent.push(`${m} ${p.type}`); } } });
const chats: string[] = [], call: string[] = [];
attach(page('', chats) as never); // the chats page a call leaves unloaded

test('a ring answered during a call is pressed in the call window\'s page', async () => {
  await ringClick(0, page('https://teams.cloud.microsoft/v2/', call) as never);
  expect(call).toEqual(['mouseMoved', 'mousePressed', 'mouseReleased'].map(t => `Input.dispatchMouseEvent ${t}`));
  expect(chats).toEqual([]);
  expect(attrs.size).toBe(0); // Teams' own toasts hidden again
});
