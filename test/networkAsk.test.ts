// Soroka's own question to Teams' server (src/network.ts): asked while Windows says there is internet, every 30 s, sooner in doubt.
import { beforeAll, expect, test, vi } from 'vitest';

const h = vi.hoisted(() => ({ windows: true, answers: true, asked: [] as [url: string, partition: string, o: RequestInit][], closed: 0, logs: [] as string[], wake: () => {} }));
vi.mock('electron', () => ({
  net: { isOnline: () => h.windows }, powerMonitor: { on: (_n: string, fn: () => void) => { h.wake = fn; } },
  session: { fromPartition: (name: string) => ({ closeAllConnections: async () => { h.closed++; },
    fetch: async (url: string, o: RequestInit) => { h.asked.push([url, name, o]); if (!h.answers) { await new Promise(r => setTimeout(r, 10_000)); throw new Error('timeout'); } return {}; } }) }, // hung: nothing till the time is out
}));
vi.mock('../src/base', () => ({ log: (...a: unknown[]) => h.logs.push(a.join(' ')), errorText: (e: Error) => e.message }));
const real = process.platform;
const n = await import('../src/network');
const seen = { change: 0, catchUp: 0, back: 0 }, sec = (s: number) => vi.advanceTimersByTimeAsync(s * 1000);
beforeAll(() => {
  Object.defineProperty(process, 'platform', { value: 'linux' }); // Windows' own hint is this computer's: Electron's word here
  vi.useFakeTimers({ now: 1_000_000_000 });
  n.onNetChange(() => { seen.change++; }); n.onCatchUp(() => { seen.catchUp++; }); n.onBack(() => { seen.back++; });
  n.startNetwork();
  return () => { vi.useRealTimers(); Object.defineProperty(process, 'platform', { value: real }); };
});

test('while Teams answers: one question in 30 s, to its host alone, with nothing of the user\'s', async () => {
  await sec(300);
  expect(h.asked.length).toBeGreaterThanOrEqual(8); expect(h.asked.length).toBeLessThanOrEqual(11);
  const [url, partition, o] = h.asked[0];
  expect([new URL(url).origin, url.includes('?'), partition.startsWith('persist:'), o.credentials]).toEqual(['https://teams.cloud.microsoft', false, false, 'omit']);
  expect([n.online(), n.netShown().kind, seen]).toEqual([true, '', { change: 0, catchUp: 0, back: 0 }]);
});
test('Wi-Fi hung, Windows none the wiser: no connection within a minute or so, from the last answer; back at the answer, the rest caught up', async () => {
  h.answers = false; const at = Date.now();
  await sec(25); expect(n.online()).toBe(true); // one or two with no answer prove nothing
  await sec(55);
  expect([n.online(), n.netShown().kind, h.closed >= 3]).toEqual([false, 'off', true]);
  expect(Math.abs(n.netShown().since - at)).toBeLessThanOrEqual(31_000);
  await sec(60); h.answers = true;
  for (let i = 0; i < 20 && !n.online(); i++) await sec(1); // the question asked before waits its time out
  expect([n.online(), n.settledNow(), n.settledNow(true), n.netShown().kind, seen.catchUp]).toEqual([true, false, false, 'back', 0]);
  await sec(20);
  expect([n.settledNow(), n.settledNow(true), n.netShown().kind, seen.catchUp, seen.back]).toEqual([false, true, '', 1, 0]);
  await sec(60); expect([seen.catchUp, n.settledNow()]).toEqual([1, true]);
});
test('a blink by Windows\' word: nothing to catch up, one look at the chats as soon as Teams has answered', async () => {
  h.windows = false; await sec(6); const asked = h.asked.length;
  expect([n.online(), n.netShown().kind]).toEqual([false, '']);
  await sec(3); expect(h.asked.length).toBe(asked); // no question with no network
  h.windows = true; await sec(21);
  expect([n.online(), seen.catchUp, seen.back]).toEqual([true, 1, 1]);
  await sec(60); expect([seen.catchUp, seen.back]).toEqual([1, 1]);
});
// 2026-12-31, tried live: Join with the Wi-Fi hung closed the card, Teams' window stayed empty, the load after it failed and the meeting was lost
test('a join asks first: the answer now, not of up to 30 s ago; none in 5 s is no', async () => {
  const ask = async () => { const at = Date.now(), a = n.answers(); await vi.waitFor(async () => { await sec(0.1); expect(await Promise.race([a, 'not yet'])).not.toBe('not yet'); }, { interval: 0, timeout: 9000 }); return [await a, Date.now() - at < 6000]; };
  expect(await ask()).toEqual([true, true]);
  h.answers = false; expect(n.online()).toBe(true);
  expect(await ask()).toEqual([false, true]);
  h.answers = true; await sec(10); expect(await ask()).toEqual([true, true]);
  h.windows = false; expect(await n.answers()).toBe(false); h.windows = true;
  await sec(60); expect([n.online(), seen.catchUp]).toEqual([true, 1]);
});
test('after a sleep the outage is not counted from before it', async () => {
  h.answers = false; vi.setSystemTime(Date.now() + 8 * 3_600_000); h.wake(); const at = Date.now();
  await sec(80);
  expect([n.online(), n.netShown().since >= at]).toEqual([false, true]);
  h.answers = true; await sec(90); expect([n.online(), seen.catchUp]).toEqual([true, 2]);
});
test('a network where the question never gets an answer: Windows\' word alone', async () => {
  vi.resetModules(); h.answers = false; h.logs = [];
  const fresh = await import('../src/network');
  fresh.startNetwork(); await sec(600);
  expect([fresh.online(), fresh.netShown().kind, fresh.settledNow(true)]).toEqual([true, '', true]);
  const at = Date.now(); expect([await fresh.answers(), Date.now() - at]).toEqual([true, 0]); // nor does a join wait for it in vain
  expect(h.logs.filter(l => /never/.test(l)).length).toBe(1);
});
