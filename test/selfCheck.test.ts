// The chat list is Teams' tree of chats, not any tree: the Teams app's channels have one too. Seen 2026-12-08/13/15: Soroka
// started with Teams on its Teams app (or the list not filled yet) and the self-check said "list MISSING" — a red card. The
// page's script runs here on a small fake document.
import { expect, test } from 'vitest';
import { attach, selfCheck, showChats } from '../src/teams';

const CHAT_APP = '[data-tid="86fcd49b-61a2-4701-b771-54728cd291fb"]';
let view: 'teams' | 'chat' = 'teams';
const chatItem = { getAttribute: (a: string) => (a === 'data-fui-tree-item-value' ? 'oneOnOne|19:a@unq.gbl.spaces' : 'chat-list-item_19:a') };
const button = { scrollIntoView() {}, getBoundingClientRect: () => ({ x: 0, y: 0, width: 40, height: 40 }) };
const all = (s: string): unknown[] => (s.startsWith('[role="treeitem"][data-item-type="chat"]') ? (view === 'chat' ? [chatItem] : [])
  : s === '[role="tree"]' || s.startsWith('[data-tid="app-bar-wrapper"]') || s === CHAT_APP ? [button] : []);
Object.assign(globalThis, { window: globalThis, document: { querySelector: (s: string) => all(s)[0] ?? null, querySelectorAll: all } });
attach({ getURL: () => 'https://teams.cloud.microsoft/', executeJavaScript: async (code: string) => (0, eval)(code) ?? null,
  debugger: { isAttached: () => true, attach() {}, sendCommand: async (method: string, p: { type?: string }) => {
    if (method === 'Input.dispatchMouseEvent' && p.type === 'mouseReleased') view = 'chat'; // the Chat button pressed
  } } } as never);

test("the Teams app's channel tree is no chat list: the self-check cannot tell, it does not say missing", async () => {
  view = 'teams';
  const check = await selfCheck();
  expect([check.list, check.ids, check.marks]).toEqual([null, null, null]);
});

test("showChats leaves the Teams app's channel tree for the chat list", async () => {
  view = 'teams';
  await showChats();
  expect(view).toBe('chat');
});
