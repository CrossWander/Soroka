// The tray: Soroka's icon with its badge and tooltip, its menu, and the quiet hour it starts and ends.
import { app, Menu, Tray } from 'electron';
import { log, state, saveState, settings, pending, image } from './base';
import { t } from './i18n';
import { signInAsked, signIn } from './signin';
import { recent } from './toast';
import { showSummary } from './summary';
import { tick } from './watcher';
import { netShown } from './network';
import { aiReady, mode } from './aiuse';
import { quietState, hhmm } from './schedule';
import { callWin, othersOff, othersVideo } from './calls';
import { showTeams, windowInUse, currentChat } from './teamsWindow';
import { status } from './pageLoad';
import { showDrafts, showSettings } from './panel';
import { pushStrip, ACTIONS } from './titleBar';

let tray: Tray;
// where the icon is on screen: the call window's motion goes out of it and back into it (callMotion.ts); none before it is made
export const trayBounds = () => (tray && !tray.isDestroyed() ? tray.getBounds() : null);
let lastTray = '';
// Soroka's quiet in the tray: the tooltip says till when (the later end of the hour and the quiet hours); the item is
// «Тиша на годину», or «Закінчити годину тиші (до …)» while the hour runs. Each label has its own action: the menu is
// redrawn at most once a minute, and a stale «Закінчити» clicked after the hour ran out ends nothing.
let lastQuiet = '';
function quietLook() {
  const { till, hour } = quietState(new Date(), state.quietUntil, settings.quietFrom, settings.quietTo);
  return { tip: till ? t('tray.quietTill', { time: hhmm(till) }) : '', hour };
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
export function refreshTray() {
  if (!tray) return;
  const count = pending().length;
  const head = netShown().kind === 'off' ? t('net.off') : signInAsked ? t('signin.title') : t(`teams.${status}`);
  const doing = t(aiReady() ? `mode.${mode()}` : 'mode.noAi'); // what the cards do: "at once" with only AIs with tools ready only notifies (2026-12-16)
  // like Teams: a red badge with the number of messages waiting for an answer; "!" when sign-in is needed
  const look = { grey: status === 'starting' || status === 'login', offline: netShown().kind === 'off', badge: status === 'login' || signInAsked ? '!' : count ? (count > 9 ? '9+' : String(count)) : undefined };
  if (JSON.stringify(look) !== lastTray) { lastTray = JSON.stringify(look); tray.setImage(image(16, look)); }
  const hush = quietLook(); lastQuiet = JSON.stringify(hush);
  tray.setToolTip(`Soroka · ${head}${count ? t('tray.waiting', { n: count }) : ''}${hush.tip}`);
  tray.setContextMenu(Menu.buildFromTemplate([
    ...(signInAsked ? [{ label: t('tray.signIn'), click: () => signIn() }, { type: 'separator' as const }] : []),
    { label: t('tray.open'), click: showTeams },
    ...(callWin ? [{ label: t(othersOff ? 'others.back' : 'others.off'), click: () => void othersVideo(!othersOff, 'the tray') }] : []), // during a call
    { label: t('tray.drafts', { n: count }), enabled: count > 0, click: () => showDrafts(true) },
    { label: t('tray.summary'), enabled: status === 'ready', click: () => void (windowInUse() ? currentChat() : Promise.resolve(undefined)).then(c => showSummary(c?.id, undefined, undefined, c?.title)) },
    { label: t('tray.nest'), enabled: status === 'ready', click: () => showSummary('#') },
    { label: t('tray.recent'), submenu: recent.length // a toast missed is still here; "&&": a chat's "&" shown, not an underline (2026-12-16)
      ? recent.map(r => ({ label: `${new Date(r.at).toTimeString().slice(0, 5)}  ${r.title}`.slice(0, 80).replaceAll('&', '&&'), click: r.click, enabled: !!r.click }))
      : [{ label: t('tray.none'), enabled: false }] },
    hush.hour ? { label: t('tray.quietOff', { time: hhmm(new Date(state.quietUntil)) }), click: endQuietHour } : { label: t('tray.quietHour'), click: startQuietHour },
    { label: t('tray.settings'), click: () => showSettings() },
    { label: t('tray.guide'), click: () => showSettings('guide') },
    { label: t('tray.reload'), click: () => ACTIONS.refresh() }, // F5 in the window; "Soroka ▾" had it before
    { type: 'separator' },
    { label: t('tray.state', { head, mode: doing }), enabled: false },
    { label: t('tray.quit'), click: () => app.quit() },
  ]));
  pushStrip();
}
export function startTray() {
  tray = new Tray(image(16, { grey: true }));
  tray.on('click', showTeams);
  // the hour's end, the quiet hours' start and end: from the start, also while Teams has not loaded (a sign-in may hold it)
  setInterval(() => { if (JSON.stringify(quietLook()) !== lastQuiet) refreshTray(); }, 60_000);
}
