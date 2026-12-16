// The chat list is Teams' tree of chats, not any tree: the Teams app's channels have one too. Seen 2026-12-08/13/15: Soroka
// started with Teams on its Teams app (or the list not filled yet) and the self-check said "list MISSING" — a red card. The
// page's script runs here on a small fake document.
import { expect, test, vi } from 'vitest';
import { attach, selfCheck, showChats } from '../src/teams';

const CHAT_APP = '[data-tid="86fcd49b-61a2-4701-b771-54728cd291fb"]';
let view: 'teams' | 'chat' = 'teams', renamed = false; // renamed: Teams' chat items under another name
const chatItem = { getAttribute: (a: string) => (a === 'data-fui-tree-item-value' ? 'oneOnOne|19:a@unq.gbl.spaces' : 'chat-list-item_19:a') };
const button = { scrollIntoView() {}, getBoundingClientRect: () => ({ x: 0, y: 0, width: 40, height: 40 }) };
const all = (s: string): unknown[] => (s.startsWith('[role="treeitem"][data-item-type="chat"]') ? (view === 'chat' && !renamed ? [chatItem] : [])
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

// Teams renamed its chat items: Chat pressed, the list never came. That is no view the check cannot read: it says MISSING
// (review of Q66: a "–" hid that every reply would fail)
test('the chat list not coming after Chat was pressed: the self-check says missing', async () => {
  view = 'teams'; renamed = true;
  vi.useFakeTimers();
  const shown = showChats().catch(e => e);
  await vi.advanceTimersByTimeAsync(11_000);
  vi.useRealTimers();
  expect(String(await shown)).toContain('did not open');
  expect((await selfCheck()).list).toBe(false);
  renamed = false;
});
