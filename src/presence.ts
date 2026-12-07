// What Teams says of the user (settings.presence). Teams in a web page counts only input inside its own page and, 5 minutes
// without it, shows the user away even while they work in other apps. Once a minute Soroka gives the page that input:
// while the computer is in use, the way Teams desktop goes ('', the default), or always ('always'). A status the user set
// in Teams by hand wins over both: Teams keeps it until it expires. Only on the weekdays ticked (settings.presenceDays): on
// the others Soroka leaves the status to Teams.
// The status schedule (settings statusWindows, each on its own days; schedule.ts): at a window's start Soroka sets its status through Teams'
// Duration panel until the window's end, which Teams' server keeps. Once per window piece (state.statusSet); only while Teams
// shows a status of its own (Available, Away: a meeting, a call, Busy or the user's own stays); never under the user's hands;
// a piece found over 30 minutes late only once the computer is left (switched on at 08:40 in 19:00–09:00, the day does not
// start Offline). Inside a piece set (or given up on) no nudge: if setting failed, Teams' own Away rather than a fake Available.
import { app, powerMonitor } from 'electron';
import { settings, state, saveState, serial, log, errorText } from './base';
import { status, windowInUse, teamsWin } from './main';
import { nudgePresence, myStatus, setStatusUntil } from './teams';
import { statusWindow, autoStatus, statusWord, due, holdNudge, type Piece } from './schedule';
import { quiet } from './filters';
import { toast } from './toast';
import { t } from './i18n';

// Three tries a piece. A Teams menu that moved (502) is said once per Soroka version and step, out of the quiet hours (in
// them the flag stays unset: the next failure says it); a page reloading or slow only goes to the log.
const tries = new Map<string, number>();
let busy = false;
// the user's hands now: the computer left a minute, Teams' window shown, in focus
const hands = () => ({ idle: powerMonitor.getSystemIdleState(60) !== 'active', inUse: windowInUse(), focused: teamsWin.isFocused() });
async function scheduled(p: Piece) {
  if (busy || status !== 'ready' || !due(p, Date.now(), state.statusSet, hands())) return;
  busy = true;
  try {
    await serial(async () => {
      // again in the queue: a reload or a summary may have held it while the user came back or the piece ended
      if (status !== 'ready' || !due(p, Date.now(), state.statusSet, hands())) return;
      if (!autoStatus(await myStatus())) return; // the next minute looks again, to the piece's end
      state.statusSet = [...state.statusSet, p.key].slice(-6); // marked before the clicks, as the digest is
      saveState();
      await setStatusUntil(p.status, p.end);
      log(`status: ${p.status} until ${p.end.toTimeString().slice(0, 5)}`);
    });
  } catch (e) {
    const n = (tries.get(p.key) ?? 0) + 1, step = (e as { step?: string }).step;
    tries.set(p.key, n);
    log(`status: ${p.status} failed (${n}/3):`, errorText(e));
    if (n < 3) { state.statusSet = state.statusSet.filter(k => k !== p.key); saveState(); return; }
    const warned = `${app.getVersion()}|${step}`;
    if (step && state.statusWarned !== warned && !quiet()) {
      state.statusWarned = warned;
      saveState();
      toast({ title: t('toast.statusFailed'), message: t('toast.statusFailedText', { step }), tone: 'error', stay: true }); // often comes while the user is away
    }
  } finally { busy = false; }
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
  if (!settings.presenceDays.includes(now.getDay()) || holdNudge(piece, state.statusSet) || status !== 'ready'
    || (settings.presence !== 'always' && powerMonitor.getSystemIdleState(60) !== 'active')) return;
  nudgePresence().catch(() => {}); // reloading: the next minute tries again
}, 60_000);
