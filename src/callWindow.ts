// The windows Teams asks for itself (window.open('about:blank…'), in the mode of callMode.ts), each put into a window of
// Soroka's: a call's, dressed as every call window (calls.ts dress), a chat's, a shared screen's, or a plain one. Teams draws them
// from its main page, which has the call's connections: Teams opens the window at the join screen and closes it once the call is over, and Soroka only
// follows, by what is in the window's page and the calls Teams says it has.
import { app, BaseWindow, WebContentsView, systemPreferences } from 'electron';
import { log, errorText, serial, settings, state, saveState, APP_ICON } from './base';
import { t } from './i18n';
import { sleep, backTo, currentChatId, openApart, typedIn, TEAMS_PAGE, type LeftOff } from './teams';
import { callUi, callStates, callBack, inCall, hangUp } from './teamsCalls';
import { windowsLetIn, modeHolds, came, missed } from './callMode';
import { noTransitions, playMotion, fadeOut, toRect } from './callMotion';
import { motionKind, type Motion } from './shared/motion';
import { trayBounds } from './tray';
import { memoryBack } from './memory';
import { settledNow } from './network';
import { callPage, callArea, callTaken, placed, callState, dress, pressedButton, pressedAt, popOutCall, type Dressed } from './calls';
import { callOver, loadAgain, status } from './pageLoad';
import { panelBg } from './panel';
import { teamsPage, teamsWin, showTeams, touchedAt } from './teamsWindow';
import { zoom, zoomKeys } from './zoom';
import { onTopItem, setOnTop } from './onTop';
import { quitting } from './main';

// calls: teamsCalls.callStates; settled: the network; hung, joined: the calls that are not this window's, by their hang-up button and by their join;
// pressedAt: the user's last press in the window
export type Seen = { calls: number[] | null; hangup: boolean; join: boolean; settled: boolean; hung: number; joined: number; pressedAt: number };
// hung: Teams' hang-up button was there once; joinedAt: the clock's start; overAt: the button gone since then; close: Teams left its window standing
export type Life = { hung: boolean; joinedAt: number; overAt: number; close: boolean };
export const NEW: Life = { hung: false, joinedAt: 0, overAt: 0, close: false };
// In the lobby (Teams' state 10) the button is there before the call is; Teams not saying, the button alone tells. No button and
// no join screen: over (Teams closes the window itself, or leaves a page with "Join again"). Closed by Soroka 10 s later, and not
// while the network is away or just back, nor while Teams has the call: the button may go while it reconnects or is transferred,
// and closing hangs up. Left by the user's own press, and Teams says the call is gone: at the next look, there is nothing to read in it
// (2026-12-31: Teams left its window standing, and it stood 11 s).
const byPress = (overAt: number, pressedAt: number) => overAt >= pressedAt && overAt - pressedAt < 3000;
const taken = (calls: number[]) => calls.filter(c => c !== 1).length; // not one ringing
export function life(was: Life, s: Seen, now: number): Life {
  const hung = was.hung || s.hangup, overAt = hung && !s.hangup && !s.join ? was.overAt || now : 0;
  return { hung, overAt, joinedAt: was.joinedAt || (s.hangup && (!s.calls || s.calls.filter(c => c >= 3 && c <= 5).length > s.joined) ? now : 0),
    close: overAt > 0 && now - overAt >= (s.calls && byPress(overAt, s.pressedAt) ? 600 : 10_000) && s.settled && (!s.calls || taken(s.calls) <= s.hung) };
}

type Own = { win: BaseWindow; page: Electron.WebContents; main: Electron.WebContents; since: number; kind: '' | 'call' | 'other'; call?: Dressed; life: Life; pressedAt: number;
  size: Electron.Size; hangup: boolean; busy: boolean; end: string; motion: Motion; shown: boolean; chat: string; draft: string; place: '' | 'chatBounds' | 'contentBounds' }; // chat: its id, in a chat's window; draft: what is typed there; place: where the user left the last such one (state), '' for a call's and a plain one; size: Teams' own for it; main: the Teams page that opened it; '': not known yet; hangup: the button there now; end: why it goes; motion: how it came; shown: up as a call's (onScreen)
const own = new Map<Electron.WebContents, Own>();
export const ownWindow = (page: Electron.WebContents | null) => !!page && own.has(page);
export const windowOf = (page: Electron.WebContents) => own.get(page)?.win;
// What a load would take from the user. A minimized chat's window comes back unseen; late: a load that is due (the network was away:
// no chat may be getting its messages), and only a chat the user is in waits for its end
export const ownWindows = (late = false) => [...own.values()].filter(o => !o.chat || !o.win.isDestroyed() && (late ? o.win.isFocused() : !o.win.isMinimized())).length;
export const ownCalls = () => [...own.values()].filter(o => o.kind !== 'other').length; // one not known yet may be a call's
const chats = () => [...own.values()].filter(o => o.chat && !o.win.isDestroyed());
export const chatPages = () => chats().map(o => o.page);
export const hasWindow = (id: string) => chats().some(o => o.chat === id);
export const chatInFront = () => chats().find(o => o.win.isFocused())?.chat; // the one the user is in: its new messages need no card
// A chat's own window brought to the front, if it has one (a card's click)
export function showChat(id: string) {
  const o = chats().find(o => o.chat === id);
  if (!o) return false;
  if (o.win.isMinimized()) o.win.restore();
  o.win.show(); o.win.focus(); o.page.focus(); // the keyboard to the page: a window without a page of its own does not hand it on
  return true;
}
export const drawnIn = () => [...own.values()].filter(o => !o.win.isDestroyed() && o.win.isVisible() && !o.win.isMinimized()).map(o => o.page.getOSProcessId()); // in sight: their memory stays (memory.ts)
// Drawn by Teams itself: a site in a Teams tab opens windows from the same page, and its own gets no microphone and is not shown
export const teamsOwn = (page: Electron.WebContents) => own.has(page) && TEAMS_PAGE.test(`${page.mainFrame.origin}/`);
// The page of a call gone the old way (calls.ts popOutCall). One closed already is none: its window may still be on its way to the tray
export const oldPage = () => (callPage && !callPage.isDestroyed() && !ownWindow(callPage) ? callPage : undefined);
// From the main Teams page alone (not its sign-in), and not once a call has gone the old way: it would be there twice
export const letIn = (asks: Electron.WebContents) => asks === teamsPage && TEAMS_PAGE.test(asks.getURL()) && windowsLetIn() && !oldPage();

// session.ts openWindow
export const takeWindow = (): Electron.WindowOpenHandlerResponse => ({ action: 'allow', createWindow: options => {
  // the page Teams opened comes with the options (Electron's types do not say so)
  const { webContents, webPreferences, width = 1200, height = 820 } = options as Electron.BrowserWindowConstructorOptions & { webContents: Electron.WebContents };
  const view = new WebContentsView({ webContents, webPreferences } as Electron.WebContentsViewConstructorOptions), page = view.webContents;
  const win = new BaseWindow({ ...callArea(), show: false, title: t('call.window'), icon: APP_ICON });
  win.removeMenu(); onTopItem(win);
  view.setBackgroundColor(panelBg());
  win.contentView.addChildView(view);
  const fit = () => { const [width, height] = win.getContentSize(); view.setBounds({ x: 0, y: 0, width, height }); };
  fit(); win.on('resize', fit);
  page.setZoomMode('isolated'); // else Chromium keeps one zoom for all windows of an address, a chat's and a call's alike
  page.setBackgroundThrottling(false); // hidden or minimized the call goes on in it; without this full screen hung (tried 2026-12-29)
  const o: Own = { win, page, main: teamsPage, since: Date.now(), kind: '', life: NEW, pressedAt: 0, size: { width, height }, hangup: false, busy: false, end: 'by Teams', motion: 'off', shown: false, chat: '', draft: '', place: '' };
  own.set(page, o);
  const ago = Date.now() - pressedAt();
  log(`call window: asked for by Teams${ago < 10_000 ? `, ${ago} ms after a press` : ''}${own.size > 1 ? `, ${own.size} now` : ''}`);
  win.on('focus', memoryBack);
  win.on('close', e => { if (quitting) return; e.preventDefault(); void leave(o, 'by the user'); }); // the compact view's «Leave» too
  const pressed = () => { o.pressedAt = Date.now(); for (const ms of [300, 1000]) setTimeout(() => void look(o), ms); }; // it may be Join or Leave
  page.on('before-mouse-event', (_e, m) => { if (m.type === 'mouseDown' && o.kind === 'other') pressedInTeams(); if (m.type === 'mouseUp') pressed(); });
  page.on('before-input-event', (_e, i) => { if (i.type === 'keyDown' && (/^(Enter|Space)$/.test(i.code) || i.control && i.shift && i.code === 'KeyH')) pressed(); }); // Teams' own keys for Leave
  zoomKeys(page, () => !!o.chat);
  const looks = setInterval(() => void look(o), 2000);
  // Teams gone from under it: nothing in it answers any more
  page.on('render-process-gone', () => { o.end = CRASHED; page.close(); });
  // Teams draws in the empty page and never leaves it: a site's own window, gone to a Teams page and on, would pass for Teams' (teamsOwn)
  page.on('did-navigate', (_e, url) => { if (!/^about:blank/.test(url)) { o.end = 'gone to another page'; page.close(); } });
  const again = () => { o.end = AGAIN; page.close(); };
  o.main.on('did-navigate', again); o.main.once('destroyed', again); // the second: a call gone the old way took that page, and it is closed with the call
  page.once('destroyed', () => {
    clearInterval(looks);
    o.main.off('did-navigate', again); o.main.off('destroyed', again);
    own.delete(page);
    if (o.call) { o.call.over = true; o.call.undress(); }
    if (o.place && !win.isDestroyed()) { state[o.place] = win.getNormalBounds(); saveState(); }
    if (o.chat && (o.end === AGAIN || o.end === CRASHED) && !win.isDestroyed()) reopen.push({ id: o.chat, draft: o.draft, at: win.getNormalBounds(), min: win.isMinimized(), top: win.isAlwaysOnTop(), asked: false, failed: false });
    log(`${o.call ? 'call window: over' : "Teams' other window: closed"}, ${o.end}`);
    const gone = () => { if (!win.isDestroyed()) win.destroy(); };
    if (o.motion === 'tray' && !win.isDestroyed()) void offScreen(o).finally(gone); else gone(); // its page is gone already: nothing in it to fade
    if (o.end === CRASHED) { callOver(); loadAgain(); } else void ended(); // crashed: the same process as Teams', nothing to ask
    if (o.end === AGAIN && o.main !== teamsPage && status === 'ready') void chatsAgain(); // the present page is loaded already
  });
  void open(o);
  return page;
} });

// Hidden until it is known what it is: a call's has the join screen or the call in it from the start. With neither in 3 s it is a
// plain window of Teams' size and title, and a call's once one shows in it (look). A chat's shows with its header and a
// shared screen's with its stage, in ~1 s; a chat's opened again right after a load took 3.1 s (tried 2026-12-29).
// Asked for just after a Join on a card, or while a call is waited for, it is the call's: up at once in the call's place, Teams
// drawing in it (the day's first took 6 s: at 3 s a plain empty window came and gave way to the call's, 2026-12-30).
async function open(o: Own) {
  const due = teamsOwn(o.page) && (!!wait || callTaken()), most = due ? 15_000 : reopen.length ? 10_000 : 3000;
  if (due) onScreen(o);
  while (!o.kind && !o.place && Date.now() - o.since < most && !o.page.isDestroyed()) { await look(o); if (!o.kind && !o.place) await sleep(50); }
  if (o.kind || o.page.isDestroyed()) return;
  if (!teamsOwn(o.page)) { o.end = 'opened by a site in a tab'; return o.page.close(); }
  o.kind = 'other';
  const was = o.place ? await stand(o) : undefined;
  if (!o.place) o.win.setBounds(o.size);
  const { what } = await callUi(o.page).catch(() => null) ?? {};
  if (o.page.isDestroyed()) return;
  log(`Teams' other window: ${o.place ? `${o.chat ? 'a chat' : 'a shared screen'}, ${Date.now() - o.since} ms` : what || 'nothing in it yet'}`);
  o.win.setTitle(o.page.getTitle());
  o.page.on('page-title-updated', (_e, title) => { if (!o.win.isDestroyed()) o.win.setTitle(title); });
  if (was?.min) o.win.minimize(); else if (was) o.win.showInactive(); else { o.win.show(); if (o.place) o.page.focus(); }
}
// A chat's window, or a shared screen's: Teams' strip off, and to its place, where a load took it from or where the user left the
// last such one. One drawn later than open() waits for (a slow machine) is moved then (look)
async function stand(o: Own) {
  await o.page.insertCSS(NO_BAR, { cssOrigin: 'user' }).catch(() => {});
  if (o.chat && !o.page.isDestroyed()) o.page.setZoomFactor(zoom());
  const i = reopen.findIndex(r => r.id === o.chat), was = i < 0 ? undefined : reopen.splice(i, 1)[0];
  if (!o.win.isDestroyed()) o.win.setBounds(area(o, was?.at));
  if (was?.top && !o.win.isDestroyed()) setOnTop(o.win, true);
  if (was?.draft) void putBack(o, was.draft);
  return was;
}
// What was typed in it before the load, once its editor is there (~1 s after the header)
async function putBack(o: Own, draft: string) {
  for (const end = Date.now() + 15_000; Date.now() < end && own.has(o.page); await sleep(250))
    if (await typedIn(o.page, draft).catch(() => '')) return log("a chat's window: what was typed in it is back");
  log("a chat's window: what was typed in it is not back");
}
// Teams' own strip with the title, right under the window's with the same
const NO_BAR = '#pre-core-title-bar, [data-tid="app-layout-area--title-bar"] { display: none !important; }';
// was, a step lower than another window of Teams' that stands there, and all of it on the screen
function area(o: Own, was: Electron.Rectangle | null = o.place ? state[o.place] : null) {
  const on = (r: Electron.Rectangle | null) => placed(r, o.size, { width: 360, height: 400 }), at = { ...o.win.getNormalBounds(), ...on(was) }, taken = [...own.values()].filter(x => x !== o && !x.win.isDestroyed()).map(x => x.win.getNormalBounds());
  while (taken.some(b => b.x === at.x && b.y === at.y)) { at.x += 28; at.y += 28; }
  return { ...at, ...on(at) };
}
// The chats' windows that went with a load of Teams (F5, a lost session, a crash), opened again once it is there (pageLoad.ts):
// where they stood, the user's own window staying in front. One not asked for (a sign-in page) waits for the next load, once
const AGAIN = 'Teams loaded again', CRASHED = 'the page crashed';
let reopen: { id: string; draft: string; at: Electron.Rectangle; min: boolean; top: boolean; asked: boolean; failed: boolean }[] = [];
export async function chatsAgain() {
  if (!modeHolds()) { reopen = []; return; }
  for (const r of reopen.filter(r => !r.asked)) {
    const drop = () => { reopen = reopen.filter(x => x !== r); };
    r.asked = true; // two looks at one load ask once
    if (await openApart(r.id)) { setTimeout(drop, 10_000); continue; } // not come in 10 s: opened later by the user, it is a new one
    log("a chat's window: Teams did not open it again");
    if (r.failed) drop(); // Teams has no such command any more: each window of its would wait for this one (open)
    r.asked = false; r.failed = true;
  }
}
const tracer = (o: Own) => (what: string) => log(`call trace +${Date.now() - o.since} ms: ${what}`);
function asCall(o: Own) {
  const trace = tracer(o);
  if (o.kind === 'other') o.win.setBounds(callArea()); // it had Teams' size
  o.kind = 'call'; o.chat = o.place = '';
  o.page.setZoomFactor(1); // a chat's had the zoom of Teams
  came();
  o.call = dress(o.win, o.page, { peers: o.main, joined: false, start: () => o.life.joinedAt, cut: () => ({ left: 0, top: 0 }), trace });
  void o.page.insertCSS(NO_BAR, { cssOrigin: 'user' }).catch(() => {});
  onScreen(o);
  o.call.show();
}
// How it comes and goes, by the user's choice (settings.callMotion), as the old way's (calls.ts popOutCall): out of the main
// window, which stays with its chats, out of the button pressed or the tray icon; back into the tray icon, or with a fade
const still = () => systemPreferences.getAnimationSettings().prefersReducedMotion;
function onScreen(o: Own) {
  if (o.shown) return;
  o.shown = true;
  const { win } = o, main = teamsWin.isVisible() && !teamsWin.isMinimized(), button = pressedButton();
  const kind = still() ? 'off' : motionKind(settings.callMotion as Motion, false, main, !!button);
  const from = kind === 'main' ? teamsWin.getBounds() : kind === 'button' ? button : kind === 'tray' ? trayBounds() : null;
  o.motion = from ? kind : 'off';
  tracer(o)(`opens ${o.motion}, the main window ${main ? 'open' : 'closed'}, set ${settings.callMotion}`);
  noTransitions(win);
  if (win.isVisible()) return; // a plain one till now
  const show = () => { if (!win.isDestroyed()) win.show(); };
  if (from) void playMotion(kind === 'tray' ? 'tray' : 'button', true, toRect(from), toRect(win.getContentBounds()), { hide() {}, show }); else show();
}
async function offScreen(o: Own) {
  const { win, motion } = o, icon = motion === 'tray' && trayBounds();
  if (still() || motion === 'off' || !win.isVisible() || win.isMinimized()) { /* no motion */ }
  else if (icon) await playMotion('tray', false, toRect(icon), toRect(win.getContentBounds()), { hide: () => win.hide(), show() {} });
  else await fadeOut(win, 150);
  if (!win.isDestroyed()) win.hide();
}
async function look(o: Own) {
  // nothing is read from a site's own window, which a site in a tab may open too: its page could name a chat of the user's and pass for it (showChat, reopen)
  if (o.busy || !teamsOwn(o.page)) return;
  o.busy = true;
  try {
    const ui = await callUi(o.page).catch(() => null);
    if (!ui || !own.has(o.page)) return; // no answer: as it was
    // each time: with someone added to a one-on-one there is another chat in it
    if (o.kind !== 'call') {
      const plain = o.kind === 'other' && !o.place;
      o.chat = await currentChatId(o.page).catch(() => '') || o.chat; o.place = o.chat ? 'chatBounds' : ui.content ? 'contentBounds' : o.place;
      if (o.chat) o.draft = await typedIn(o.page).catch(() => o.draft);
      if (plain && o.place) await stand(o);
      if (!ui.join && !ui.hangup) return;
      asCall(o);
    }
    const calls = await callStates(), was = o.life, rest = [...own.values()].filter(x => x !== o && x.kind === 'call'), now = Date.now();
    if (!own.has(o.page) || o.call!.over) return;
    o.hangup = ui.hangup;
    const inMain = calls ? left(calls) : 0;
    o.life = life(was, { ...ui, calls, settled: settledNow(), pressedAt: o.pressedAt, hung: inMain + rest.filter(x => x.hangup).length, joined: inMain + rest.filter(x => x.life.joinedAt && !x.life.overAt).length }, now);
    if (!was.joinedAt && o.life.joinedAt) log(`call window: joined, ${Date.now() - o.since} ms after it was asked for`);
    if (!was.overAt !== !o.life.overAt) {
      log(`call window: Teams' hang-up button ${o.life.overAt ? `gone, ${byPress(o.life.overAt, o.pressedAt) ? "the user's press" : 'no press'}` : 'back'}, calls ${calls?.join() ?? '?'}`);
      if (o.life.overAt) setTimeout(() => void look(o), 650); // left by a press: it closes then (life)
    }
    callState(o.win, o.life.joinedAt, !!o.life.overAt);
    if (o.life.close) void leave(o, `closed with no call, ${now - o.life.overAt} ms after its end`);
  } catch (e) { log('call window:', errorText(e)); } finally { o.busy = false; }
}
// Teams' own Leave first, waited for: a page closed before Teams has left kept the user in the meeting for the others (2026-12-18)
async function leave(o: Own, why: string) {
  if (o.end !== 'by Teams') return; // going already
  o.end = why;
  if (o.call) { o.call.over = true; callState(o.win, o.life.joinedAt, true); } // the pill goes at once
  if (held) o.motion = 'off'; // the app quits: no time for it
  await Promise.all([o.win.isDestroyed() ? null : offScreen(o), o.hangup ? hangUp(o.page, true).catch(() => false) : null]);
  if (!o.page.isDestroyed()) o.page.close();
}
const GONE = 'its window gone';
// The last call's window gone: what waited for its end (Teams' page loaded anew, it may be) runs once Teams has left the call. Its word of
// the leave goes out 0.1 s after the call is gone from its page (tried 2026-12-29): a second for it
async function ended() {
  await sleep(1000);
  if (held) return; // the app quits
  for (let i = 0; i < 10 && !ownCalls(); i++, await sleep(300)) if (!(await callStates())?.length) { if (!ownCalls()) callOver(); return; }
  if (ownCalls()) return;
  given = 0; // the one left in the main window is the call now
  if (await expectCall(GONE) === 'none') callOver(); // its end came late
}

// ---------- which way a call goes, in Teams' mode ----------
// Teams asks for the call's window itself, at the join screen or as the call is taken. A call it has with no window of its own is
// 2 s later taken off its plate over a chat ("return to the call"), which may ask for one, and 2 s after that goes the old way
// (calls.ts popOutCall). No plate found is the same wait.
export function nextStep(s: { alone: boolean; aloneAt: number; pressedAt: number; now: number }): 'wait' | 'plate' | 'old' | 'done' {
  if (!s.alone) return s.aloneAt ? 'done' : 'wait';
  if (s.now - (s.pressedAt || s.aloneAt) < 2000) return 'wait';
  return s.pressedAt ? 'old' : 'plate';
}
// A window just asked for: in 3 s it is known whose, unless its call is drawn late (7 s on, on a slow machine)
const asked = () => [...own.values()].some(o => !o.kind || o.kind === 'other' && !o.place && Date.now() - o.since < 15_000);
export const ownMode = () => ownWindow(callPage) || !oldPage() && modeHolds(); // a call goes to Teams' own window; not beside one gone the old way
// The calls left in the main window beside one in its own (waitCall), not looked for again while they last. Only a window with Teams'
// hang-up button has a call for certain: one at its join screen, or not known yet, took the place of a call left there
let given = 0;
const left = (calls: number[]) => (given = Math.max(0, Math.min(given, taken(calls) - [...own.values()].filter(o => o.hangup).length)));
// More calls than windows, or a call screen in the main page with no window at all; null: Teams does not say
async function alone(): Promise<boolean | null> {
  const calls = await callStates().catch(() => null);
  if (calls && taken(calls) - ownCalls() > left(calls)) return true;
  return !ownCalls() && await inCall().catch(() => false) || (calls ? false : null);
}
// A call is on its way: its window waited for, 15 s at most, one wait at a time. since: when it was asked for (the card's press);
// before: the chat the user was in, which Soroka's own join left. 'none': no call came of it.
let wait: { until: number; since: number; before?: LeftOff; end: Promise<'came' | 'old' | 'none'> } | null = null;
export function expectCall(why: string, before?: LeftOff, since = Date.now()): Promise<'came' | 'old' | 'none'> {
  if (wait) { wait.until = Date.now() + 15_000; wait.before ??= before; return wait.end; }
  const w = wait = { until: Date.now() + 15_000, since, before, end: Promise.resolve('none' as 'came' | 'old' | 'none') };
  return w.end = waitCall(why, w).finally(() => { wait = null; });
}
async function waitCall(why: string, w: NonNullable<typeof wait>): Promise<'came' | 'old' | 'none'> {
  for (let aloneAt = 0, pressed = 0;; await sleep(250)) {
    if (!ownMode()) return 'old'; // gone the old way meanwhile
    if ([...own.values()].some(o => o.kind === 'call' && o.since >= w.since)) {
      const { before, since } = w;
      if (before) void serial(() => backTo(before, () => touchedAt > since)).catch(e => log('call: back to the chat:', errorText(e)));
      return 'came';
    }
    const is = asked() ? null : await alone(), now = Date.now();
    if (is) aloneAt ||= now;
    const step = is === null ? 'wait' : nextStep({ alone: is, aloneAt, pressedAt: pressed, now });
    if (step === 'done' || (!is && !asked() && now > w.until)) return 'none';
    if (step === 'plate') {
      pressed = now;
      log(`call window: none asked for (${why}), Teams' plate ${await callBack(teamsPage).catch(() => false) ? 'pressed' : 'not there'}`);
    }
    if (step === 'old') {
      if (why !== GONE) missed(); // that one had its window
      log(`call window: none asked for (${why}), ${ownCalls() ? 'the call stays in the main window: its page has the other one too' : 'the old way'}`);
      if (ownCalls()) { given++; showTeams(); } else void popOutCall(why, false, w.before).catch(e => log('call:', errorText(e)));
      return 'old';
    }
  }
}
// calls.ts onCall: Teams' call screen or its plate in the main page
export const callSeen = (why: string) => alone().then(is => { if (is && ownMode()) void expectCall(why); });
// A press in Teams may have begun a call that shows nothing in the main page: looked at once, 3 s after the last one (teamsWindow.ts)
let pressLook: NodeJS.Timeout | undefined;
export function pressedInTeams() {
  if (!ownMode()) return;
  clearTimeout(pressLook);
  pressLook = setTimeout(() => void callSeen('a press in Teams'), 3000);
}
// Quitting in a call: held till Teams has left it, a second at most, and a second more: its page sends the leave 0.1 s after the call
// is gone from it, and cut off there the user stayed in the meeting for the others (tried 2026-12-29). main.ts exits 3 s on whatever happens
let held = false;
app.on('before-quit', e => {
  if (held || !own.size) return;
  held = true;
  e.preventDefault();
  void Promise.race([Promise.all([...own.values()].map(o => leave(o, 'the app quits'))), sleep(1000)]).then(() => sleep(1000)).then(() => app.quit());
});
