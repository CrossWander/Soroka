// The tray: Soroka's icon with its badge and tooltip, what its panel shows and does (trayPanel.ts), and the quiet hour started and ended there.
import { app, Menu, Tray } from 'electron';
import { handle, log, logged, state, saveState, settings, pending, image } from './base';
import { t } from './i18n';
import { signInAsked, signIn } from './signin';
import { recent } from './toast';
import { showSummary } from './summary';
import { tick } from './watcher';
import { netShown } from './network';
import { aiReady, mode } from './aiuse';
import { quietState, hhmm } from './schedule';
import { callWin, othersOff, othersVideo } from './calls';
import { showTeams, windowInUse, currentChat, teamsHung } from './teamsWindow';
import { status } from './pageLoad';
import { showDrafts, showSettings } from './panel';
import { pushStrip, ACTIONS } from './titleBar';
import { openPanel, closePanel, panelUp, sendPanel } from './trayPanel';
import { ownStatus, readStatus, pickStatus } from './teamsStatus';
import { pickedByHand } from './presence';
import { STATUSES, type StatusPick } from './shared/status';
import type { TrayAct, TrayView } from './shared/windows';

let tray: Tray;
// where the icon is on screen: the call window's motion goes out of it and back into it (callMotion.ts); none before it is made
export const trayBounds = () => (tray && !tray.isDestroyed() ? tray.getBounds() : null);
let lastTray = '';
// Soroka's quiet in the tray: the tooltip says till when (the later end of the hour and the quiet hours); the panel's tile starts an hour,
// or ends the one that runs. Each has its own action: a stale «end» pressed after the hour ran out ends nothing, and starts none.
let lastQuiet = '';
function quietLook() {
  const { till, hour } = quietState(new Date(), state.quietUntil, settings.quietFrom, settings.quietTo);
  return { hour: hour ? hhmm(new Date(state.quietUntil)) : '', tip: till ? t('tray.quietTill', { time: hhmm(till) }) : '' };
}
function startQuietHour() {
  state.quietUntil = Date.now() + 60 * 60_000;
  saveState();
  log('quiet hour: till', hhmm(new Date(state.quietUntil)));
  refreshTray();
}
// What waited comes now, in one card (watcher.ts remind) — unless the quiet hours still run: then at their end
function endQuietHour() {
  if (state.quietUntil > Date.now()) log('quiet hour: off'); // a stale click on an hour already over: nothing was on
  state.quietUntil = 0;
  saveState();
  refreshTray();
  void tick();
}
const headLine = () => (netShown().kind === 'off' ? t('net.off') : signInAsked ? t('signin.title') : t(`teams.${status}`));
export function refreshTray() {
  if (!tray) return;
  const count = pending().length;
  const head = headLine();
  // like Teams: a red badge with the number of messages waiting for an answer; "!" when sign-in is needed
  const look = { grey: status === 'starting' || status === 'login', offline: netShown().kind === 'off', badge: status === 'login' || signInAsked ? '!' : count ? (count > 9 ? '9+' : String(count)) : undefined };
  if (JSON.stringify(look) !== lastTray) { lastTray = JSON.stringify(look); tray.setImage(image(16, look)); }
  const hush = quietLook(); lastQuiet = JSON.stringify(hush);
  tray.setToolTip(`Soroka · ${head}${count ? t('tray.waiting', { n: count }) : ''}${hush.tip}`);
  if (process.platform === 'linux') tray.setContextMenu(plainMenu()); // no event of a right click there
  if (panelUp()) sendPanel(view());
  pushStrip();
}

// ---------- the panel ----------
const plainMenu = () => Menu.buildFromTemplate([{ label: t('tray.open'), click: showTeams }, { label: t('tray.settings'), click: () => showSettings() }, { label: t('tray.quit'), click: () => app.quit() }]);
const view = (): TrayView => {
  const { hour, tip } = quietLook();
  return { head: headLine(), mode: t(aiReady() ? `mode.${mode()}` : 'mode.noAi') + (tip === t('tray.quietTill', { time: hour }) ? '' : tip), // the quiet hours' end, not said by the hour's tile; what the cards do: "at once" with only AIs with tools ready only notifies (2026-12-16)
    alerts: [...(signInAsked ? [{ act: 'signIn' as const, label: t('tray.signIn') }] : teamsHung() ? [{ act: 'reload' as const, label: t('tray.reload') }] : []),
      ...(callWin ? [{ act: 'others' as const, label: t(othersOff ? 'others.back' : 'others.off') }] : [])],
    count: pending().length, quiet: hour, ready: status === 'ready', status: ownStatus,
    recent: recent.map(r => ({ at: r.at, time: hhmm(new Date(r.at)), title: r.title, open: !!r.click })) }; // a toast missed is still here
};
const ACTS: Record<TrayAct, () => unknown> = {
  open: () => showTeams(), signIn: () => signIn(), others: () => othersVideo(!othersOff, 'the tray'), drafts: () => showDrafts(true), quiet: startQuietHour, quietOff: endQuietHour,
  summary: async () => { const c = windowInUse() ? await currentChat() : undefined; return showSummary(c?.id, undefined, undefined, c?.title); },
  nest: () => showSummary('#'), settings: () => showSettings(), guide: () => showSettings('guide'), reload: () => ACTIONS.refresh(), // F5 in the window
  quit: () => app.quit(), close: () => {},
};
// the action first: the window it opens takes the place of the panel, not of the program behind it
handle('tray:act', logged('tray', async (_e, what: TrayAct) => {
  if (!Object.hasOwn(ACTS, what)) return;
  const done = ACTS[what]();
  if (what !== 'quiet' && what !== 'quietOff') closePanel(what); // those are seen in it
  await done;
}));
handle('tray:recent', logged('tray', async (_e, at: number) => { const done = recent.find(r => r.at === at)?.click?.(); closePanel('a notification'); await done; }));
handle('tray:get', () => view());
let again: NodeJS.Timeout | undefined;
const lookAgain = async () => { if (status !== 'ready') return; await readStatus(); if (panelUp()) sendPanel(view()); };
handle('tray:status', async (_e, pick: StatusPick) => {
  if (pick !== 'reset' && !STATUSES.includes(pick)) return;
  await pickStatus(pick);
  pickedByHand();
  if (panelUp()) sendPanel(view());
  clearTimeout(again); again = setTimeout(() => void lookAgain(), 2000); // after a reset Teams' servers say it a moment later
});
const showTray = (icon: Electron.Rectangle | null) => { openPanel(icon, () => tray.popUpContextMenu(plainMenu())); void lookAgain(); };
export function startTray() {
  tray = new Tray(image(16, { grey: true }));
  tray.on('click', showTeams);
  tray.on('right-click', (_e, icon) => showTray(icon));
  // the hour's end, the quiet hours' start and end: from the start, also while Teams has not loaded (a sign-in may hold it)
  setInterval(() => { if (JSON.stringify(quietLook()) !== lastQuiet) refreshTray(); }, 60_000);
}
