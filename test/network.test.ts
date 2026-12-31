import { expect, test } from 'vitest';
import { start, observe, wake, settled, catchUp, caughtUp, fromHint, shown, dataAge, heard, silent } from '../src/netState';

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

// What the header, the strip and the tray say: nothing for a blink under 10 s; "no connection" after it; "connecting" while
// the network settles before a catch-up (an outage over 2 min, or a wake: Teams loads again then); nothing otherwise
test('no connection is shown after 10 s offline, not for a blink', () => {
  const off = observe(start(true, 0), false, 1000);
  expect(shown(off, 10_999)).toBe('');
  expect(shown(off, 11_000)).toBe('off');
  const blink = observe(off, true, 6000);
  expect(shown(blink, 7000)).toBe('');
});

test('connecting is shown while the network settles before a catch-up, then nothing', () => {
  const back = observe(observe(start(true, 0), false, 0), true, 150_000);
  expect(shown(back, 150_000)).toBe('back');
  expect(shown(back, 179_999)).toBe('back');
  expect(shown(back, 180_000)).toBe('');
});

test('an outage under 2 min shows nothing once the network is back: Teams catches up by itself', () => {
  const back = observe(observe(start(true, 0), false, 0), true, 80_000);
  expect(shown(back, 80_000)).toBe('');
});

test('a wake shows connecting while it settles, and a blink after a caught-up outage does not', () => {
  expect(shown(wake(start(true, 0), 100), 200)).toBe('back');
  let n = caughtUp(observe(observe(start(true, 0), false, 0), true, 150_000));
  n = observe(observe(n, false, 200_000), true, 203_000);
  expect(shown(n, 204_000)).toBe('');
});

// Windows' connectivity hint (NLA): 0 unknown, 1 none, 2 local only, 3 internet, 4 constrained internet, 5 hidden
test('Windows says whether there is internet; unknown and hidden say nothing', () => {
  expect([0, 1, 2, 3, 4, 5].map(fromHint)).toEqual([undefined, false, false, true, true, undefined]);
});

// 2026-12-31: Wi-Fi hung for 2 min, "internet" to Windows all the while: two messages came to the phone alone
test('Teams silent: after three questions running with no answer, and only once it has answered at all', () => {
  const none = { okAt: 0, misses: 0 }, miss = (a: typeof none, n: number) => Array.from({ length: n }).reduce<typeof none>(x => heard(x, false, 0), a);
  const ok = heard(none, true, 5000);
  expect([silent(miss(ok, 2)), silent(miss(ok, 3)), silent(heard(miss(ok, 3), true, 9000)), silent(miss(none, 9))]).toEqual([false, true, false, false]);
});
test('an outage that began before it was seen counts from there, is said at once and caught up however short', () => {
  const off = observe(start(true, 0), false, 60_000, 20_000);
  expect([off.since, shown(off, 60_000)]).toEqual([20_000, 'off']);
  const on = observe(off, true, 65_000);
  expect([on.lostFor, catchUp(on, 94_999), catchUp(on, 95_000)]).toEqual([45_000, false, true]);
});
test('back and answered by Teams for 10 s: settled for what reads, not for a call', () => {
  const on = observe(observe(start(true, 0), false, 0), true, 150_000);
  const at = (okAt: number, misses = 0) => [settled(on, 161_000, { okAt, misses }), catchUp(on, 161_000, { okAt, misses }), shown(on, 161_000, { okAt, misses })];
  expect([at(160_000), at(159_000), at(160_000, 1)]).toEqual([[true, true, ''], [false, false, 'back'], [false, false, 'back']]);
  expect(settled(on, 161_000)).toBe(false);
  // one answer missed later on holds the load alone, not the cards
  const late = { okAt: 170_000, misses: 1 };
  expect([settled(on, 190_000, late), catchUp(on, 190_000, late), shown(on, 190_000, late)]).toEqual([true, false, 'back']);
});

test('observe without a change keeps the state', () => {
  const n = start(true, 0);
  expect(observe(n, n.online, 999)).toBe(n);
});

// The morning card waits for the Teams page's local data to be current (summary.ts): a laptop opened in the morning has a
// page loaded the evening before and the night's messages not in it yet, till the catch-up loads it again (final review)
test('dataAge: from the load; after a wake or the network back, from then; offline or never loaded, 0', () => {
  const h = 3_600_000, n = start(true, 0);
  expect(dataAge(n, 1000, 10 * h)).toBe(10 * h - 1000);
  expect(dataAge(wake(n, 9 * h), 1000, 9 * h + 60_000)).toBe(60_000);
  expect(dataAge(observe(observe(n, false, 8 * h), true, 9 * h), 1000, 9 * h + 60_000)).toBe(60_000);
  expect(dataAge(observe(n, false, 8 * h), 1000, 10 * h)).toBe(0);
  expect(dataAge(n, 0, 10 * h)).toBe(0);
  expect(dataAge(wake(n, 9 * h), 9 * h + 30_000, 9 * h + 60_000)).toBe(30_000); // the catch-up's load after the wake counts
});
