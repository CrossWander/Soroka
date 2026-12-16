// Teams' mark of a weak connection in a call (src/netPage.ts netBad), read in its page: the user's own network indicator,
// Poor (1) as well as Bad (2) since 2026-12-16 (a call lagged with Teams never saying Bad), or the receive-side alert.
import { afterEach, expect, test } from 'vitest';
import { netBad } from '../src/netPage';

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
