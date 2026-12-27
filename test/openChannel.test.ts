// The channel open in Teams' page (teams.watchChats): its id is a prop of the header's title in React's tree. The list's
// selected item, where it was looked for, never had it (the log, 2026-12-17 to 2026-12-24): the channel the user was reading
// brought cards all the same.
import { afterEach, expect, test, vi } from 'vitest';
import * as teams from '../src/teams';

type Fiber = { memoizedProps: object; return: Fiber | null; child: Fiber | null; sibling: Fiber | null; alternate: Fiber | null; stateNode?: { current: Fiber } };
const fiber = (memoizedProps: object, parent: Fiber | null): Fiber => ({ memoizedProps, return: parent, child: null, sibling: null, alternate: null });
// root > (a list beside) > the header with its channel > the title's element
const tree = (channelId?: string) => {
  const root = fiber({}, null), list = fiber({ channelId: '19:listed@thread.tacv2' }, root), header = fiber(channelId ? { channelId } : {}, root), title = fiber({}, header);
  root.child = list; list.sibling = header; header.child = title;
  return { root, all: [root, list, header, title], title };
};
let titleFiber: Fiber | null = null, changed = () => {};
Object.assign(globalThis, { window: globalThis, MutationObserver: class { constructor(fn: () => void) { changed = fn; } observe() {} disconnect() {} },
  document: { body: {}, querySelectorAll: () => [], querySelector: (s: string) => (s === '[data-tid="channelTitle-text"]' && titleFiber ? { __reactFiber$x: titleFiber } : null) } });
const told: string[] = [];
(globalThis as any).tbChannelShown = (id: string) => told.push(id);
let message: (e: unknown, method: string, params: object) => void = () => {};
teams.attach({ getURL: () => 'https://teams.cloud.microsoft/', executeJavaScript: async (code: string) => (0, eval)(code),
  debugger: { isAttached: () => true, attach() {}, on: (ev: string, fn: typeof message) => { if (ev === 'message') message = fn; }, sendCommand: async () => {} } } as never);
afterEach(() => { vi.useRealTimers(); });

test('the open channel by its header: another one in the same place, none, a header with no id', async () => {
  vi.useFakeTimers();
  await teams.watchChats(() => {});
  const look = () => { changed(); vi.advanceTimersByTime(500); };
  const a = tree('19:a@thread.tacv2');
  a.root.stateNode = { current: a.root };
  titleFiber = a.title;
  look();
  // drawn again in place: React keeps the element's first fiber, the current tree is its alternate, with the new channel
  const b = tree('19:b@thread.tacv2');
  b.root.stateNode = a.root.stateNode; b.root.stateNode.current = b.root;
  a.all.forEach((f, i) => { f.alternate = b.all[i]; b.all[i].alternate = f; });
  look();
  titleFiber = null;
  look();
  const none = tree();
  none.root.stateNode = { current: none.root };
  titleFiber = none.title;
  look();
  expect(told).toEqual(['19:a@thread.tacv2', '19:b@thread.tacv2', '', '?']);
});

// the page's new watcher starts from none and tells of nothing while no channel is open: the one before stayed «open»
test('the page loaded anew with no channel in it: the one open before is not', async () => {
  titleFiber = null;
  await teams.watchChats(() => {});
  message({}, 'Runtime.bindingCalled', { name: 'tbChannelShown', payload: '19:a@thread.tacv2' });
  expect(teams.channelInSight).toBe('19:a@thread.tacv2');
  await teams.watchChats(() => {});
  expect(teams.channelInSight).toBe('');
});
