// Teams' banner «You're in the meeting on another device. Join on this one?» in the main window while Soroka's call window
// has the call (teamsCalls.dropTransferBanner): the main window's Teams counts the call window's as another device. Its own
// ✕ closes it; the banner's Join (a second join, or the call moved out of the call window) and other banners stay.
import { expect, test } from 'vitest';
import { dropTransferBanner } from '../src/teamsCalls';

type Btn = { clicks: number };
// an element with React's fiber chain, props nearest first
const fibered = <T extends object>(o: T, ...props: Record<string, unknown>[]) => {
  let fiber: any = null;
  for (const p of [...props].reverse()) fiber = { memoizedProps: p, return: fiber };
  return Object.assign(o, { __reactFiber$x: fiber });
};
const button = (props: Record<string, unknown>) => fibered({ clicks: 0, click() { this.clicks++; } }, { type: 'button' }, props);
const banner = (scenario: string) => {
  const join = button({ appearance: 'secondary', children: 'Join' }), close = button({ appearance: 'transparent', icon: {}, 'aria-label': 'Close' });
  const el = fibered({ querySelectorAll: (s: string) => (s === 'button' ? [join, close] : []) }, { 'data-tid': 'banner-notification-id' },
    { intent: 'info' }, { banner: { bannerId: 'b1', bannerScenario: scenario, intentLevel: 'Live' } });
  return { el, join, close };
};
const page = { getURL: () => 'https://teams.microsoft.com/v2/', executeJavaScript: (code: string) => Promise.resolve((0, eval)(code)) };
const on = (...els: object[]) => Object.assign(globalThis, { document: { querySelectorAll: (s: string) => (s === '[data-tid="banner-notification-id"]' ? els : []) } });

test('dropTransferBanner: closes the «join on this device» banner with its own ✕; its Join and other banners stay', async () => {
  const transfer = banner('EndpointTransfer'), other = banner('license_unchanged_banner');
  on(other.el, transfer.el);
  expect(await dropTransferBanner(page as never)).toBe(true);
  const clicks = (b: { join: Btn; close: Btn }) => [b.join.clicks, b.close.clicks];
  expect(clicks(transfer)).toEqual([0, 1]);
  expect(clicks(other)).toEqual([0, 0]);
  on(other.el);
  expect(await dropTransferBanner(page as never)).toBe(false);
});
