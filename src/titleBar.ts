// The title bar: Teams' own header with Soroka's ▤ ⚙ in it, or Soroka's strip (web/strip/) without it; Soroka's buttons in
// the Teams page and their actions, by click or hotkey.
import { nativeTheme } from 'electron';
import * as teamsUi from './teamsUi';
import { log, forLog, handle, settings } from './base';
import { t } from './i18n';
import { aiReady, explainAi } from './aiuse';
import { pickAgent } from './agentuse';
import { suggestHere, improveHere } from './drafts';
import { netShown } from './network';
import { hhmm } from './schedule';
import type { NetView } from './shared/windows';
import { teamsWin, teamsPage, summaryHere } from './teamsWindow';
import { status, refresh } from './pageLoad';
import { panelPages, panelTab, panelView, panelGoing, settingsView, settingsCover, layout, badgeNow, closePanel, showDrafts, showNotices, showSettings, closeSettings } from './panel';
import { mailUnread } from './notices';
import { mailOn } from './accounts';
import { quickUp, quickHead } from './quickView';
import { callOn, showCall } from './calls';
import { sharing } from './ownShare';
import { zoom } from './zoom';

// One bar: once Teams' header is found (bar), it is the window's title bar — the Teams page, the panel and the settings start at
// the top, and Windows draws — ☐ ✕ over its right end in its colours. Without it (the sign-in page, Teams loading, an error,
// a header Teams has changed) Soroka's strip, 32 px as Windows' own, is the title bar and the rest sits under it.
export const STRIP = 32;
let bar: teamsUi.Bar | null = null;
export let raised: teamsUi.Bar | null = null; // the bar the Teams page is up to the top with (onBar)
let controls = 138; // the width of Windows' — ☐ ✕ in DIP, as web/strip/ measures it: 3 × 46 until then
export const top = () => (raised ? 0 : quickHead()?.height ?? STRIP); // the quick view's Teams' header: the strip as tall
// the top of the panel and the guide when they start at the top: a band that moves the window, clear of Windows' buttons
const frame = () => ({ top: raised?.height ?? 0, right: raised ? controls : 0 });
const sendFrame = () => { for (const v of [...Object.values(panelPages), settingsView]) v?.webContents.send('frame', frame()); };
export const below = (top: number) => { const [width, height] = teamsWin.getContentSize(); return { x: 0, y: top, width, height: height - top }; };
// the caption buttons' colours follow what is under them: Teams' header, or the strip's colours (the strip, and the band of the
// panel and the guide, which take the window's right end when open)
export const overlay = () => { const head = raised ?? quickHead(); return { height: head?.height ?? STRIP, ...(head && !panelView && !panelGoing && !settingsCover ? { color: head.bg, symbolColor: head.fg }
  : nativeTheme.shouldUseDarkColors ? { color: '#1f1f1f', symbolColor: '#ffffff' } : { color: '#ebebeb', symbolColor: '#242424' }) }; };
let lastOverlay = '';
export function caption() {
  const o = overlay(), json = JSON.stringify(o);
  if (json !== lastOverlay) { lastOverlay = json; teamsWin.setTitleBarOverlay(o); }
}
// Teams' header found or gone (teamsUi.watchUi; a page load starts without it).
// Found: the strip drops its drag area first (stripState covered) and says so (strip:covered); only then the Teams page covers
// it. A covered page is not drawn, its drag area is not updated, and Windows still asks it: the old one took every click on
// Teams' header for a drag (seen live 2026-11-23). Gone: the Teams page moves down first, and the strip, in view, gets its own back.
// While the quick view is up (quickView.ts) the header found mid-load waits: the strip over the view is the title bar, with
// the view's chip and the call's time and its drag area; up once the view goes (quickGone).
let coverTimer: NodeJS.Timeout | undefined, afterRaise: (() => void) | undefined;
function raise() {
  clearTimeout(coverTimer);
  if (!quickUp() || !bar) raised = bar; // down any time: a header gone (a load, the page a call left) never stays over the view
  layout();
  sendFrame();
  const then = afterRaise; afterRaise = undefined; then?.();
}
export function onBar(b: teamsUi.Bar | null) {
  if (JSON.stringify(b) === JSON.stringify(bar)) return;
  log(`teams bar: ${b ? `${b.height}px` : 'none'}`);
  bar = b;
  if (b && !raised) { clearTimeout(coverTimer); coverTimer = setTimeout(raise, 1000); } // the strip never answered: cover it anyway
  else raise(); // gone, or new colours of the one up
  pushStrip();
}
handle('strip:covered', () => { if (bar && !raised && !quickUp()) raise(); });
// then: once Teams' page is up at the window's top, where the view's rail, list and chat sit: the view fades into it then
// (recorded 2026-12-18: faded before, Teams' page was 32 px lower under it); without Teams' header, at once
export function quickGone(then?: () => void) {
  pushStrip(); // covered: the strip hides itself and says so (strip:covered)
  if (bar && !raised) { afterRaise = then; clearTimeout(coverTimer); coverTimer = setTimeout(raise, 1000); } // as onBar: the strip never answered
  else then?.();
}
handle('frame:get', frame);
handle('strip:controls', (_e, width: unknown) => {
  const w = Math.round(Number(width));
  if (!(w > 0 && w < 400) || w === controls) return;
  controls = w;
  log(`controls: ${controls}`);
  pushPage();
  sendFrame();
});
const activity: string[] = []; // a list, not a set: two runs with the same label each have their own entry
// covered: Teams' header is the title bar — the strip, under the Teams page, must not keep its drag area: Windows asks the
// window's own page too, and its header took every click on Teams' header for a drag (seen live 2026-11-23)
const replies = () => !!panelTab && panelTab !== 'notices'; // ▤'s own: the replies, or the summary beside them
const mail = () => (mailOn() ? { unread: mailUnread(), open: panelTab === 'notices' } : null); // ✉; no mail connected: none
const stripState = () => ({ badge: badgeNow(), mail: mail(), busy: activity.at(-1) ?? '', note: status === 'ready' ? '' : t(`teams.${status}`), net: netView(),
  active: teamsWin?.isFocused() ?? true, panel: replies(), settings: !!settingsView, covered: !!bar && !quickUp(), quick: quickUp(), call: callOn(), share: sharing(), head: quickHead() });
// the network where the strip and Teams' header show it (network.ts netShown): after 10 s without it, with its minutes
function netView(): NetView {
  const { kind, since } = netShown();
  if (kind === 'back') return { text: t('net.back'), tip: t('net.backTip'), back: true };
  if (kind !== 'off') return null;
  const min = Math.floor((Date.now() - since) / 60_000);
  return { text: min ? t('net.offFor', { n: min }) : t('net.off'), tip: t('net.offTip', { time: hhmm(new Date(since)) }), back: false };
}
export const pushStrip = () => { if (teamsWin && !teamsWin.isDestroyed()) teamsWin.webContents.send('strip', stripState()); pushPage(); };
// Soroka's buttons in the Teams page (teamsUi.watchUi): their state goes in whenever it changes
const running = new Set<teamsUi.UiAct>(); // the buttons' actions going on: a second click (or hotkey) starts nothing
function once(name: teamsUi.UiAct, fn: () => Promise<unknown>) {
  if (running.has(name)) return;
  running.add(name); pushPage();
  void fn().catch(e => log(`${name}:`, forLog(e))).finally(() => { running.delete(name); pushPage(); });
}
// the call's pill, ticking in the page; red while the user shares, with the share's own time (ownShare.ts)
const callPill = () => {
  const share = sharing();
  return !callOn() ? null : share ? { since: share.since, label: t(share.paused ? 'sharing.pillPaused' : 'sharing.pill'), tip: t('call.pillTip'), share: share.paused ? 'paused' as const : 'on' as const } : { since: callOn(), label: t('call.pill'), tip: t('call.pillTip') };
};
const pageUi = (): teamsUi.PageUi => ({ chips: { suggest: t('strip.suggest'), improve: t('strip.improve'), summary: t('strip.summary'),
  tips: { suggest: t('strip.suggestTip'), improve: t('strip.improveTip'), summary: t('strip.summaryTip') }, empty: t('strip.improveEmpty'),
  ai: !settings.aiOff && aiReady(), running: [...running] }, // no AI (turned off, or none ready): only the summary, without AI
  bar: { badge: badgeNow(), mail: mail(), busy: activity.at(-1) ?? '', net: netView(), panel: replies(), settings: !!settingsView,
    call: callPill(),
    controls, window: teamsWin.getContentSize()[0], zoom: zoom(), // the page works out what of its header is under Windows' buttons
    tips: { drafts: t('strip.draftsTip'), mail: t('strip.mailTip'), settings: t('strip.settingsTip') } },
  post: !settings.aiOff && pickAgent() ? { label: t('card.agent'), tip: t('post.tip') } : null }); // «↗» as on the cards
let lastUi = ''; // what the page has: '' after a load, when its watcher is new
export function pushPage() {
  const json = JSON.stringify(pageUi());
  if (status !== 'ready' || json === lastUi) return;
  lastUi = json;
  teamsUi.showUi(JSON.parse(json)).catch(() => { lastUi = ''; });
}
// a page load: its watcher is new and has none of it
export const freshPage = () => { lastUi = ''; pushPage(); };
export async function working<T>(what: string, fn: () => Promise<T>) {
  activity.push(what); pushStrip();
  try { return await fn(); } finally { activity.splice(activity.indexOf(what), 1); pushStrip(); }
}
// ▤ and ✉: each opens its own page of the panel and closes it again; from the settings, which lie over the panel, always opens
function panelButton(up: boolean, show: () => void) {
  if (settingsView) { closeSettings(); show(); } else if (up) closePanel(); else show();
}
export const ACTIONS: Record<string, () => void> = {
  suggest: () => (aiReady() ? once('suggest', suggestHere) : explainAi()), // the hotkey works even when the button is hidden
  summary: () => once('summary', summaryHere),
  improve: () => (aiReady() ? once('improve', improveHere) : explainAi()),
  drafts: () => panelButton(replies(), showDrafts), // ▤ in the title bar
  mail: () => panelButton(panelTab === 'notices', showNotices), // ✉ beside it
  refresh: () => refresh(), // F5 (pageLoad.ts refresh); read when pressed, as the two modules import each other
  settings: () => (settingsView ? closeSettings() : showSettings()), // ⚙ in the title bar, like ▤
  closeSettings: () => closeSettings(), // a press elsewhere in Teams' header while they are open
  call: () => showCall(), // the call's pill in the title bar
};
const HOTKEYS: Record<string, string> = { 'Ctrl+Shift+KeyS': 'summary', 'Ctrl+Shift+KeyR': 'suggest', 'Ctrl+Shift+KeyI': 'improve', F5: 'refresh' }; // Ctrl+Shift+E is Teams' screen sharing
// by physical key (code), so the hotkeys work in any keyboard layout
export function hotkey(e: Electron.Event, i: Electron.Input) {
  const name = i.type === 'keyDown' && HOTKEYS[`${i.control || i.meta ? 'Ctrl+' : ''}${i.alt ? 'Alt+' : ''}${i.shift ? 'Shift+' : ''}${i.code}`];
  if (name) { e.preventDefault(); if (!i.isAutoRepeat) ACTIONS[name](); } // a held key: once
}
handle('strip:get', stripState);
handle('strip:act', (_e, name: string) => { teamsPage.focus(); ACTIONS[name]?.(); });
