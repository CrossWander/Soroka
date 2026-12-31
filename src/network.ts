// The network, as Windows reports it (its connectivity hint, every 5 s) and as Teams' server answers (ask), and the computer's wakes. Soroka leaves
// the Teams page alone till it has settled (netState.ts), and catches up once after a wake or a long outage (pageLoad.ts).
// 2026-12-08: a reload 12 s after a wake, while Wi-Fi came back, left Teams' open chat without new messages.
import { net, powerMonitor, session } from 'electron';
import { log, errorText } from './base';
import * as ns from './netState';

let state = ns.start(true, Date.now()), asked: ns.Asked = { okAt: 0, misses: 0 };
const changed: Array<() => void> = [], catchUps: Array<() => void> = [], backs: Array<() => void> = [];
const call = (fns: Array<() => void>) => fns.forEach(fn => { try { fn(); } catch (e) { log('network:', errorText(e)); } });

export const online = () => state.online;
// soon: for what only reads or loads the page, Teams' answers will do (netState.settled); a call waits the whole 30 s
export const settledNow = (soon = false) => ns.settled(state, Date.now(), soon ? asked : undefined);
export const dataAge = (loadedAt: number) => ns.dataAge(state, loadedAt, Date.now());
// what to show (netState.shown) and since when; onNetChange hooks hear it change, and each minute of an outage shown
export const netShown = () => ({ kind: ns.shown(state, Date.now(), asked), since: state.since });
export const onNetChange = (fn: () => void) => { changed.push(fn); };
export const onCatchUp = (fn: () => void) => { catchUps.push(fn); };
export const onBack = (fn: () => void) => { backs.push(fn); }; // settled after a blink, with nothing to catch up

// Windows' own verdict first: Electron's net.isOnline stays true while any adapter is up, and Npcap's loopback adapter kept
// it true through Wi-Fi off (2026-12-08, sampled once a second: the hint went none in 1 s, isOnline never moved)
let hint: ((h: { level?: number }) => number) | null | undefined;
function connected() {
  if (process.platform === 'win32' && hint !== null) try {
    hint ??= (() => { // Windows 10 2004 and later; before it, the catch below and net.isOnline
      const koffi = require('koffi') as typeof import('koffi');
      koffi.struct('NL_HINT', { level: 'int', cost: 'int', approaching: 'uint8', over: 'uint8', roaming: 'uint8' });
      return koffi.load('iphlpapi.dll').func('uint32 __stdcall GetNetworkConnectivityHint(_Out_ NL_HINT *hint)');
    })();
    const h: { level?: number } = {};
    const says = hint(h) === 0 ? ns.fromHint(h.level ?? 0) : undefined;
    if (says !== undefined) return says;
  } catch (e) { hint = null; log('network: no hint from Windows:', errorText(e)); }
  return net.isOnline();
}

// Whether Teams' server answers at all: a small file of its own site, in a session in memory with no cookies. Every 30 s; every 5 s
// in doubt and just back. A miss closes the connection: one hung with the Wi-Fi would fail the next question too.
let askAt = 0, asking: Promise<void> | undefined;
const ask = () => asking ??= question().finally(() => { asking = undefined; askAt = Date.now() + (asked.misses || !ns.settled(state, Date.now(), asked) ? 5_000 : 30_000); });
async function question() {
  const ses = session.fromPartition('reach');
  const why = await ses.fetch('https://teams.cloud.microsoft/robots.txt', { cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(10_000) }).then(() => '', e => errorText(e) || 'no answer');
  asked = ns.heard(asked, !why, Date.now());
  if (why) {
    if (asked.misses <= 3) log(`network: Teams' server did not answer, ${asked.misses} running (${why})${asked.misses === 3 && !asked.okAt ? '; it never has: Windows\' word alone' : ''}`);
    await ses.closeAllConnections();
  }
}
// Asked at a join (calls.ts, linkHandler.ts): whether Teams' server answers now, 5 s at most. Where it never has, Windows' word alone
export async function answers() {
  if (!connected()) return false;
  if (!asked.okAt && asked.misses) return true;
  const since = Date.now();
  await Promise.race([ask().catch(e => log('network:', errorText(e))), new Promise(r => setTimeout(r, 5_000))]);
  return !asked.okAt || asked.okAt >= since;
}

function look() {
  const now = Date.now(), windows = connected(), silent = ns.silent(asked);
  const next = ns.observe(state, windows && !silent, now, asked.misses && asked.okAt ? Math.max(asked.okAt, state.since) : now);
  const flipped = next !== state;
  if (flipped) log(next.online ? `network: on after ${Math.round((now - state.since) / 1000)} s` : `network: off${windows ? `, Teams silent for ${Math.round((now - next.since) / 1000)} s, though Windows says there is internet` : ''}`);
  state = next;
  if (windows && now >= askAt) void ask().catch(e => log('network:', errorText(e)));
  const calm = ns.settled(state, now, asked), back = calm && !wasCalm;
  wasCalm = calm;
  if (ns.catchUp(state, now, asked)) { state = ns.caughtUp(state); call(catchUps); } else if (back) call(backs);
  const kind = ns.shown(state, now, asked), seen = kind === 'off' ? `off ${Math.floor((now - state.since) / 60_000)}` : kind;
  if (flipped || seen !== lastSeen) { lastSeen = seen; call(changed); }
}
let lastSeen = '', wasCalm = true;

export function startNetwork() {
  state = ns.start(connected(), Date.now());
  if (!state.online) log('network: off');
  setInterval(look, 5000);
  powerMonitor.on('resume', () => { state = ns.wake(state, Date.now()); });
}
