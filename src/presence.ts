// What Teams says of the user (settings.presence). Teams in a web page counts only input inside its own page and, 5 minutes
// without it, shows the user away even while they work in other apps. Once a minute Soroka gives the page that input:
// while the computer is in use, the way Teams desktop goes ('', the default), or always ('always'). A status the user set
// in Teams by hand wins over both: Teams keeps it until it expires. Only on the weekdays ticked (settings.presenceDays): on
// the others Soroka leaves the status to Teams.
// The status schedule (settings statusWindows, each on its own calendar days; schedule.ts): the window piece in force by the
// computer's clock, however late, is set through Teams' Duration panel until its end at the nearest half hour, which Teams'
// server keeps. Once per window piece (state.statusSet); only while Teams shows a status of its own (Available, Away: a
// meeting, a call, Busy or the user's own stays); never under the user's hands. Inside a piece set (or given up on) no
// nudge: if setting failed, Teams' own Away rather than a fake Available.
import { app, powerMonitor } from 'electron';
import { settings, state, saveState, serial, log, errorText } from './base';
import { windowInUse, teamsWin } from './teamsWindow';
import { status } from './pageLoad';
import { nudgePresence, myStatus, setStatusUntil } from './teams';
import { statusWindow, autoStatus, statusWord, due, holdNudge, slotEnd, hhmm, type Piece } from './schedule';
import { quiet } from './filters';
import { toast } from './toast';
import { t } from './i18n';

// Three tries a piece. A Teams menu that moved (502) is said once per Soroka version and step, out of the quiet hours (one
// met in them is said at their end); a page reloading or slow only goes to the log. A status Teams could not say costs no try.
const tries = new Map<string, number>();
let theirs = ''; // the piece whose rest the user took by a pick in the tray's panel
let busy = false, unsaid = ''; // unsaid: a moved menu's step met in the quiet hours
function warn(step: string) {
  const warned = `${app.getVersion()}|${step}`;
  if (state.statusWarned === warned) return;
  unsaid = quiet() ? step : '';
  if (unsaid) return;
  state.statusWarned = warned;
  saveState();
  toast({ title: t('toast.statusFailed'), message: t('toast.statusFailedText'), tone: 'error', stay: true }); // often comes while the user is away
}
// the user's hands now: the computer left a minute, Teams' window shown, in focus
const hands = () => ({ idle: powerMonitor.getSystemIdleState(60) !== 'active', inUse: windowInUse(), focused: teamsWin.isFocused() });
async function scheduled(p: Piece) {
  if (busy || status !== 'ready' || !due(p, Date.now(), state.statusSet, hands())) return;
  busy = true;
  try {
    await serial(async () => {
      // again in the queue: a reload or a summary may have held it while the user came back or the piece ended
      if (status !== 'ready' || !due(p, Date.now(), state.statusSet, hands())) return;
      const shows = await myStatus().catch(() => null); // reloading: the next minute looks again, to the piece's end
      if (shows === null || !autoStatus(shows)) return;
      state.statusSet = [...state.statusSet, p.key].slice(-6); // marked before the clicks, as the digest is
      saveState();
      const end = slotEnd(p.end);
      await setStatusUntil(p.status, end);
      log(`status: ${p.status} until ${hhmm(end)}`);
    });
  } catch (e) {
    const n = (tries.get(p.key) ?? 0) + 1, step = (e as { step?: string }).step;
    tries.set(p.key, n);
    log(`status: ${p.status} failed (${n}/3):`, errorText(e));
    if (n < 3) { state.statusSet = state.statusSet.filter(k => k !== p.key); saveState(); return; }
    if (step) warn(step);
  } finally { busy = false; }
}

// The user picked a status, or its reset, in the tray's panel (tray.ts): the schedule leaves the rest of this piece to them, and Soroka
// keeps them available in it as at any other time
export function pickedByHand() {
  const p = statusWindow(settings.statusWindows, new Date());
  if (!p) return;
  theirs = p.key;
  if (state.statusSet.includes(p.key)) return;
  state.statusSet = [...state.statusSet, p.key].slice(-6);
  saveState();
}

// What Teams shows, in the log at the start and at every change, and the computer's sleep: who set a status, and when
// Soroka could not have (a status nobody remembers setting, seen 2026-12-07)
let shown = '';
void app.whenReady().then(() => { // powerMonitor only once the app is ready
  powerMonitor.on('suspend', () => log('computer: asleep'));
  powerMonitor.on('resume', () => log('computer: awake'));
});
setInterval(() => {
  const now = new Date(), piece = statusWindow(settings.statusWindows, now);
  if (status === 'ready') void myStatus().then(statusWord).then(w => { if (w !== shown) { shown = w; log(`teams status: ${w || '?'}`); } }, () => {});
  if (piece) void scheduled(piece);
  if (unsaid) warn(unsaid);
  if (!settings.presenceDays.includes(now.getDay()) || (piece?.key !== theirs && holdNudge(piece, state.statusSet, now.getTime())) || status !== 'ready'
    || (settings.presence !== 'always' && powerMonitor.getSystemIdleState(60) !== 'active')) return;
  nudgePresence().catch(() => {}); // reloading: the next minute tries again
}, 60_000);
