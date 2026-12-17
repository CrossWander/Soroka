// Teams' mark of a weak connection in a call (src/netPage.ts netBad), read in its page: the user's own network indicator,
// Poor (1) as well as Bad (2) since 2026-12-16 (a call lagged with Teams never saying Bad), or the receive-side alert.
// And Teams' own switch for others' video (incomingVideo), on the bar before 2026-12 and on its unified bar.
import { afterEach, expect, test } from 'vitest';
import { incomingVideo, netBad } from '../src/netPage';

// a stand-in for Teams' page: the indicator's element carries React's fiber with the props netBad reads
const page = (props: Record<string, unknown> | null, alert = false) => {
  const el = props ? { __reactFiber$x: { memoizedProps: props, return: null } } : null;
  (globalThis as any).document = { querySelectorAll: () => (el ? [el] : []), querySelector: () => (alert ? {} : null) };
};
afterEach(() => { delete (globalThis as any).document; });

test('netBad: Poor or Bad on the user\'s own indicator', () => {
  for (const [strength, weak] of [[0, false], [1, true], [2, true]] as const) {
    page({ isRemoteNsi: false, networkStrength: strength });
    expect(netBad(), `strength ${strength}`).toBe(weak);
  }
});

test('netBad: another\'s indicator never; the receive alert always', () => {
  page({ isRemoteNsi: true, networkStrength: 2 });
  expect(netBad()).toBe(false);
  page(null, true);
  expect(netBad()).toBe(true);
  page(null);
  expect(netBad()).toBe(false);
});

// A stand-in for the call bar: elements on screen, each with React's fiber chain (props nearest first), an id in the page
// or none, and what its click shows. Teams' unified bar (2026-12, read in its code 2026-12-17) keeps a control's id in the
// props of its control only; a menu's items are portals whose chain goes on up to the button that opened the menu.
type El = { id: string; props: Record<string, unknown>[]; opens?: () => El[]; clicks: number; open: boolean };
const bar = (els: El[]) => {
  let shown = [...els];
  const node = (e: El) => {
    let fiber: any = null;
    for (const p of [...e.props].reverse()) fiber = { memoizedProps: p, return: fiber };
    return Object.assign(e, {
      __reactFiber$x: fiber, isConnected: true, focus() {}, getClientRects: () => (shown.includes(e) ? [{}] : []),
      closest: () => ({}), getAttribute: (a: string) => (a === 'aria-expanded' ? String(e.open) : null),
      click() { e.clicks++; if (e.opens) { e.open = !e.open; shown = e.open ? [...shown, ...e.opens()] : shown; } },
    });
  };
  els.forEach(node);
  (globalThis as any).document = {
    activeElement: null,
    querySelectorAll: (sel: string) => (sel.startsWith('#') ? shown.filter(e => `#${e.id}` === sel)
      : sel.includes('aria-expanded') ? shown.filter(e => e.open) : shown).map(e => node(e)),
  };
};
const el = (id: string, ...props: Record<string, unknown>[]): El => ({ id, props, clicks: 0, open: false });

test('incomingVideo: on the unified bar it finds More, View and the switch by their controls\' props and turns video off', async () => {
  const more = { id: 'callingButtons-showMoreBtn', itemType: 'MoreButton' };
  const view = { id: 'view-mode-button', rendererType: 'MenuItem' };
  const toggle = el('', { role: 'menuitem' }, { id: 'incoming-video-button', rendererType: 'MenuItem', uiStatus: 'off' }, { isIncomingVideoOn: true }, view, more);
  const viewItem = el('', view, more);
  viewItem.opens = () => [toggle];
  const moreButton = el('', more);
  moreButton.opens = () => [viewItem];
  bar([moreButton]);
  expect(await incomingVideo('off')).toBe('off');
  expect(toggle.clicks).toBe(1);
  expect([moreButton.open, viewItem.open], 'the menus it opened are closed again').toEqual([false, false]);
});

test('incomingVideo: the switch by its id in the page, its state only in the menu item renderer\'s uiStatus (2026-12-17\'s meeting)', async () => {
  // the renderer's props: uiStatus 'off' while others' video is on; View's own item above it is 'open'
  const toggle = el('incoming-video-button', { role: 'menuitem' }, { uiStatus: 'off', kind: 'menuitem' }, { uiStatus: 'open', kind: 'menuitem' });
  const view = el('view-mode-button');
  view.opens = () => [toggle];
  bar([view]);
  expect(await incomingVideo('off')).toBe('off');
  expect(toggle.clicks).toBe(1);
});

test('incomingVideo: the bar before 2026-12, by the ids in the page: already as wanted, nothing clicked', async () => {
  const toggle = el('incoming-video-button', { isIncomingVideoOn: false });
  bar([toggle]);
  expect(await incomingVideo('off')).toBe('already');
  expect(toggle.clicks).toBe(0);
});

test('incomingVideo: not found says where it stopped and what the bar holds, for the log', async () => {
  const moreButton = el('', { id: 'callingButtons-showMoreBtn', itemType: 'MoreButton' });
  moreButton.opens = () => [el('', { id: 'share-button', rendererType: 'MenuItem' })];
  bar([el('', { 'data-x': 1 }, { id: 'microphone-button', itemType: 'MicrophoneButton' }), moreButton]);
  const r = await incomingVideo('off');
  expect(r).toMatch(/^missing view: /);
  expect(r).toContain('callingButtons-showMoreBtn');
  expect(r).toContain('share-button');
}, 5000);
