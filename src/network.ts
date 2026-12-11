// The network, as Windows reports it (its connectivity hint, every 5 s; no address is asked), and the computer's wakes. Soroka leaves
// the Teams page alone till it has settled (netState.ts), and catches up once after a wake or a long outage (pageLoad.ts).
// 2026-12-08: a reload 12 s after a wake, while Wi-Fi came back, left Teams' open chat without new messages.
import { net, powerMonitor } from 'electron';
import { log, errorText } from './base';
import * as ns from './netState';

let state = ns.start(true, Date.now());
const changed: Array<() => void> = [], catchUps: Array<() => void> = [];
const call = (fns: Array<() => void>) => fns.forEach(fn => { try { fn(); } catch (e) { log('network:', errorText(e)); } });

export const online = () => state.online;
export const settledNow = () => ns.settled(state, Date.now());
export const dataAge = (loadedAt: number) => ns.dataAge(state, loadedAt, Date.now());
// what to show (netState.shown) and since when; onNetChange hooks hear it change, and each minute of an outage shown
export const netShown = () => ({ kind: ns.shown(state, Date.now()), since: state.since });
export const onNetChange = (fn: () => void) => { changed.push(fn); };
export const onCatchUp = (fn: () => void) => { catchUps.push(fn); };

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

function look() {
  const now = Date.now(), next = ns.observe(state, connected(), now);
  const flipped = next !== state;
  if (flipped) log(next.online ? `network: on after ${Math.round((now - state.since) / 1000)} s` : 'network: off');
  state = next;
  if (ns.catchUp(state, now)) { state = ns.caughtUp(state); call(catchUps); }
  const kind = ns.shown(state, now), seen = kind === 'off' ? `off ${Math.floor((now - state.since) / 60_000)}` : kind;
  if (flipped || seen !== lastSeen) { lastSeen = seen; call(changed); }
}
let lastSeen = '';

export function startNetwork() {
  state = ns.start(connected(), Date.now());
  if (!state.online) log('network: off');
  setInterval(look, 5000);
  powerMonitor.on('resume', () => { state = ns.wake(state, Date.now()); });
}
