import { expect, test } from 'vitest';
import { start, observe, wake, settled, catchUp, caughtUp, fromHint } from '../src/netState';

// The network as Soroka sees it (network.ts): offline, settling for 30 s after it comes back or a wake, then settled;
// a catch-up after a wake or an outage over 2 min, once.
test('offline is not settled, and back online settles after 30 s', () => {
  const off = observe(start(true, 0), false, 10_000);
  expect(settled(off, 10_000)).toBe(false);
  const on = observe(off, true, 20_000);
  expect(settled(on, 49_999)).toBe(false);
  expect(settled(on, 50_000)).toBe(true);
});

test('a wake settles again even when online', () => {
  const n = start(true, 0);
  expect(settled(n, 40_000)).toBe(true);
  const woke = wake(n, 40_000);
  expect(settled(woke, 69_999)).toBe(false);
  expect(settled(woke, 70_000)).toBe(true);
});

test('a long outage catches up once', () => {
  const on = observe(observe(start(true, 0), false, 0), true, 150_000);
  expect(on.lostFor).toBe(150_000);
  expect(catchUp(on, 170_000)).toBe(false);
  expect(catchUp(on, 180_000)).toBe(true);
  expect(catchUp(caughtUp(on), 200_000)).toBe(false);
});

test('a blink is no outage', () => {
  const on = observe(observe(start(true, 0), false, 0), true, 5_000);
  expect(settled(on, 35_000)).toBe(true);
  expect(catchUp(on, 60_000)).toBe(false);
});

test('a blink right after a long outage still catches up', () => {
  let n = observe(observe(start(true, 0), false, 0), true, 150_000);
  n = observe(observe(n, false, 160_000), true, 165_000);
  expect(catchUp(n, 195_000)).toBe(true);
});

test('a wake catches up', () => {
  expect(catchUp(wake(start(true, 0), 100), 30_100)).toBe(true);
});

test('a start offline catches up once the network has settled, as a wake does', () => {
  const on = observe(start(false, 0), true, 10_000);
  expect(catchUp(on, 39_999)).toBe(false);
  expect(catchUp(on, 40_000)).toBe(true);
});

test('a start online is settled at once, with nothing to catch up', () => {
  expect(settled(start(true, 1_000_000), 1_000_000)).toBe(true);
  expect(catchUp(start(true, 1_000_000), 1_000_000)).toBe(false);
});

// Windows' connectivity hint (NLA): 0 unknown, 1 none, 2 local only, 3 internet, 4 constrained internet, 5 hidden
test('Windows says whether there is internet; unknown and hidden say nothing', () => {
  expect([0, 1, 2, 3, 4, 5].map(fromHint)).toEqual([undefined, false, false, true, true, undefined]);
});

test('observe without a change keeps the state', () => {
  const n = start(true, 0);
  expect(observe(n, n.online, 999)).toBe(n);
});
