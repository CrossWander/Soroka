// The Teams window and its Teams page: the window's events, the page's (a new one after a call took the old), showing it,
// and the way back to a chat — the one a call or a load left, the one a card opens, and around Soroka's own work in a chat.
import { BrowserWindow, WebContentsView, nativeTheme, session } from 'electron';
import path from 'node:path';
import * as teams from './teams';
import * as teamsUi from './teamsUi';
import * as store from './store';
import { pickPicture } from './icon';
import { t } from './i18n';
import { built, log, errorText, serial, settings, preload, APP_ICON, APP_ICON_URL, type Msg } from './base';
import { toast, dropChannel } from './toast';
import { teamsSession, flushSession } from './session';
import { trimRam, sounding, memoryBack } from './memory';
import { showSummary } from './summary';
import { online } from './network';
import { overlay, caption, onBar, pushStrip, pushPage, hotkey } from './titleBar';
import { layout, panelBg, closeSettings } from './panel';
import { status, watch, chatsBack, teamsStuck, chatsAwayInCall, callHere, pageAge } from './pageLoad';
import { callWin } from './calls';
import { quickUp, quickPage, openQuick, closeQuick, quickSpot } from './quickView';
import { pressedInTeams, chatInFront, showChat, drawnIn } from './callWindow';
import { zoom, zoomKeys } from './zoom';
import { refreshTray } from './tray';
import { quitting } from './main';

export let teamsWin: BrowserWindow; // its own page is the strip; Teams is the view below it
export let teamsPage: Electron.WebContents;

export const TEAMS_PAGE = teams.TEAMS_PAGE;
// a sign-in page (not Teams' own) in the dark theme: darkened (teams.darkenSignIn)
const darkSignIn = () => {
  const url = teamsPage.getURL();
  void teams.darkenSignIn(nativeTheme.shouldUseDarkColors && /^https:/.test(url) && !TEAMS_PAGE.test(url)).catch(e => log('dark sign-in:', errorText(e)));
};
export function createTeamsWindow() {
  teamsSession();
  teamsWin = new BrowserWindow({ show: false, width: 1400, height: 900, minWidth: 360, minHeight: 360 /* desktop Teams' own (2026-12-23) */, title: 'Soroka', icon: APP_ICON, titleBarStyle: 'hidden', titleBarOverlay: overlay(),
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
    closeQuick('hidden'); // shown again before Teams is ready, it comes back on the same chat (openingChat)
    closeSettings();
    tellHidden(true, 'hide');
    void trimHidden();
  });
  teamsWin.on('minimize', () => tellHidden(true, 'minimize'));
  // back by any way (the taskbar too, which showTeams does not see): the page told, the chats if a call left them unloaded.
  // Not on focus: Windows hands it over when the call window is minimized, and the second Teams loaded (2026-12-15)
  // The quick view too during a call, as the tray's click; not for show()'s own restore, which chose (a link: none). ponytail:
  // show()'s restore told by its 1 s, Windows sends it at once
  teamsWin.on('restore', () => {
    if (Date.now() - cameAt > 1000) quickIfAway();
    cameAt = Date.now(); if (windowInUse()) tellHidden(false, 'restore'); void chatsBack().catch(e => log('chats:', errorText(e)));
  });
  teamsWin.on('focus', () => { if (windowInUse()) tellHidden(false, 'focus'); comeBack(); memoryBack(); channelRead(); });
  newTeamsPage();
}
export let teamsView: WebContentsView;
let hungPage: Electron.WebContents | null = null; // its process is gone or does not answer
export const teamsHung = () => hungPage === teamsPage; // the tray's panel offers the reload
// The setting hides the button of Teams' Office menu in the main Teams page; the key takes the rule back.
let officeMenuKey: string | undefined;
export async function applyOfficeMenu() {
  if (officeMenuKey) { await teamsPage.removeInsertedCSS(officeMenuKey).catch(() => {}); officeMenuKey = undefined; }
  if (!settings.officeMenu) officeMenuKey = await teamsPage.insertCSS('[data-tid="waffle-open-button"]{display:none!important}', { cssOrigin: 'user' });
}
// The Teams page of the main window. A call takes it to a window of its own (popOutCall), and a new one comes here.
export function newTeamsPage() {
  const view = teamsView = new WebContentsView({ webPreferences: { session: session.fromPartition('persist:teams'), backgroundThrottling: false, preload: path.join(__dirname, 'teamsPreload.js') } }); // keeps timers running and the page "visible" while hidden
  view.setBackgroundColor(panelBg()); // not white until Teams draws: it may wait unloaded during a call (pageLoad.ts chatsAway)
  teamsWin.contentView.addChildView(view, 0); // under the settings, if they are open
  const page = teamsPage = view.webContents;
  layout();
  onBar(null); // no Teams header in it yet: one the old page had stays up otherwise (a call took it), over the quick view too
  const main = () => page === teamsPage; // the page gone to a call window keeps these handlers: they must not act for it
  page.on('before-input-event', (e, i) => { if (main()) { if (i.type === 'keyDown') typedAt = touchedAt = Date.now(); hotkey(e, i); } });
  page.on('before-mouse-event', (_e, m) => {
    if (main() && m.type === 'mouseDown' && !teams.ownPress()) {
      touchedAt = Date.now();
      const c = teamsWin.getContentBounds(), v = view.getBounds();
      pressAt = { x: c.x + v.x + m.x, y: c.y + v.y + m.y, at: touchedAt };
      pressedInTeams(); // a call may begin with it
    }
    else if (main() && m.type === 'mouseWheel') wheelAt = Date.now();
  });
  zoomKeys(page, main);
  // its window.open: session.ts openWindow, set for every page (web-contents-created)
  // a page load drops the watcher: our loads go through pageLoad.ts connect(), this covers Teams reloading itself
  page.on('did-finish-load', () => { if (status === 'ready' && main()) void watch(); });
  // a new document (a load, F5, the sign-in page) has no header until its watcher finds one: Soroka's strip meanwhile.
  // On its commit, not its start: a navigation that never commits (a download, a stopped load) leaves the page as it was.
  const hung = (is: boolean) => { if (is === (hungPage === page)) return; hungPage = is ? page : null; refreshTray(); };
  page.on('did-navigate', (_e, url) => {
    hung(false);
    if (!main()) return;
    page.setZoomFactor(zoom()); // Chromium keeps it by the site
    onBar(null); darkSignIn();
    if (/^https:/.test(url) && !TEAMS_PAGE.test(url)) log('teams page: at', new URL(url).host); // where a first sign-in stops: the host only, its address carries tokens
  });
  // a sign-in step that did not load leaves Chromium's error page, blank in Electron: what failed, by host
  page.on('did-fail-load', (_e, code, text, url, mainFrame) => { if (mainFrame && code !== -3) log(`teams page: ${URL.parse(url)?.host || url.split(':')[0]} did not load: ${text} (${code})`); });
  // its process gone or stuck: a blank window left nothing in the log otherwise (2026-12-08, black after a card's "go to it")
  const which = () => (main() ? 'teams page' : 'call page');
  page.on('render-process-gone', (_e, d) => { log(`${which()}: process gone: ${d.reason} (${d.exitCode})`); hung(true); });
  page.on('unresponsive', () => { log(`${which()}: unresponsive`); hung(true); });
  page.on('responsive', () => { log(`${which()}: responsive again`); hung(false); });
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
// After a call, its page comes back as the main window's (calls.ts takeBack) in place of the unloaded one newTeamsPage left:
// no load, the same Teams. The handlers newTeamsPage gave it act again, as it is the main page once more (main()).
export function adoptTeamsPage(view: WebContentsView) {
  teamsWin.contentView.removeChildView(teamsView);
  teamsPage.close();
  teamsWin.contentView.addChildView(view, 0); // under the settings, if they are open
  teamsView = view; teamsPage = view.webContents;
  layout();
  teams.attach(teamsPage);
}
const onWatch = () => ({ picture: pickPicture(), title: t('teams.pickTitle'), line: t('teams.pickLine') });
// The chat in the user's sight when a call took the page, and where in it; what a card opens with the window instead, and
// its chat when it opens one (the quick view shows that one first)
let leftChat: teams.LeftOff | undefined, opening: ((() => Promise<unknown>) & { aimed?: boolean }) | undefined, openingChat: string | undefined;
// The user's last click or key in the Teams page, and when they last brought the window back: a chat they picked or a text
// they started since then stays, Soroka's way back waits in the queue and comes too late for it.
export let touchedAt = 0, wheelAt = 0; // wheelAt: a scroll in the page, for the network's catch-up (pageLoad.ts catchUp)
let cameAt = 0, typedAt = 0; // typedAt: the last key alone (inChat)
// the user's last press in the main window's Teams, on screen: a call started there comes out of it (calls.ts pressedButton)
export let pressAt: { x: number; y: number; at: number } | null = null;
// One click on the tray icon: the Teams window, as in the Teams app. During a call, while its Teams is away or loading,
// first the quick view of the chats (quickView.ts) over it, from Teams' saved data: not for a link, an Activity item or a
// post (showTeamsPlain), which the view cannot show. No parameter: it is a click handler (the tray, cards) as it is.
export const showTeams = () => show(true);
export const showTeamsPlain = () => show(false);
const quickIfAway = () => { if (chatsAwayInCall() && store.state() !== 'off') openQuick(openingChat ?? leftChat?.id ?? ''); };
function show(quick: boolean) {
  cameAt = Date.now();
  if (quick) quickIfAway();
  tellHidden(false, 'show'); // before it shows: Teams reads the open chat as the user sees it
  void chatsBack().catch(e => log('chats:', errorText(e))); // waited unloaded during a call
  closeSettings(); // every way here (the tray, a toast, a sign-in, "Open" in the settings) wants the Teams page itself
  if (teamsWin.isMinimized()) teamsWin.restore();
  teamsWin.show();
  teamsWin.focus();
  (quickPage() ?? teamsPage).focus();
  comeBack(); // also when the focus did not come (a card's click may not give it)
}
// No reload here: the user waited for Teams to load each time they opened it; a long-lived page is refreshed while hidden (pageLoad.ts reloadIfNeeded).
// What a card opens, or back to the chat a call took the page from; otherwise the user's chat is still open, as in Teams.
// In the queue, after a load asked before; a second call is a no-op. Teams loaded and on the quick view's chat: the view goes.
function comeBack() {
  serial(async () => {
    try {
      if (quickUp() && status === 'ready') return await handOver();
      if (!leftChat && !opening) return;
      const left = leftChat, open = opening, came = cameAt, theirs = () => touchedAt > came;
      leftChat = opening = openingChat = undefined;
      if (open) { await teamsUi.pickHint(null); await open(); }
      else if (left) {
        const back = !theirs() && await teams.backTo(left, theirs);
        log(`back: ${back ? 'on the chat left' : 'not, the user went on first'}, ${Date.now() - came} ms after the window came`);
        await teamsUi.pickHint(null); // a cover from before (a call under "select a chat") goes
      }
    } finally { if (quickUp() && status === 'ready') closeQuick('Teams ready'); }
  }).catch(e => log('show:', errorText(e)));
}
// The quick view hands over to Teams (2026-12-18, recorded: «видно скачек», «он не выбран после загрузки»): Teams opens its
// own last chat by itself after a load, once, 0.2–2.4 s on (the log), and goes on for ~1 s after opening one. The view's chat
// opens, a chat clicked in the view meanwhile too, the view's again if Teams went to another; the view goes once Teams is
// still on it, 3 s after the load at the earliest. ponytail: 3 s from the 3 loads in the log; a later own chat still jumps.
async function handOver() {
  const start = Date.now(), end = start + 8000;
  if (!opening && leftChat) { const l = leftChat; opening = () => teams.backTo(l, () => false); openingChat = l.id; } // no chat from the view yet
  leftChat = undefined;
  let open: typeof opening, want: string | undefined, shown: string | undefined, again = 0;
  do {
    if (opening) { open = opening; want = openingChat; opening = openingChat = undefined; await teamsUi.pickHint(null); await open(); }
    shown = await teams.settledChat(600, Math.max(1000, end - Date.now()), start + 3000);
    if (!opening && open && want && shown && shown !== want && again++ < 2) { opening = open; openingChat = want; }
  } while (opening && Date.now() < end);
  // where the user stopped in the view's chat: Teams there too, as after a call, before the view goes; not when they pressed a message
  const at = want && shown === want && !open?.aimed ? quickSpot(want) : undefined, moved: number[] = [];
  if (at) await teams.backTo({ id: want!, spot: at }, () => false, px => moved.push(px));
  log(`quick view: Teams still on ${!shown ? 'no chat' : !want || shown === want ? 'the chat' : 'another chat'}${again ? `, the chat opened again ${again}×` : ''}${at ? `, at the user's place${moved.length ? ` (Teams moved it, put back by ${moved.join(', ')} px)` : ''}` : ''}`);
}
// The quick view's chat (quickView.ts: its first, or one clicked): the one Teams opens once loaded. Not over a card's own
// chat, whose way goes to its message; nothing for none. By its id: openAt's failure line goes to the log, titles do not.
export function openWhenLoaded(id: string) {
  if (!id || id === openingChat) return;
  opening = () => teams.openAt({ id, title: id }); openingChat = id; leftChat = undefined;
}
// A card's chat opened at its message, as Teams' own notifications open it (teams.openAt). The message is found among the
// chat's latest in Teams' local data by its text: a card holds its words, or their beginning where Teams' preview cut them,
// in a group after the author's name ("Name: text").
export const openInTeams = (chatId: string, m?: Msg) => {
  if (showChat(chatId)) return; // open in a window of its own, at its newest messages
  opening = Object.assign(async () => teams.openAt({ id: chatId, title: chatId }, m && await messageIn(chatId, m.text)), { aimed: !!m });
  openingChat = chatId;
  showTeams();
};
// A summary's link (summary:open): the chat at that very message, its id known
export const openAtMessage = (chatId: string, mid: string) => {
  opening = Object.assign(() => teams.openAt({ id: chatId, title: chatId }, /^\d+$/.test(mid) ? mid : undefined), { aimed: true });
  openingChat = chatId;
  showTeams();
};
export const openActivity = (id: string) => { opening = () => teams.openActivity(id); openingChat = undefined; showTeamsPlain(); };
// a channel post's thread (a card for a post's thread: channelPost.ts)
export const openPostInTeams = (conv: string, mid: string) => { opening = () => teams.openPost(conv, mid); openingChat = undefined; showTeamsPlain(); };
// by a task of the taskbar's menu. Right after a load Teams opens its own last chat by itself, up to 3.5 s on (22 of 86 loads in the log): after it
export const openPlace = (place: teams.Place) => { opening = async () => { if (pageAge() < 4000) await teams.settledChat(600, 4000); if (!await teams.openPlace(place)) log(`taskbar: Teams has no command for the ${place}`); }; openingChat = undefined; showTeamsPlain(); };
async function messageIn(chatId: string, text: string) {
  const heads = [text, text.replace(/^[^:\n]{1,80}: /, '')].map(x => teams.plain(x.replace(/…$/, ''))).filter(Boolean);
  if (!heads.length) return undefined;
  return (await store.history({ id: chatId }, 200))?.msgs.findLast(x => heads.some(h => teams.plain(x.text).startsWith(h)))?.id;
}
export const windowInUse = () => teamsWin.isVisible() && !teamsWin.isMinimized();
// A hidden Soroka's memory back to Windows: once hidden, and every 10 minutes since (watcher.ts tick; 2026-12-29: only the RAM
// was then, the page's garbage stayed). trimMemory: ~35 MB of a page just cleaned, ~80 after ten minutes, 180 after hours, the page still for 0.3 s. Not once
// the window is back, before its turn in the queue or during its garbage collection: the page in sight stalled, read back from
// the page file (2026-12-16). Nor with a call in it, a chat's own window in sight, which it draws, or a call gone the old way
// (the word of short memory goes to every page): it would stutter
export const trimHidden = async () => {
  if (status === 'ready') await serial(async () => { if (await callHere() || windowInUse() || sounding()) return; if (!callWin && !drawnIn().length) await teams.trimMemory(); if (!windowInUse()) trimRam(); }).catch(e => log('trim:', errorText(e)));
};
// The channel the user reads: open in the window, the window active (Teams itself mutes its toasts this way, for a chat only).
// Its cards go when it comes into sight there, or its window comes to the front (watcher: none come for it meanwhile).
export const readsChannel = (id?: string) => !!id && id === teams.channelInSight && windowInUse() && teamsWin.isFocused();
// The chat the user reads: open in the window in sight, the window active (as scan's «no card» for a chat's new message), or in one of its own
export const readsChat = async (id: string) => chatInFront() === id || windowInUse() && teamsWin.isFocused() && (await teams.currentChatId().catch(() => undefined)) === id;
function channelRead() {
  const n = readsChannel(teams.channelInSight) ? dropChannel(teams.channelInSight) : 0;
  if (n) log(`activity: ${n} card(s) gone, their channel in sight`);
}
teams.onChannelShown(channelRead);
// Once a run, at a channel's toast with the window active: was the open channel told, and is it the toast's (the way it is
// found is read from Teams' code only)
let channelNoted = false;
export function noteChannel(id: string) {
  if (channelNoted || !id || !windowInUse() || !teamsWin.isFocused()) return;
  channelNoted = true;
  const open = teams.channelInSight;
  log(`activity: the open channel: ${!open ? 'none found' : open === '?' ? 'its header found, not its id' : open === id ? "the toast's" : 'another one'}`);
}
// Teams' page told the window is hidden or back (teams.pageHidden); a failure logged, never thrown at the window's events.
// why: what told it, logged when it changes the page's state (a page left visible while hidden reads the open chat unseen).
// The chats page unloaded during a call (teams.run's 503) has nothing to be told: not logged, as it came on every call.
export const tellHidden = (hidden: boolean, why: string) => void teams.pageHidden(hidden)
  .then(changed => { if (changed) { log(`page ${hidden ? 'hidden' : 'shown'} (${why})`); if (!hidden) void firstFrame(); } },
    e => { if ((e as { status?: number }).status !== 503) log(`page ${hidden ? 'hidden' : 'shown'} (${why}):`, errorText(e)); });
// shown: how long its first frame took, when it was slow (a page read back from the page file, a stuck compositor: 2026-12-08)
async function firstFrame() {
  const t0 = Date.now(), page = teamsPage;
  setTimeout(() => drawn(page), 3000);
  const frame = page.executeJavaScript('new Promise(r => requestAnimationFrame(() => r(0)))').then(() => Date.now() - t0, () => -1);
  const ms = await Promise.race([frame, new Promise<number>(r => setTimeout(() => r(10_000), 10_000))]);
  if (ms >= 10_000) log('page shown: no frame in 10 s'); else if (ms > 1500) log(`page shown: its first frame after ${ms} ms`);
}
// and 3 s on, whether Teams is drawn in it, said only when not: the window came back dark during a call and stayed so till
// the user's F5 (2026-12-11), its frame in time
function drawn(page: Electron.WebContents) {
  if (page !== teamsPage || page.isDestroyed() || !windowInUse()) return; // replaced, or hidden again meanwhile
  void page.executeJavaScript(`({ bar: !!document.querySelector('[data-tid="app-bar-wrapper"]'), rail: !!document.querySelector('[data-tid="app-layout-area--nav"]'),
    loading: !!document.getElementById('loading-screen')?.getClientRects().length, text: document.body?.innerText.length ?? -1,
    state: document.readyState, vis: document.visibilityState })`).then((d: { bar: boolean; rail: boolean; loading: boolean; text: number; state: string; vis: string }) => {
    if (!d.bar || !d.rail || d.loading || d.text < 50) log(`page shown: Teams not drawn 3 s on: bar ${d.bar}, rail ${d.rail}, loading ${d.loading}, text ${d.text}, ${d.state}, ${d.vis}`);
  }, e => log('page shown: not readable 3 s on:', errorText(e)));
  // and whether its picture is black (2026-12-22: the window black till a restart, with Teams drawn in it and its frame in
  // time): then a repaint asked for, and looked at again 1 s on, whether that brought it back. Said only when not drawn.
  void picture(page).then(async seen => {
    if (seen === 'drawn') return;
    page.invalidate();
    await new Promise(r => setTimeout(r, 1000));
    log(`page shown: its picture ${seen} 3 s on; after a repaint ${page.isDestroyed() ? 'gone' : await picture(page)}`);
  }, e => log('page shown: no picture 3 s on:', errorText(e)));
}
// the page's picture: not given in 3 s (a page Chromium draws no frames for: one off the screen never answers), empty, black
// (8×8 of it, every part darker than 9 of 255; Teams' dark theme is ~30), or drawn
async function picture(page: Electron.WebContents) {
  const img = await Promise.race([page.capturePage(), new Promise<null>(r => setTimeout(() => r(null), 3000))]);
  if (!img) return 'not given in 3 s';
  if (img.isEmpty()) return 'empty';
  const px = img.resize({ width: 8, height: 8, quality: 'good' }).toBitmap();
  for (let i = 0; i < px.length; i += 4) if (Math.max(px[i], px[i + 1], px[i + 2]) > 8) return 'drawn';
  return 'black';
}
// Teams' page ready for work of Soroka's in it, or why not
async function teamsThere() {
  if (!online()) throw new Error(t('net.off')); // nothing queued: the card says so, as for other failures
  // Teams on its sign-in, or not loading for an outage: queued, a reply went out hours on, after the next load (2026-12-16)
  if (status === 'login') throw new Error(t('teams.login'));
  if (teamsStuck()) throw new Error(t('teams.stuck'));
  await chatsBack(); // a card sent during a call
}
// Work with Teams' page that opens nothing (sendDirect.ts): in the queue, the user's view and typing not in its way
export const withTeams = async <T>(fn: () => Promise<T>) => { await teamsThere(); return serial(fn); };
// Work in a chat the app opens itself (sending, a reaction, reading; undefined: in several): the chat open before comes back
// after it, the window hidden or not (hidden, Teams leaves new messages there unread: pageHidden), and the launch's "on watch"
// over it, till the user picks a chat (its own click took it away). A failure coming back is only logged: the work is done.
export const inChat = async <T>(chatId: string | undefined, fn: (before?: string) => Promise<T>) => {
  await teamsThere();
  // not under the user's typing: the chat changes in their sight, and the rest of their words would go to it
  for (const end = Date.now() + 20_000; windowInUse() && Date.now() - typedAt < 2_000 && Date.now() < end;) await new Promise(r => setTimeout(r, 250));
  return serial(async () => {
    const since = Date.now(); // a click or a key of the user's after it: their pick stays, nothing comes back over it
    const before = await teams.currentChatId().catch(() => undefined);
    // no chat in the window in sight: a channel or Activity the user reads, back after the work (2026-12-16: left for good)
    const view = !before && windowInUse() ? await teams.viewBack().catch(() => undefined) : undefined;
    const covered = !!before && !(await teams.leftOff().catch(() => ({ id: before }))); // leftOff: none under the cover
    // the cover hides the chat area (visibility): a hidden compose box takes no click and no key, and the text typed went
    // nowhere — an agent's note right after the launch (2026-12-13). Off for the work, back after it as before.
    if (covered) await teamsUi.pickHint(null).catch(() => {});
    try { return await teams.keepLeft(() => fn(before)); } finally { // the chat it opens is not where the user was (calls)
      // the work changed the view only by Soroka's own press or Teams' command (teams.ownNavAt); without either, the chat in
      // sight is the user's: `before` may be read a moment before Teams drew a chat they had just clicked (2026-12-17: the
      // look at the chat list ran as the chat they opened turned read, and the old one came back over their typing)
      const moved = teams.ownPressAt >= since || teams.ownNavAt >= since; // the same ms counts: the work began then
      if (touchedAt > since) log('inChat: the user picked a view meanwhile, it stays');
      else if (!moved) { /* nothing of Soroka's to undo */ }
      else if (before && before !== chatId) { // one past the ~25 chats the list draws: as Teams' own notifications open it
        const c = { id: before, title: before };
        await teams.openChat(c).catch(() => teams.openAt(c)).catch(e => log('restore chat:', errorText(e)));
      }
      else if (view && await teams.currentChatId().catch(() => undefined)) await view().catch(e => log('restore view:', errorText(e))); // a chat took its place
      if (covered && !windowInUse()) await teamsUi.pickHint(onWatch()).catch(() => {});
    }
  });
};
// A chat's history from Teams' local data (store.ts): no chat opened, so none marked read and the user's view stays; Teams
// gives its pictures only to an open chat, so each says it is there in the text. The screen as before when the store is off.
// cacheFrom: fewer than asked, and Teams keeps nothing older here. held: the caller holds the page already (inside inChat).
// local: never the screen — the morning card, which nobody asked for, must not open a chat
type HistoryOpts = { since?: number; afterMine?: boolean; veil?: string; signal?: AbortSignal; held?: boolean; local?: boolean };
export async function readHistory(c: Pick<teams.Chat, 'id' | 'title'>, n: number, { veil, signal, held, local, ...opts }: HistoryOpts = {}): Promise<{ msgs: teams.Message[]; cacheFrom?: number }> {
  if (!held) await chatsBack(); // a call took the page: it loads again, as for reading on screen
  const got = await store.history(c, n, opts);
  if (got) return { ...got, msgs: got.msgs.map(({ images, ...m }) => (images?.length ? { ...m, text: [m.text, ...images.map(() => t('img.marker'))].filter(Boolean).join(' ') } : m)) };
  if (local) throw new Error('Teams\' local data is off: nothing is read on screen');
  const screen = () => {
    if (signal?.aborted) throw new Error(t('err.stopped')); // stopped while it waited for its turn: its chat is not opened, nor marked read
    return teams.history(c, n, { ...opts, veil, signal });
  };
  return { msgs: await (held ? screen() : inChat(c.id, screen)) };
}
// The chat a call came over (pageLoad.ts chatsAway), unless the window kept one already (hidden: its 'hide')
export const rememberLeft = (l: teams.LeftOff | undefined) => { leftChat ??= l; };
// a load in sight (pageLoad.ts connect): no way back, the chat is the user's pick or Teams' own last one; true if one was kept
export const forgetLeft = () => { const had = !!leftChat; leftChat = undefined; return had; };
// After a load (pageLoad.ts connect), with what it took when it started: keep, the chat in sight then; since, its start.
// first: the launch's load
export async function backAfterLoad(keep: string | undefined, since: number, first: boolean) {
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
    if (first) await teams.showChats(windowInUse).then(async () => {
      // known from Teams' local data even past the 25 chats the list draws, and opened as Teams' own notifications open one
      const self = (await store.chats())?.find(c => c.type === 'self') ?? await teams.selfChat();
      if (!windowInUse()) await teams.openAt(self);
      if (!windowInUse()) await teamsUi.pickHint(onWatch());
    }).catch(e => { if (!windowInUse()) log('on watch:', errorText(e)); });
  }
}

// The chat open in the Teams window, if any, and what else the action reads there: in one turn of the queue, so the app's
// own work cannot switch the chat in between.
export const currentChat = <T = undefined>(more?: () => Promise<T>) => serial(async () => {
  const id = await teams.currentChatId();
  if (!id) return undefined;
  const c = (await store.readChats()).find(x => x.id === id) ?? { id, title: id }, got = await more?.() as T;
  // the user, or Teams, opened another chat meanwhile: what was read may be that one's, not this name's
  if (more && await teams.currentChatId() !== id) throw new Error(t('err.chatSwitched'));
  return { ...c, more: got };
});
// The chat's or the channel's id alone, for the summary tab to come up with what the user is in (2026-12-27)
const channelOpen = () => (teams.channelInSight.startsWith('19:') ? teams.channelInSight : undefined);
export const openId = async () => {
  if (teams.channelInSight === '?') log('summary tab: a channel is open, its id was not found');
  return channelOpen() ?? await teams.currentChatId().catch(() => undefined);
};
export async function summaryHere() {
  const channel = channelOpen();
  if (channel) return showSummary(channel, undefined, undefined, await store.place(channel));
  const c = await currentChat();
  if (!c) return toast({ title: t('toast.openChat'), message: t('toast.summaryHere') });
  showSummary(c.id, undefined, undefined, c.title);
}
