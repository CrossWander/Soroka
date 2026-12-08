// The network, as Windows reports it (net.isOnline, every 5 s; no address is asked), and the computer's wakes. Soroka leaves
// the Teams page alone till it has settled (netState.ts), and catches up once after a wake or a long outage (main.ts).
// 2026-12-08: a reload 12 s after a wake, while Wi-Fi came back, left Teams' open chat without new messages.
import { net, powerMonitor } from 'electron';
import { log, errorText } from './base';
import * as ns from './netState';

let state = ns.start(true, Date.now());
const changed: Array<() => void> = [], catchUps: Array<() => void> = [];
const call = (fns: Array<() => void>) => fns.forEach(fn => { try { fn(); } catch (e) { log('network:', errorText(e)); } });

export const online = () => state.online;
export const settledNow = () => ns.settled(state, Date.now());
export const onNetChange = (fn: () => void) => { changed.push(fn); };
export const onCatchUp = (fn: () => void) => { catchUps.push(fn); };

function look() {
  const now = Date.now(), next = ns.observe(state, net.isOnline(), now);
  if (next !== state) {
    log(next.online ? `network: on after ${Math.round((now - state.since) / 1000)} s` : 'network: off');
    state = next;
    call(changed);
  }
  if (ns.catchUp(state, now)) { state = ns.caughtUp(state); call(catchUps); }
}

export function startNetwork() {
  state = ns.start(net.isOnline(), Date.now());
  if (!state.online) log('network: off');
  setInterval(look, 5000);
  powerMonitor.on('resume', () => { state = ns.wake(state, Date.now()); });
}
