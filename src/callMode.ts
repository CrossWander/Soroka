// Teams' own window for a call (its "multi window experience", as Teams desktop has it): turned on in the Teams page by two of
// its settings, set before its scripts run and taken out of its storage once it has started. Then a call asks for a window of
// its own by window.open (callWindow.ts), and the chats stay where they are.
// ponytail: two inner settings of Teams', promised by nobody: settled() reads whether they hold, and calls.ts popOutCall is the
// way without them.
import { ipcMain } from 'electron';
import { log, settings } from './base';
import { run, sleep } from './teams';
import { withServices, operation } from './teamsClient';
import { teamsPage } from './teamsWindow';

const MULTI = 'MultiWindowExperience';
// both are needed: with the first alone the call stayed in the page (tried 2026-12-29)
const OURS = { calling: { simplifiedCallingWindowingMode: MULTI }, host: { isNewContextSupportEnabled: true } };
type Values = Record<string, Record<string, unknown>>;

// Runs in the page before its own scripts (teamsPreload.ts), and again to take ours out. Teams keeps temporary settings of its
// own under the same key, so ours go in beside them. Picture-in-picture goes from this page in both modes: with it there Teams
// puts a call joined from a group chat into a window of the browser's (its enablePopoutWebCallMonitor, 2026-12-29), its hang-up
// button too, which Soroka refuses; without it Teams shows its plate over the chat (teamsCalls.callBack). The call's own
// window has a page of its own and keeps it: its video needs it.
const START = ({ on, ours }: { on: boolean; ours: Values }) => {
  if (!/(^|\.)teams\.(cloud\.microsoft|microsoft\.com|live\.com)$/.test(location.hostname)) return;
  const KEY = 'tmp.settings', object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
  try { delete (window as { documentPictureInPicture?: unknown }).documentPictureInPicture; } catch { /* it stays */ }
  try {
    const was = localStorage.getItem(KEY);
    let kept: unknown;
    try { kept = JSON.parse(was ?? ''); } catch { /* none, or broken */ }
    if (!on && !object(kept)) return;
    const all = object(kept) ? kept : {};
    for (const [name, values] of Object.entries(ours)) {
      const own = all[name], section = object(own) ? own : {};
      for (const [k, v] of Object.entries(values)) if (on) section[k] = v; else if (section[k] === v) delete section[k];
      if (Object.keys(section).length) all[name] = section; else if (object(own)) delete all[name];
    }
    if (Object.keys(all).length) localStorage.setItem(KEY, JSON.stringify(all)); else localStorage.removeItem(KEY);
  } catch { /* no storage: Teams starts as it does */ }
};

let misses = 0, started: boolean | undefined, holds = false; // started: the mode the present page was started with
// A call Teams has and asked no window for (calls.ts expectCall), or one it did
export const missed = () => { misses++; };
export const came = () => { misses = 0; };
// for the next load: two such calls in a row turn it off until Soroka starts again, one slow start does not
export const modeOn = () => !!settings.teamsCallWindow && misses < 2;
export const modeHolds = () => holds; // this page: as it was started, till settled() has looked
export const windowsLetIn = () => !!started; // this page asks for windows, whatever the setting says since

// The main Teams page only: a page of Teams' in another window has ours neither put in nor taken out
ipcMain.on('teams:start', e => {
  if (e.sender !== teamsPage) { e.returnValue = ''; return; }
  holds = started = modeOn();
  e.returnValue = `(${START})(${JSON.stringify({ on: started, ours: OURS })})`;
});

// After each load (pageLoad.ts watch): once Teams has started, ours are taken out of its storage, and whether it took them is
// read from its settings and its own answer. True: the page was started with another mode than the one wanted now.
let look = 0;
export async function settled(): Promise<boolean> {
  const mine = ++look, page = teamsPage;
  let why = !settings.teamsCallWindow ? 'the setting' : misses > 1 ? 'two calls in a row had no window' : 'the page was started without it';
  if (started) {
    let found: [set?: string, has?: string] | null = null;
    for (const end = Date.now() + 30_000; mine === look && !found && Date.now() < end;) {
      found = await run(withServices(async (query, { client, core }) => (client && core
        ? [core.get('calling')?.simplifiedCallingWindowingMode, (await client.query({ query, fetchPolicy: 'no-cache' })).data.windowingMode] : null)),
      operation('query', 'TbWindowing', 'windowingMode', {}, []), page).catch(() => null);
      if (!found) await sleep(500);
    }
    if (mine !== look) return false; // loaded again meanwhile: its own look
    await run(START, { on: false, ours: OURS }, page).catch(() => {});
    // not said: as it was started, not half in it (this page asks for windows either way); a call with none has its way (calls.ts)
    if (!found) { log('call window: mode on, Teams did not say in 30 s'); return started !== modeOn(); }
    holds = found[0] === MULTI && found[1] === MULTI;
    why = `Teams has ${found[1] ?? '?'}, set ${found[0] ?? '?'}`;
  }
  log(`call window: mode ${holds ? 'on' : `off: ${why}`}`);
  return started !== undefined && started !== modeOn();
}
