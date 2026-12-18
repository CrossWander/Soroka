// teams.backTo against a stand-in of Teams' message list: put at the message, Teams may still move it (2026-12-18, recorded: the
// top message of the user's place went under the edge, pictures below it loaded after the move), so it is looked at again.
import { beforeEach, expect, test } from 'vitest';
import { attach, backTo } from '../src/teams';

let shift = 0;
const vp = { scrollTop: 0, scrollHeight: 5000, clientHeight: 700, getBoundingClientRect: () => ({ top: 100 }),
  querySelector: (s: string) => (s === '[data-mid="M"]' ? msg : null) };
const msg = { getBoundingClientRect: () => ({ top: 500 - vp.scrollTop + shift }) };
const doc = {
  querySelector: (s: string) => (s === '[data-tid="message-pane-list-viewport"]' ? vp : s.startsWith('[id^="chat-header-"]') ? { id: 'chat-header-P' } : null),
  querySelectorAll: (s: string) => (s.startsWith('[id^="chat-header-"]') ? [{ id: 'chat-header-P' }] : []),
};
attach({ getURL: () => 'https://teams.cloud.microsoft/', executeJavaScript: async (code: string) => (0, eval)(code),
  debugger: { isAttached: () => true } } as never);
Object.assign(globalThis, { document: doc, CSS: { escape: (s: string) => s } });
beforeEach(() => { shift = 0; vp.scrollTop = 0; });

test('the message stays where the user had it, though Teams moved the list after the first put', async () => {
  const moved: number[] = [];
  setTimeout(() => { shift = -100; }, 50); // pictures below it loaded: all above them went up
  expect(await backTo({ id: 'P', spot: { mid: 'M', at: 40 } }, () => false, px => moved.push(px))).toBe(true);
  await new Promise(r => setTimeout(r, 60)); // past Teams' move, however soon it said done
  expect(msg.getBoundingClientRect().top - 100).toBe(40);
  expect(moved).toEqual([-100]);
});

test('a message already held in place is put once', async () => {
  const moved: number[] = [];
  await backTo({ id: 'P', spot: { mid: 'M', at: 40 } }, () => false, px => moved.push(px));
  expect([msg.getBoundingClientRect().top - 100, moved]).toEqual([40, []]);
});
