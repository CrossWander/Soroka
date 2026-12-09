// Soroka: tray app that keeps Teams web in a hidden window, tells the user about personal messages and @mentions,
// suggests replies and chat summaries with the AI of the user's own subscription (Claude Code, Codex, Gemini… on this
// computer), and sends only what the user approves.
import { app, BrowserWindow, Menu, Tray, WebContentsView, clipboard, nativeTheme, net, session, shell, systemPreferences } from 'electron';
import os from 'node:os';
import * as teams from './teams';
import * as teamsUi from './teamsUi';
import * as teamsCalls from './teamsCalls';
import * as store from './store';
import { recentChats } from './storeMap';
import { validate } from './shared/settings';
import { pickPicture, magpiePicture } from './icon';
import * as ai from './ai';
import * as agents from './agents';
import { t } from './i18n';
import * as i18n from './i18n';
import { built, log, writeJson, errorText, handle, logged, firstRun, state, saveState, pending, serial, settings, lowMemory, preload, image, APP_ICON, APP_ICON_URL, type Settings, type Msg } from './base';
import { badge } from './badge';
import { signInAsked, onSignIn, signIn } from './signin';
import { jiraLinks } from './jira';
import { startApi } from './api';
import { toast, toastWin, recent } from './toast';
import { ring, onRing, onCall } from './calls';
import { teamsSession, flushSession } from './session';
import { pageMB, trimRam, memoryBack } from './memory';
import { models, usable, modelFor, aiInfo, aiReady, mode, refreshAi, explainAi, handoff, checkModels, learnStyle } from './aiuse';
import { showSummary, summaryRuns, windowSummary, NONE, windowRequest, askFrom } from './summary';
import { quickReplies, suggestHere, improveHere } from './drafts';
import { tick, startTimer, fromTeamsToast } from './watcher';
import { online, startNetwork, onNetChange, onCatchUp, netShown } from './network';
import type { NetView } from './shared/windows';
import { quietState, hhmm } from './schedule';
import './update';
import './guide';
import './agentuse';
import './presence';

// ---------- settings & state ----------
// What only the main process can check: the models the AIs ready offer, the agents found here (shared/settings.ts validate).
const CONTEXT = { models: usable, agents: () => agents.detectAgents().map(a => a.id) };

export function updateSettings(input: Record<string, unknown>) {
  const next: Record<string, unknown> = { ...settings };
  for (const [key, value] of Object.entries(input)) {
    if (!validate(key, value, CONTEXT)) throw Object.assign(new Error(key === 'jiraUrl' ? t('err.jiraUrl') : t('err.badSetting', { key })), { status: 400 });
    next[key] = value;
  }
  const old = { ...settings };
  Object.assign(settings, next);
  writeJson('settings.json', settings);
  if (settings.autostart !== old.autostart) applyAutostart();
  if (settings.theme !== old.theme) void applyTheme();
  if (settings.aiOff !== old.aiOff) void refreshAi();
  if (settings.officeMenu !== old.officeMenu) void applyOfficeMenu();
  if (settings.jiraUrl !== old.jiraUrl) { // the chats' links, and the panel's cards, which read the address when they open
    if (status === 'ready') void jiraLinks().catch(e => log('jira links:', errorText(e)));
    for (const page of Object.values(panelPages)) page.webContents.reload();
  }
  if (settings.language !== old.language) { // every page of the app's own redraws in the new language; web pages (Outlook, Jira) keep what is typed in them
    i18n.setLang(settings.language as i18n.Lang);
    for (const w of BrowserWindow.getAllWindows()) if (w !== toastWin && w.webContents.getURL().startsWith('file:')) w.webContents.reload();
    settingsView?.webContents.reload(); // layers, not windows
    for (const page of Object.values(panelPages)) page.webContents.reload();
    void applyTeamsLanguage();
  }
  refreshTray();
  return settings;
}
// The user picked a theme: the app's windows switch at once; Teams does when its own theme is "as the operating system".
// If it does not, the app sets that in Teams (Settings → Appearance) once — only on the user's pick, never by itself.
async function applyTheme() {
  nativeTheme.themeSource = (settings.theme || 'system') as 'system' | 'light' | 'dark';
  if (status !== 'ready') return;
  await new Promise(r => setTimeout(r, 1500)); // Teams redraws within a moment
  if (await teams.themeFollowed().catch(() => true)) return;
  log('Teams theme does not follow the system: setting it');
  await serial(() => teams.followSystemTheme()).catch(e => log('theme:', errorText(e)));
}
// The user picked the app's language: Teams takes it too (its Settings → Language), once, on that pick. Set otherwise in
// Teams itself later, it stays as the user set it there.
async function applyTeamsLanguage() {
  if (status !== 'ready') return;
  const locale = i18n.current().locale;
  // Teams reloads its page in the new language: connected again at once, in the queue, not when the timer finds it gone
  await serial(async () => {
    if (!(await teams.setLanguage(locale))) return;
    log(`Teams language: ${locale}`);
    await new Promise(r => { teamsPage.once('did-navigate', r); setTimeout(r, 15_000); }); // Teams saves it, then reloads itself: not cut short
    await connect(false);
  })
    .catch(e => log('teams language:', errorText(e)));
}
const applyAutostart = () => app.setLoginItemSettings({
  openAtLogin: settings.autostart,
  ...(app.isPackaged ? {} : { path: process.execPath, args: [app.getAppPath()] }), // dev run: electron.exe <project>
});

// ---------- windows & tray ----------
export let teamsWin: BrowserWindow; // its own page is the strip; Teams is the view below it
export let teamsPage: Electron.WebContents;
// the panel on the right of the Teams page: its tabs' pages (web/drafts, web/summary), one on screen at a time
type Tab = 'drafts' | 'summary';
const panelPages: Partial<Record<Tab, WebContentsView>> = {};
export let panelTab: Tab | null = null; // null: the panel is closed
let panelView: WebContentsView | null = null; // the tab's page on screen: it comes once it has loaded (openPanel)
let panelGoing: WebContentsView | null = null; // the closed panel's page while it slides off
export let settingsView: WebContentsView | null = null; // the settings: a layer over the Teams page, as in Teams
let settingsCover = false; // the settings, faded in, are under Windows' buttons: these take their colours
let tray: Tray;
export let status: 'starting' | 'login' | 'ready' | 'call' = 'starting'; // call: the chats page waits unloaded (chatsAway)
export let quitting = false;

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
  state.quietUntil = 0;
  saveState();
  log('quiet hour: off');
  refreshTray();
  void tick();
}
export function refreshTray() {
  if (!tray) return;
  const count = pending().length;
  const head = netShown().kind === 'off' ? t('net.off') : signInAsked ? t('signin.title') : t(`teams.${status}`);
  const doing = t(aiReady() ? `mode.${settings.wakeMode}` : 'mode.noAi');
  // like Teams: a red badge with the number of messages waiting for an answer; "!" when sign-in is needed
  const look = { grey: status === 'starting' || status === 'login', offline: netShown().kind === 'off', badge: status === 'login' || signInAsked ? '!' : count ? (count > 9 ? '9+' : String(count)) : undefined };
  if (JSON.stringify(look) !== lastTray) { lastTray = JSON.stringify(look); tray.setImage(image(16, look)); }
  const hush = quietLook(); lastQuiet = JSON.stringify(hush);
  tray.setToolTip(`Soroka · ${head}${count ? t('tray.waiting', { n: count }) : ''}${hush.tip}`);
  tray.setContextMenu(Menu.buildFromTemplate([
    ...(signInAsked ? [{ label: t('tray.signIn'), click: () => signIn() }, { type: 'separator' as const }] : []),
    { label: t('tray.open'), click: showTeams },
    { label: t('tray.drafts', { n: count }), enabled: count > 0, click: () => showDrafts(true) },
    { label: t('tray.summary'), enabled: status === 'ready', click: () => void (windowInUse() ? currentChat() : Promise.resolve(undefined)).then(c => showSummary(c?.id)) },
    { label: t('tray.recent'), submenu: recent.length // a toast missed is still here
      ? recent.map(r => ({ label: `${new Date(r.at).toTimeString().slice(0, 5)}  ${r.title}`.slice(0, 80), click: r.click, enabled: !!r.click }))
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

// ---------- the title bar: Teams' own header with Soroka's ▤ ⚙ in it (teamsUi.watchUi), or Soroka's strip (web/strip/) ----------
// One bar: once Teams' header is found (bar), it is the window's title bar — the Teams page, the panel and the settings start at
// the top, and Windows draws — ☐ ✕ over its right end in its colours. Without it (the sign-in page, Teams loading, an error,
// a header Teams has changed) Soroka's strip, 32 px as Windows' own, is the title bar and the rest sits under it.
const STRIP = 32;
let bar: teamsUi.Bar | null = null;
let raised: teamsUi.Bar | null = null; // the bar the Teams page is up to the top with (onBar)
let controls = 138; // the width of Windows' — ☐ ✕ in DIP, as web/strip/ measures it: 3 × 46 until then
const top = () => (raised ? 0 : STRIP);
// the top of the panel and the settings when they start at the top: a band that moves the window, clear of Windows' buttons
const frame = () => ({ top: raised?.height ?? 0, right: raised ? controls : 0 });
const sendFrame = () => { for (const v of [...Object.values(panelPages), settingsView]) v?.webContents.send('frame', frame()); };
const below = (top: number) => { const [width, height] = teamsWin.getContentSize(); return { x: 0, y: top, width, height: height - top }; };
// the caption buttons' colours follow what is under them: Teams' header, or the strip's colours (the strip, and the band of the
// panel and the settings, which take the window's right end when open)
const overlay = () => ({ height: raised?.height ?? STRIP, ...(raised && !panelView && !panelGoing && !settingsCover ? { color: raised.bg, symbolColor: raised.fg }
  : nativeTheme.shouldUseDarkColors ? { color: '#1f1f1f', symbolColor: '#ffffff' } : { color: '#ebebeb', symbolColor: '#242424' }) });
let lastOverlay = '';
function caption() {
  const o = overlay(), json = JSON.stringify(o);
  if (json !== lastOverlay) { lastOverlay = json; teamsWin.setTitleBarOverlay(o); }
}
// Teams' header found or gone (teamsUi.watchUi; a page load starts without it).
// Found: the strip drops its drag area first (stripState covered) and says so (strip:covered); only then the Teams page covers
// it. A covered page is not drawn, its drag area is not updated, and Windows still asks it: the old one took every click on
// Teams' header for a drag (seen live 2026-11-23). Gone: the Teams page moves down first, and the strip, in view, gets its own back.
let coverTimer: NodeJS.Timeout | undefined;
function raise() {
  clearTimeout(coverTimer);
  raised = bar;
  layout();
  sendFrame();
}
function onBar(b: teamsUi.Bar | null) {
  if (JSON.stringify(b) === JSON.stringify(bar)) return;
  log(`teams bar: ${b ? `${b.height}px` : 'none'}`);
  bar = b;
  if (b && !raised) { clearTimeout(coverTimer); coverTimer = setTimeout(raise, 1000); } // the strip never answered: cover it anyway
  else raise(); // gone, or new colours of the one up
  pushStrip();
}
handle('strip:covered', () => { if (bar && !raised) raise(); });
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
// when "Replies" was last on screen: a result asked for after that gets the purple dot (src/badge.ts)
let panelSeenAt = Date.now();
const badgeNow = () => badge(pending(), panelTab === 'drafts' ? Infinity : panelSeenAt);
// covered: Teams' header is the title bar — the strip, under the Teams page, must not keep its drag area: Windows asks the
// window's own page too, and its header took every click on Teams' header for a drag (seen live 2026-11-23)
const stripState = () => ({ badge: badgeNow(), busy: activity.at(-1) ?? '', note: status === 'ready' ? '' : t(`teams.${status}`), net: netView(),
  active: teamsWin?.isFocused() ?? true, panel: !!panelTab, settings: !!settingsView, covered: !!bar });
// the network where the strip and Teams' header show it (network.ts netShown): after 10 s without it, with its minutes
function netView(): NetView {
  const { kind, since } = netShown();
  if (kind === 'back') return { text: t('net.back'), tip: t('net.backTip'), back: true };
  if (kind !== 'off') return null;
  const min = Math.floor((Date.now() - since) / 60_000);
  return { text: min ? t('net.offFor', { n: min }) : t('net.off'), tip: t('net.offTip', { time: hhmm(new Date(since)) }), back: false };
}
const pushStrip = () => { if (teamsWin && !teamsWin.isDestroyed()) teamsWin.webContents.send('strip', stripState()); pushPage(); };
// Soroka's buttons in the Teams page (teamsUi.watchUi): their state goes in whenever it changes
const running = new Set<teamsUi.UiAct>(); // the buttons' actions going on: a second click (or hotkey) starts nothing
function once(name: teamsUi.UiAct, fn: () => Promise<unknown>) {
  if (running.has(name)) return;
  running.add(name); pushPage();
  void fn().catch(e => log(`${name}:`, errorText(e))).finally(() => { running.delete(name); pushPage(); });
}
const pageUi = (): teamsUi.PageUi => ({ chips: { suggest: t('strip.suggest'), improve: t('strip.improve'), summary: t('strip.summary'),
  tips: { suggest: t('strip.suggestTip'), improve: t('strip.improveTip'), summary: t('strip.summaryTip') }, empty: t('strip.improveEmpty'),
  ai: !settings.aiOff && aiReady(), running: [...running] }, // no AI (turned off, or none ready): only the summary, without AI
  bar: { badge: badgeNow(), busy: activity.at(-1) ?? '', net: netView(), panel: !!panelTab, settings: !!settingsView,
    controls, window: teamsWin.getContentSize()[0], // the page works out what of its header is under Windows' buttons
    tips: { drafts: t('strip.draftsTip'), settings: t('strip.settingsTip') } } });
let lastUi = ''; // what the page has: '' after a load, when its watcher is new
function pushPage() {
  const json = JSON.stringify(pageUi());
  if (status !== 'ready' || json === lastUi) return;
  lastUi = json;
  teamsUi.showUi(JSON.parse(json)).catch(() => { lastUi = ''; });
}
export async function working<T>(what: string, fn: () => Promise<T>) {
  activity.push(what); pushStrip();
  try { return await fn(); } finally { activity.splice(activity.indexOf(what), 1); pushStrip(); }
}
const ACTIONS: Record<string, () => void> = {
  suggest: () => (aiReady() ? once('suggest', suggestHere) : explainAi()), // the hotkey works even when the button is hidden
  summary: () => once('summary', summaryHere),
  improve: () => (aiReady() ? once('improve', improveHere) : explainAi()),
  drafts: () => (panelTab ? closePanel() : showDrafts()), // ▤ in the title bar
  // while Teams does not load, F5 loads it again at once; one reload waiting in the queue is enough
  refresh: () => { if (connecting) reloadNow = true; else void serial(() => connect(false)); },
  settings: () => (settingsView ? closeSettings() : showSettings()), // ⚙ in the title bar, like ▤
  closeSettings: () => closeSettings(), // a press elsewhere in Teams' header while they are open
};
const HOTKEYS: Record<string, string> = { 'Ctrl+Shift+KeyS': 'summary', 'Ctrl+Shift+KeyR': 'suggest', 'Ctrl+Shift+KeyI': 'improve', F5: 'refresh' }; // Ctrl+Shift+E is Teams' screen sharing
// by physical key (code), so the hotkeys work in any keyboard layout
function hotkey(e: Electron.Event, i: Electron.Input) {
  const name = i.type === 'keyDown' && HOTKEYS[`${i.control || i.meta ? 'Ctrl+' : ''}${i.alt ? 'Alt+' : ''}${i.shift ? 'Shift+' : ''}${i.code}`];
  if (name) { e.preventDefault(); if (!i.isAutoRepeat) ACTIONS[name](); } // a held key: once
}
handle('strip:get', stripState);
handle('strip:act', (_e, name: string) => { teamsPage.focus(); ACTIONS[name]?.(); });

const TEAMS_PAGE = teams.TEAMS_PAGE;
// a sign-in page (not Teams' own) in the dark theme: darkened (teams.darkenSignIn)
const darkSignIn = () => {
  const url = teamsPage.getURL();
  void teams.darkenSignIn(nativeTheme.shouldUseDarkColors && /^https:/.test(url) && !TEAMS_PAGE.test(url)).catch(e => log('dark sign-in:', errorText(e)));
};
function createTeamsWindow() {
  teamsSession();
  teamsWin = new BrowserWindow({ show: false, width: 1400, height: 900, title: 'Soroka', icon: APP_ICON, titleBarStyle: 'hidden', titleBarOverlay: overlay(),
    webPreferences: { preload } });
  teamsWin.removeMenu();
  teamsWin.loadFile(built('strip'), { query: { icon: APP_ICON_URL } });
  nativeTheme.on('updated', caption);
  nativeTheme.on('updated', darkSignIn); // the theme switched with a sign-in page up
  teamsWin.on('focus', pushStrip);
  teamsWin.on('blur', pushStrip); // the title bar fades
  teamsWin.on('resize', () => { layout(); pushPage(); }); // the header's room for Windows' buttons goes by the window's width
  teamsWin.webContents.on('before-input-event', hotkey);
  teamsWin.on('close', e => { if (!quitting) { e.preventDefault(); teamsWin.hide(); } }); // like Teams: closing keeps it in the tray
  teamsWin.on('session-end', flushSession); // Windows signs out or shuts down: no before-quit comes
  // hidden or minimized, the page is told so at once, as Teams' own app tells its page: new messages in the user's chat stay
  // unread there, and the chat stays open for their return
  teamsWin.on('hide', () => {
    closeSettings();
    tellHidden(true, 'hide');
    if (status === 'ready') serial(async () => { await teams.trimMemory(); trimRam(); }).catch(e => log('hide:', errorText(e))); // trimMemory: ~35 MB of a fresh page
  });
  teamsWin.on('minimize', () => tellHidden(true, 'minimize'));
  // back by any way (the taskbar too, which showTeams does not see): the page told, the chats if a call left them unloaded
  teamsWin.on('restore', () => { cameAt = Date.now(); if (windowInUse()) tellHidden(false, 'restore'); });
  teamsWin.on('focus', () => { if (windowInUse()) tellHidden(false, 'focus'); void chatsBack().catch(e => log('chats:', errorText(e))); comeBack(); memoryBack(); });
  newTeamsPage();
}
export let teamsView: WebContentsView;
const PANEL = 360;
let arriving: WebContentsView | null = null; // the panel's page sliding in: over Teams, which narrows once it is in (openPanel)
const layout = () => {
  const r = below(top());
  teamsView.setBounds(panelView && panelView !== arriving ? { ...r, width: r.width - PANEL } : r);
  if (panelView !== arriving) panelView?.setBounds({ ...r, x: r.width - PANEL, width: PANEL });
  settingsView?.setBounds(settingsPage === 'settings' ? below(raised?.height ?? STRIP) : r); // the settings under the title bar, the guide over all
  caption();
};
// The panel sliding in or out, stepped here: Electron's own (setBounds' animate) drew it mirrored on Windows, in off the
// window and out to the left (seen live 2026-11-23). Eased: fast at the start coming in, at the end going out.
// The Teams page is not resized step by step: it does not draw that fast, and a page narrowed before it drew showed its old
// picture cut off on the right, Teams' header buttons with it (seen live 2026-11-24). It changes its width once, under the panel.
const sliding = new Map<WebContentsView, number>(); // a new slide of a page stops the one it had
function slide(view: WebContentsView, from: number, to: number, ms: number, done?: () => void) {
  const start = Date.now(), id = Math.random();
  sliding.set(view, id);
  const step = () => {
    if (teamsWin.isDestroyed() || sliding.get(view) !== id) return;
    const p = Math.min(1, (Date.now() - start) / ms), e = to < from ? 1 - (1 - p) ** 3 : p * p;
    view.setBounds({ ...view.getBounds(), x: Math.round(from + (to - from) * e) });
    if (p < 1) return void setTimeout(step, 8);
    sliding.delete(view);
    done?.();
    layout(); // and where a resize meanwhile wants them
  };
  step();
}
// The setting hides the button of Teams' Office menu in the main Teams page; the key takes the rule back.
let officeMenuKey: string | undefined;
async function applyOfficeMenu() {
  if (officeMenuKey) { await teamsPage.removeInsertedCSS(officeMenuKey).catch(() => {}); officeMenuKey = undefined; }
  if (!settings.officeMenu) officeMenuKey = await teamsPage.insertCSS('[data-tid="waffle-open-button"]{display:none!important}', { cssOrigin: 'user' });
}
// The Teams page of the main window. A call takes it to a window of its own (popOutCall), and a new one comes here.
export function newTeamsPage() {
  const view = teamsView = new WebContentsView({ webPreferences: { session: session.fromPartition('persist:teams'), backgroundThrottling: false } }); // keeps timers running and the page "visible" while hidden
  view.setBackgroundColor(panelBg()); // not white until Teams draws: it may wait unloaded during a call (chatsAway)
  teamsWin.contentView.addChildView(view, 0); // under the settings, if they are open
  const page = teamsPage = view.webContents;
  layout();
  const main = () => page === teamsPage; // the page gone to a call window keeps these handlers: they must not act for it
  page.on('before-input-event', (e, i) => { if (main()) { if (i.type === 'keyDown') touchedAt = Date.now(); hotkey(e, i); } });
  page.on('before-mouse-event', (_e, m) => {
    if (main() && m.type === 'mouseDown' && !teams.ownPress()) touchedAt = Date.now();
    else if (main() && m.type === 'mouseWheel') wheelAt = Date.now();
  });
  // its window.open: session.ts openWindow, set for every page (web-contents-created)
  // a page load drops the watcher: our loads go through connect(), this covers Teams reloading itself
  page.on('did-finish-load', () => { if (status === 'ready' && main()) void watch(); });
  // a new document (a load, F5, the sign-in page) has no header until its watcher finds one: Soroka's strip meanwhile.
  // On its commit, not its start: a navigation that never commits (a download, a stopped load) leaves the page as it was.
  page.on('did-navigate', (_e, url) => {
    if (!main()) return;
    onBar(null); darkSignIn();
    if (/^https:/.test(url) && !TEAMS_PAGE.test(url)) log('teams page: at', new URL(url).host); // where a first sign-in stops: the host only, its address carries tokens
  });
  // a sign-in step that did not load leaves Chromium's error page, blank in Electron: what failed, by host
  page.on('did-fail-load', (_e, code, text, url, mainFrame) => { if (mainFrame && code !== -3) log(`teams page: ${URL.parse(url)?.host || url.split(':')[0]} did not load: ${text} (${code})`); });
  // its process gone or stuck: a blank window left nothing in the log otherwise (2026-12-08, black after a card's "go to it")
  const which = () => (main() ? 'teams page' : 'call page');
  page.on('render-process-gone', (_e, d) => log(`${which()}: process gone: ${d.reason} (${d.exitCode})`));
  page.on('unresponsive', () => log(`${which()}: unresponsive`));
  page.on('responsive', () => log(`${which()}: responsive again`));
  // Nothing in the Teams page drags the window but the header watchUi found ([data-tb-bar] in teamsUi.UI_CSS: its empty space).
  // No rule for the rest: Teams sets no app-region of its own (none in its style sheets, checked live 2026-11-23), and an
  // explicit no-drag on every box — the rule here before — cut the drag area under the header wherever a box ran under it
  // (the message list scrolled up does; any value but drag is no-drag, "none" too).
  page.on('dom-ready', () => {
    if (main()) { officeMenuKey = undefined; void applyOfficeMenu(); void page.insertCSS(teamsUi.UI_CSS, { cssOrigin: 'user' }); } // a new document has none of the old rules
    if (main() && status === 'ready' && !windowInUse()) tellHidden(true, 'dom-ready'); // Teams reloading itself while hidden: its new document starts visible
  });
  teams.attach(page);
}
// Teams reports a change of the unread chats: look at once instead of waiting for the timer
const watch = () => Promise.all([
  teams.watchChats(() => { log('unread chats changed'); void tick(); }), // the timer still checks if this fails
  teamsCalls.watchRings(onRing),
  teams.watchToasts(x => { // what Teams shows in this page, to learn from
    log(`teams toast: ${x.kind} · ${x.title} · ${x.outline}`);
    // Teams shows them for the channels (a mention, a post in a followed channel), hidden now: Soroka's card stands for it
    if (x.kind === 'normal-notification' && status === 'ready') void fromTeamsToast(x);
  }),
  teamsCalls.watchCall(onCall),
  teams.watchSignIn(onSignIn),
  jiraLinks(),
  teamsUi.watchUi(APP_ICON_URL, act => ACTIONS[act](), onBar).then(() => { lastUi = ''; pushPage(); }),
]).catch(e => log('watch:', errorText(e)));

const onWatch = () => ({ picture: pickPicture(), title: t('teams.pickTitle'), line: t('teams.pickLine') });
// The chat in the user's sight when a call took the page, and where in it; what a card opens with the window instead.
let leftChat: teams.LeftOff | undefined, opening: (() => Promise<unknown>) | undefined;
// The user's last click or key in the Teams page, and when they last brought the window back: a chat they picked or a text
// they started since then stays, Soroka's way back waits in the queue and comes too late for it.
let touchedAt = 0, cameAt = 0, wheelAt = 0; // wheelAt: a scroll in the page, for the network's catch-up (catchUp)
// One click on the tray icon: the Teams window, as in the Teams app.
export function showTeams() {
  cameAt = Date.now();
  tellHidden(false, 'show'); // before it shows: Teams reads the open chat as the user sees it
  void chatsBack().catch(e => log('chats:', errorText(e))); // waited unloaded during a call
  closeSettings(); // every way here (the tray, a toast, a sign-in, "Open" in the settings) wants the Teams page itself
  if (teamsWin.isMinimized()) teamsWin.restore();
  teamsWin.show();
  teamsWin.focus();
  teamsPage.focus();
  comeBack(); // also when the focus did not come (a card's click may not give it)
}
// No reload here: the user waited for Teams to load each time they opened it; a long-lived page is refreshed while hidden (reloadIfNeeded).
// What a card opens, or back to the chat a call took the page from; otherwise the user's chat is still open, as in Teams.
// In the queue, after a load asked before; a second call is a no-op.
function comeBack() {
  serial(async () => {
    if (!leftChat && !opening) return;
    const left = leftChat, open = opening, came = cameAt, theirs = () => touchedAt > came;
    leftChat = opening = undefined;
    if (open) { await teamsUi.pickHint(null); await open(); }
    else if (left) {
      const back = !theirs() && await teams.backTo(left, theirs);
      log(`back: ${back ? 'on the chat left' : 'not, the user went on first'}, ${Date.now() - came} ms after the window came`);
      await teamsUi.pickHint(null); // a cover from before (a call under "select a chat") goes
    }
  }).catch(e => log('show:', errorText(e)));
}
// A call rings or goes on: reloading the page would drop it.
const calling = async () => !!ring || teamsPage.isCurrentlyAudible() || await teamsCalls.inCall().catch(() => false);
// loadedMB: the Teams page's size a minute after its load, what a low-memory Soroka measures its growth from
let loadedAt = 0, loadedMB = 0;
// A card's chat opened at its message, as Teams' own notifications open it (teams.openAt). The message is found among the
// chat's latest in Teams' local data by its text: a card holds its words, or their beginning where Teams' preview cut them,
// in a group after the author's name ("Name: text").
export const openInTeams = (chatId: string, m?: Msg) => {
  opening = async () => teams.openAt({ id: chatId, title: chatId }, m && await messageIn(chatId, m.text));
  showTeams();
};
export const openActivity = (id: string) => { opening = () => teams.openActivity(id); showTeams(); };
async function messageIn(chatId: string, text: string) {
  const heads = [text, text.replace(/^[^:\n]{1,80}: /, '')].map(x => teams.plain(x.replace(/…$/, ''))).filter(Boolean);
  if (!heads.length) return undefined;
  return (await store.history({ id: chatId }, 200))?.msgs.findLast(x => heads.some(h => teams.plain(x.text).startsWith(h)))?.id;
}
export const windowInUse = () => teamsWin.isVisible() && !teamsWin.isMinimized();
// Teams' page told the window is hidden or back (teams.pageHidden); a failure logged, never thrown at the window's events.
// why: what told it, logged when it changes the page's state (a page left visible while hidden reads the open chat unseen)
export const tellHidden = (hidden: boolean, why: string) => void teams.pageHidden(hidden)
  .then(changed => { if (changed) { log(`page ${hidden ? 'hidden' : 'shown'} (${why})`); if (!hidden) void firstFrame(); } }, e => log(`page ${hidden ? 'hidden' : 'shown'} (${why}):`, errorText(e)));
// shown: how long its first frame took, when it was slow (a page read back from the page file, a stuck compositor: 2026-12-08)
async function firstFrame() {
  const t0 = Date.now(), page = teamsPage;
  const frame = page.executeJavaScript('new Promise(r => requestAnimationFrame(() => r(0)))').then(() => Date.now() - t0, () => -1);
  const ms = await Promise.race([frame, new Promise<number>(r => setTimeout(() => r(10_000), 10_000))]);
  if (ms >= 10_000) log('page shown: no frame in 10 s'); else if (ms > 1500) log(`page shown: its first frame after ${ms} ms`);
}
// Work in a chat the app opens itself (sending, a reaction, reading; undefined: in several): the chat open before comes back
// after it, the window hidden or not (hidden, Teams leaves new messages there unread: pageHidden), and the launch's "on watch"
// over it, till the user picks a chat (its own click took it away). A failure coming back is only logged: the work is done.
export const inChat = async <T>(chatId: string | undefined, fn: (before?: string) => Promise<T>) => {
  if (!online()) throw new Error(t('net.off')); // nothing queued: the card says so, as for other failures
  await chatsBack(); // a card sent during a call
  return serial(async () => {
    const before = await teams.currentChatId().catch(() => undefined);
    const covered = !!before && !(await teams.leftOff().catch(() => ({ id: before }))); // leftOff: none under the cover
    try { return await teams.keepLeft(() => fn(before)); } finally { // the chat it opens is not where the user was (calls)
      if (before && before !== chatId) await teams.openChat({ id: before, title: before }).catch(e => log('restore chat:', errorText(e)));
      if (covered && !windowInUse()) await teamsUi.pickHint(onWatch()).catch(() => {});
    }
  });
};
// A chat's history from Teams' local data (store.ts): no chat opened, so none marked read and the user's view stays; Teams
// gives its pictures only to an open chat, so each says it is there in the text. The screen as before when the store is off.
// cacheFrom: fewer than asked, and Teams keeps nothing older here. held: the caller holds the page already (inside inChat)
type HistoryOpts = { since?: number; afterMine?: boolean; veil?: string; signal?: AbortSignal; held?: boolean };
export async function readHistory(c: Pick<teams.Chat, 'id' | 'title'>, n: number, { veil, signal, held, ...opts }: HistoryOpts = {}): Promise<{ msgs: teams.Message[]; cacheFrom?: number }> {
  if (!held) await chatsBack(); // a call took the page: it loads again, as for reading on screen
  const got = await store.history(c, n, opts);
  if (got) return { ...got, msgs: got.msgs.map(({ images, ...m }) => (images?.length ? { ...m, text: [m.text, ...images.map(() => t('img.marker'))].filter(Boolean).join(' ') } : m)) };
  const screen = () => teams.history(c, n, { ...opts, veil, signal });
  return { msgs: await (held ? screen() : inChat(c.id, screen)) };
}
// A call takes the Teams page to its own window (calls.ts popOutCall). The main window's new page loads 10 s on (calls.ts),
// not left blank till the user opens it; on 8 GB (lowMemory) it waits unloaded, a second Teams being ~0.7 GB more for the
// whole call (2.1 GB with both, seen 2026-11-24). Then it loads when the window opens, when a card or a Claude session needs
// the chats, or when the call ends; messages that came meanwhile are still unread there, and come then.
// left: the chat the call came over, read in the page before it went; the new page goes back to it (connect), as Teams'
// own window stays on it — unless the window kept one already (hidden: its 'hide')
export function chatsAway(left: Promise<teams.LeftOff | undefined>) {
  status = 'call'; refreshTray();
  void left.then(l => { log(`call: the chat before it ${l ? 'kept' : 'not found'}`); leftChat ??= l; });
}
let chatsComing: Promise<void> | undefined;
export const chatsBack = () => (status !== 'call' ? Promise.resolve()
  : chatsComing ??= serial(() => connect(false)).finally(() => { chatsComing = undefined; }));

// The chat open in the Teams window, if any, and what else the action reads there: in one turn of the queue, so the app's
// own work cannot switch the chat in between.
export const currentChat = <T = undefined>(more?: () => Promise<T>) => serial(async () => {
  const id = await teams.currentChatId();
  if (!id) return undefined;
  const c = (await store.readChats()).find(x => x.id === id) ?? { id, title: id };
  return { ...c, more: await more?.() as T };
});
async function summaryHere() {
  const c = await currentChat();
  if (!c) return toast({ title: t('toast.openChat'), message: t('toast.summaryHere') });
  showSummary(c.id);
}

// Loads Teams. Without a session it waits for sign-in: at start it opens the window for it, later it only asks with a toast.
// Teams stuck on its own pages (an error page, a load that never ends) is loaded again, up to 3 times; another site is a
// sign-in (Microsoft's or the company's own), and waits for the user. A reload keeps the chat the user was in.
// No network (the page failed to load, or Windows says offline): loaded again every 5 minutes for as long as it lasts, and
// at once when Windows says it is back (network.ts; the tray and the header say it meanwhile). F5 loads it at once, and
// does not count.
let connecting = false, reloadNow = false;
export async function connect(openForLogin: boolean) {
  const keep = status === 'ready' && windowInUse() ? await teams.currentChatId().catch(() => undefined) : undefined, since = Date.now();
  status = 'starting'; refreshTray();
  let failed = false; // Teams redirects while loading: an aborted load is no failure
  const load = async () => {
    failed = false;
    await teamsPage.loadURL(teams.TEAMS_URL).catch(e => { failed = (e as { code?: string }).code !== 'ERR_ABORTED'; });
    await teams.emulateFocus().catch(() => {});
  };
  const offline = () => failed || !online(); // network.ts: Windows' own verdict
  connecting = true;
  try {
    await load();
    let opened = false, reloads = 0;
    for (let end = Date.now() + 90_000; !(await teams.ready(2000));) {
      const url = teamsPage.getURL(), late = Date.now() > end, own = TEAMS_PAGE.test(url) || !/^https?:/.test(url);
      if (own && (reloadNow || (late && (reloads < 3 || offline())))) {
        if (reloadNow) reloadNow = false; else reloads++;
        log(`teams did not load: loading again (${reloads})`); await load(); end = Date.now() + (reloads >= 3 && offline() ? 5 * 60_000 : 90_000); continue;
      }
      if (!own) reloadNow = false; // F5 on a sign-in page: no reload right after the sign-in
      if (status === 'login' || !(/^https:\/\/login\./.test(url) || late)) continue;
      status = 'login'; refreshTray();
      // shown already (the first run shows the window at once): the sign-in page is in sight, no "session ended" card over it
      if (openForLogin) { if (!teamsWin.isVisible()) { opened = true; showTeams(); } }
      else toast({ title: t('toast.teamsLogin'), message: t('toast.teamsLoginText'), hint: t('toast.teamsLoginHint'), tone: 'error', long: true, click: showTeams });
    }
    if (opened) teamsWin.hide();
  } finally { connecting = false; reloadNow = false; }
  await watch();
  const theirs = () => touchedAt > since; // the user picked a chat or typed while it loaded: that stays
  if (!keep && !windowInUse()) tellHidden(true, 'load'); // a new page starts visible: hidden, it is told so (new messages unread)
  if (keep) await teams.openChat({ id: keep, title: keep }, theirs).catch(() => {});
  else if (leftChat) { // a call's chats page: on the chat the call came over, in sight or not
    const l = leftChat; leftChat = undefined;
    const back = await teams.backTo(l, theirs).catch(e => errorText(e));
    log(`back after the load: ${back === true ? 'on the chat left' : back === false ? 'not, the user went on first' : back}`);
  }
  else if (!windowInUse()) {
    // launched: as Teams' app starts with no chat open, the self-chat (nothing new comes there) under "on watch" till the
    // user picks a chat; Teams' web page would open its last chat. Not if the window comes up meanwhile.
    if (!loadedAt) await teams.showChats(windowInUse).then(async () => {
      // known from Teams' local data even past the 25 chats the list draws, and opened as Teams' own notifications open one
      const self = (await store.chats())?.find(c => c.type === 'self') ?? await teams.selfChat();
      if (!windowInUse()) await teams.openAt(self);
      if (!windowInUse()) await teamsUi.pickHint(onWatch());
    }).catch(e => { if (!windowInUse()) log('on watch:', errorText(e)); });
  }
  store.reset(); // a new page: its local data is tried afresh
  status = 'ready'; refreshTray();
  loadedAt = Date.now(); loadedMB = 0; stale = false;
  log('connected');
  setTimeout(() => void checkTeams(true), 10_000); // once the chat list has drawn
}
// A load in the queue, unless the page loaded meanwhile: the 3-hour refresh and a network's catch-up came due together after
// a night's sleep, and Teams loaded twice while hidden
const loadOnce = (at = loadedAt) => serial(async () => { if (loadedAt === at) await connect(false); });
// The page's own checks before a look at the chats (watcher.ts tick): true when it connected again or reloaded.
export async function reloadIfNeeded() {
  if (!(await teams.ready(10_000)) && !(await calling())) { log('session lost, reconnecting'); await loadOnce(); return true; } // a moment of redrawing is no lost session
  // low on memory: also when it grew 300 MB past its size after the load (700 → 1100 MB over a day and calls, in the log);
  // measured from its own size, as that differs by computer and account
  const mb = lowMemory ? pageMB() : 0;
  if (lowMemory && !loadedMB && Date.now() - loadedAt > 60_000) loadedMB = mb; // settled after the load
  const grown = loadedMB > 0 && mb > loadedMB + 300;
  if (!windowInUse() && (Date.now() - loadedAt > 3 * 3600_000 || grown || stale) && !(await calling())) { // fresh page every 3 h
    if (grown) log(`reload: Teams page ${mb} MB (${loadedMB} after the load)`);
    else if (stale) log('reload: the network came back while it was in sight');
    await loadOnce(); return true;
  }
  return false;
}

// Back after a wake or an outage over 2 min (network.ts): a page loaded while the network came back may never have set up
// its live connection (2026-12-08: the open chat got no new messages). Hidden, it loads again. In sight or in a call it is
// left to load again once hidden (stale, reloadIfNeeded); in sight the open chat is opened again meanwhile, so Teams draws
// it afresh, not under the user's hands (a key or click in 30 s). Loading (started offline): the load goes again at once.
let stale = false;
async function catchUp() {
  if (connecting) { reloadNow = true; return; }
  const at = loadedAt;
  await serial(async () => { // what is open and who touched it: as it stands once Soroka's own work in a chat is done
    if (status !== 'ready' || loadedAt !== at) return; // signing in, a call with the chats page away, or loaded meanwhile
    const call = await calling();
    if (!windowInUse() && !call) { log('network: catching up, the page loads again'); await connect(false); return; }
    stale = true;
    // hands: a key or a click, or a scroll through the open chat, in the last 30 s
    const id = !call && Date.now() - Math.max(touchedAt, wheelAt) > 30_000 ? await teams.currentChatId().catch(() => undefined) : undefined;
    log(`network: catching up${id ? ', the open chat again' : ''}; the page loads again once hidden`);
    if (id) await teams.openAt({ id, title: id });
  });
}

// ---------- self-check: did a Teams update move what the app relies on ----------
let teamsCheck: Record<string, boolean | null> = {};
async function checkTeams(warn: boolean) {
  if (status !== 'ready') return teamsCheck;
  teamsCheck = await teams.selfCheck().catch(e => { log('teams check:', errorText(e)); return teamsCheck; });
  teamsCheck.store = store.state() !== 'off' && await store.check();
  // Teams' local data lost is no warning: the screen does its work as before
  const broken = Object.keys(teamsCheck).filter(k => teamsCheck[k] === false && k !== 'store');
  log('teams check:', checkLine());
  const key = `${app.getVersion()}|${broken.join(',')}`; // warn once for this version and this set of losses
  if (warn && broken.length && state.checkWarned !== key) {
    state.checkWarned = key; saveState();
    toast({ title: t('toast.teamsChanged'), message: t('toast.teamsChangedText', { list: broken.map(k => t(`diag.${k}`)).join(', ') }),
      tone: 'error', long: true, actions: [{ label: t('act.settings'), run: () => showSettings() }] });
  }
  return teamsCheck;
}
const checkLine = () => Object.entries(teamsCheck).map(([k, v]) => `${k} ${v === null ? '–' : v ? 'ok' : 'MISSING'}${k === 'store' && v ? ` (${store.disagreements()} disagreements)` : ''}`).join(', ') || 'not checked';
// For the author when something broke: versions and the self-check, never chat names or texts.
const report = () => [
  `Soroka ${app.getVersion()} · Electron ${process.versions.electron} · ${process.platform} ${process.getSystemVersion()}`,
  `Teams: ${status} · ${checkLine()}`,
  `AI: ${settings.aiOff ? 'off' : ''}${aiInfo.filter(i => i.path).map(i => `${i.name} ${i.version ?? '?'} ${i.ready ? 'ready' : i.error ? `error: ${i.error}` : i.api ? 'API key' : 'not signed in'}${i.plan ? ` (${i.plan})` : ''}`).join(' · ') || 'none found'}`,
  `Settings: ${settings.language} · ${mode()} · theme ${settings.theme || 'system'} · replies ${modelFor('draftModel') || '-'} · summaries ${modelFor('summaryModel') || '-'}`,
].join('\n');

// The panel on the right of the Teams page, beside it rather than over it, with two tabs: the answers (web/drafts) and
// the summary (web/summary). A tab's page lives until the panel closes, so a summary goes on while "Replies" is on
// screen; closed, the panel's pages go: renderers less while it is not looked at. All but a summary still running in the
// background: its page stays, out of sight, till the panel closes again after the run.
// A new page is white until it draws, so it gets its colours and comes on screen once loaded; the closed panel slides in
// from the right over Teams, which narrows once it is in, and out the same way, Teams widened under it first; a tab of the
// open one takes the place of the other at once.
const panelBg = () => (nativeTheme.shouldUseDarkColors ? '#1f1f1e' : '#f6f6f4'); // --bg of the panel's pages (web/shared/panel.css)
const motion = () => !systemPreferences.getAnimationSettings().prefersReducedMotion; // Windows' "Animation effects"
const loaded = (page: Electron.WebContents) => new Promise<void>(done => {
  if (!page.isLoadingMainFrame()) return done();
  const late = setTimeout(done, 500);
  page.once('did-finish-load', () => { clearTimeout(late); done(); });
});
export function openPanel(tab: Tab) {
  let page = panelPages[tab];
  if (!page) {
    page = panelPages[tab] = new WebContentsView({ webPreferences: { preload } });
    page.setBackgroundColor(panelBg());
    page.webContents.loadFile(built(tab), { query: { magpie: magpiePicture() } }); // the empty screens' magpie (web/drafts, web/summary)
    page.webContents.on('before-input-event', hotkey);
  }
  if (panelTab === 'drafts' && tab !== 'drafts') panelSeenAt = Date.now();
  if (panelTab !== tab) log(`panel: ${tab}`);
  panelTab = tab;
  pushStrip();
  const view = page;
  void loaded(view.webContents).then(() => {
    if (panelTab !== tab || panelPages[tab] !== view || panelView === view) return; // closed or another tab meanwhile, or there
    const comes = !panelView && motion(), r = below(top());
    if (panelView) teamsWin.contentView.removeChildView(panelView);
    if (comes) { arriving = view; view.setBounds({ ...r, x: r.width, width: PANEL }); } // just past the window's right edge
    teamsWin.contentView.addChildView(view, 1); // above Teams, under the settings
    panelView = view;
    layout();
    if (comes) slide(view, r.width, r.width - PANEL, 180, () => { if (arriving === view) arriving = null; }); // then Teams narrows
    pushStrip();
  });
  return page.webContents;
}
function closePanel() {
  if (!panelTab) return;
  if (panelTab === 'drafts') panelSeenAt = Date.now();
  const going = panelView, pages = (Object.keys(panelPages) as Tab[]).flatMap(tab => {
    const page = panelPages[tab]!.webContents;
    if (tab === 'summary' && summaryRuns.has(page.id)) {
      // a summary going on in the background ends with a toast and keeps its page: the tab opened again shows the run, then
      // its result, not a new page's picker
      if (settings.summaryBackground) return [];
      summaryRuns.get(page.id)!.abort();
    }
    delete panelPages[tab];
    return [page];
  });
  log(`panel: closed${panelPages.summary ? ', the summary goes on' : ''}`);
  panelTab = null; panelView = null; panelGoing = going; arriving = null;
  layout(); // Teams takes its width back under the panel, which slides off to the right
  pushStrip();
  const gone = () => {
    if (teamsWin.isDestroyed()) return;
    if (going && going !== panelView) teamsWin.contentView.removeChildView(going); // a kept summary page may be back already
    for (const page of pages) page.close();
    if (panelGoing === going) { panelGoing = null; caption(); } // Windows' buttons in Teams' colours once it is gone
  };
  if (!going || !motion()) return gone();
  // off once Teams has drawn itself wider under it (~200 ms): sliding at once uncovered a blank band, then Teams jumped in
  const drawn = teamsPage.executeJavaScript('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r))))').catch(() => {});
  void Promise.race([drawn, new Promise(r => setTimeout(r, 400))]).then(() => {
    // ponytail: back during the 150 ms slide itself, its slide in stops this one and gone() never runs: the other tab's page
    // stays till quit; close those pages at once if it ever matters
    if (going === panelView) return gone(); // the kept summary page opened again meanwhile: it stays where it is
    const { x } = going.getBounds();
    slide(going, x, x + PANEL, 150, gone);
  });
}
export const toPanel = (event: string) => { for (const page of Object.values(panelPages)) page.webContents.send(event); };
handle('panel:tab', (_e, tab: string) => { if (tab === 'drafts' || tab === 'summary') openPanel(tab); });
handle('panel:close', () => closePanel());
// The answers. From the tray or a toast (show) the window comes up too.
export function showDrafts(show = false) {
  if (show) showTeams();
  openPanel('drafts').send('drafts');
}

// The settings cover the Teams page under the title bar, whose ⚙ closes them again (as ▤ the panel); a press elsewhere in
// Teams' header closes them too (teamsUi: its search or menus would open under them). Their view is transparent: the page
// fades in over Teams from its first frame and out before it goes (web/settings).
// The first-run guide (web/guide) is the same layer with its own page, over the whole window: Windows' buttons take its
// colours halfway through. at: the guide's step, or the settings' section.
export let settingsPage: 'settings' | 'guide' = 'settings';
export function showSettings(page: 'settings' | 'guide' = 'settings', at?: number | string) {
  showTeams(); // closes one open already: it comes back fresh, at the top
  settingsPage = page;
  if (page === 'settings') settingsCover = false; // straight from the guide (its last step, "how to connect"): the header's colours
  const view = settingsView = new WebContentsView({ webPreferences: { preload } });
  view.setBackgroundColor('#00000000');
  view.webContents.loadFile(built(page), { query: { ...(at === undefined ? {} : { at: String(at) }), ...(page === 'guide' ? { icon: APP_ICON_URL } : {}) } });
  teamsWin.contentView.addChildView(view);
  layout(); // its bounds
  view.webContents.focus();
  pushStrip(); // ⚙ shows pressed
  if (page === 'guide') setTimeout(() => { if (settingsView === view) { settingsCover = true; caption(); } }, 80);
}
export function closeSettings() {
  const view = settingsView;
  if (!view) return;
  if (settingsPage === 'guide') saveState(); // the guide closed any way (✕, ⚙, the window hidden): state.json, so firstRun is over
  settingsView = null;
  layout();
  teamsPage.focus();
  pushStrip();
  setTimeout(() => { if (!settingsView) { settingsCover = false; caption(); } }, 60);
  // a text field saves when it loses focus: let the one being typed in save, and the page fade out, then close it
  const out = view.webContents.executeJavaScript(`document.activeElement?.blur(); document.documentElement.classList.add('leaving')`).catch(() => {});
  void Promise.all([out, new Promise(done => setTimeout(done, teamsWin.isVisible() && motion() ? 130 : 0))]).finally(() => {
    if (!teamsWin.isDestroyed()) teamsWin.contentView.removeChildView(view);
    view.webContents.close();
  });
}
handle('settings:close', () => closeSettings());

// ---------- IPC for the app's own windows ----------
handle('settings:get', () => settings);
handle('i18n:get', () => ({ ...i18n.current(), strings: i18n.table() }));
handle('settings:set', (_e, input) => updateSettings(input));
handle('status:get', () => ({ teams: status, ai: aiInfo, ready: aiReady(), aiOff: settings.aiOff, quick: quickReplies(), version: app.getVersion(), check: teamsCheck,
  spent: state.spent.day === new Date().toDateString() ? state.spent.tokens : 0 }));
handle('ai:login', (_e, id: string) => ai.login(String(id)));
handle('ai:install', (_e, id: string) => { const url = ai.installPage(String(id)); if (url) void shell.openExternal(url); }); // only the pages in the registry
handle('teams:check', () => checkTeams(false));
handle('report:copy', () => clipboard.writeText(report()));
handle('notify:test', () => toast({ title: t('toast.test'), message: t('toast.testText'), tone: 'accent' }));
handle('teams:show', () => showTeams());
handle('style:learn', logged('learn style', () => learnStyle()));
handle('drafts:badge', () => badgeNow());
handle('chats:list', async () => recentChats((await serial(store.readChats)).filter(c => c.type !== 'self'), Date.now()).map(({ id, title, type }) => ({ id, title, type })));
handle('summary:run', (e, chatId: string, title: string, period: string, ask: unknown) => windowSummary(e.sender, String(chatId), String(title), String(period), askFrom(ask)));
handle('summary:handoff', logged('summary handoff', async (_e: unknown, chatId: string, title: string, period: string, ask: unknown) => {
  const req = await windowRequest(String(chatId), String(title), String(period), { ...askFrom(ask), plain: false }); // goes to an AI site: never the "Not to AI" chats
  if (!req) throw new Error(t(NONE[chatId] ?? 'sum.none'));
  await handoff(req, 'summaryModel');
}));
handle('models:get', () => models());
handle('models:check', logged('models', async () => { await refreshAi(); return checkModels(); }));
handle('summary:stop', e => summaryRuns.get(e.sender.id)?.abort());
handle('summary:last', (_e, chatId: string) => state.summaries[String(chatId)]);

// ---------- start ----------
app.on('second-instance', showTeams);
app.on('child-process-gone', (_e, d) => log(`process gone: ${d.type}${d.name ? ` ${d.name}` : ''}: ${d.reason} (${d.exitCode})`)); // the GPU's too
app.on('window-all-closed', () => { /* keep running in the tray */ });
// whatever still holds the quit back after 3 s (twice it was a window: a sign-in popup, a toast opened while closing), it ends anyway
app.on('before-quit', () => { quitting = true; flushSession(); setTimeout(() => { log('quit held up: exiting'); app.exit(0); }, 3000); });
app.whenReady().then(async () => {
  app.dock?.hide();
  if (!settings.language) settings.language = i18n.systemLang(app.getSystemLocale()); // saved with the next settings change
  i18n.setLang(settings.language as i18n.Lang);
  if (lowMemory) log(`low memory mode: RAM ${(os.totalmem() / 2 ** 30).toFixed(1)} GB`);
  tray = new Tray(image(16, { grey: true }));
  tray.on('click', showTeams);
  createTeamsWindow();
  refreshTray();
  startApi();
  void refreshAi().then(list => { // remind a few days before the Claude Code sign-in runs out
    const c = list.find(i => i.id === 'claude');
    const left = c?.expiresAt ? Date.parse(c.expiresAt) - Date.now() : Infinity;
    if (c?.loggedIn && left < 3 * 86_400_000)
      toast({ title: t('toast.expires'), message: t('toast.until', { date: new Date(Date.parse(c.expiresAt!)).toLocaleString(i18n.current().locale) }), long: true,
        actions: [{ label: t('act.renew'), run: () => ai.login('claude') }] });
  });
  if (firstRun) showTeams(); // Teams' own loading screen at once, not ~5 s of nothing till Microsoft's sign-in page shows
  startNetwork(); // before the load: started offline, it loads at once when the network comes (reloadNow), not 5 min on
  onNetChange(() => { if (online() && connecting) reloadNow = true; refreshTray(); pushStrip(); });
  onCatchUp(() => void catchUp().catch(e => log('network: catching up:', errorText(e))));
  await serial(() => connect(true));
  if (firstRun) showSettings('guide'); // after the sign-in: over the Teams page they would hide its sign-in form
  startTimer();
  setInterval(() => { if (JSON.stringify(quietLook()) !== lastQuiet) refreshTray(); }, 60_000); // the hour's end, the quiet hours' start and end
  const count = pending().length;
  if (count) toast({ title: t('toast.waiting', { n: count }), message: t('toast.leftOver'), long: true, click: () => showDrafts(true) });
}).catch(e => log('start:', e.stack));
