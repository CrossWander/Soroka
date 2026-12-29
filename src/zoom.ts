// The zoom of Teams, as in the Teams app: Ctrl + / Ctrl − / Ctrl 0, and Ctrl with the wheel. One for its page and the chats' own
// windows, kept in state.json; not for a call's window or a shared screen's, which are fitted to their places at 100% (a call gone the
// old way took the main page with it, and keeps its zoom).
import { log, state, saveState } from './base';
import { teamsPage } from './teamsWindow';
import { chatPages } from './callWindow';
import { measureCrop } from './calls';
import { keepLook } from './quickView';
import { pushPage } from './titleBar';

const STEPS = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];
const KEYS: Record<string, number> = { Equal: 1, NumpadAdd: 1, Minus: -1, NumpadSubtract: -1, Digit0: 0, Numpad0: 0 };
export const zoom = () => state.zoom;
let chosen: ReturnType<typeof setTimeout> | undefined;
function step(by: number) {
  const to = !by ? 1 : (by > 0 ? STEPS.find(s => s > state.zoom) : STEPS.findLast(s => s < state.zoom)) ?? state.zoom;
  if (to === state.zoom) return;
  state.zoom = to; saveState();
  for (const p of [teamsPage, ...chatPages()]) p.setZoomFactor(to);
  log(`zoom: ${Math.round(to * 100)}%`);
  pushPage(); // Teams' header is as tall as it is on the screen (teamsUi.watchUi)
  clearTimeout(chosen); chosen = setTimeout(() => { void measureCrop(); void keepLook(); }, 1000); // what a call takes of it, else measured after a load only (pageLoad.ts)
}
// mine: whether the page is Teams' main one or a chat's window still (a call takes either)
export function zoomKeys(page: Electron.WebContents, mine: () => boolean) {
  page.on('before-input-event', (e, i) => {
    const by = i.type === 'keyDown' && i.control && !i.alt && !i.meta && (!i.shift || i.code === 'Equal') && i.key !== 'Insert' ? KEYS[i.code] : undefined; // Shift: «+» as it is typed; Insert: the pad's 0 with NumLock off, Ctrl+Ins copies
    if (by !== undefined && mine()) { e.preventDefault(); step(by); }
  });
  page.on('zoom-changed', (_e, to) => { if (mine()) step(to === 'in' ? 1 : -1); }); // Ctrl and the wheel, where Teams does not take it itself (a shared screen)
}
