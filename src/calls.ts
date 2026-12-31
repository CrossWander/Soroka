// Calls and meetings: the ring card, the call in a window of its own, its compact view, sharing a screen
import { BaseWindow, BrowserWindow, desktopCapturer, globalShortcut, nativeImage, powerMonitor, screen, shell, systemPreferences } from 'electron';
import * as teams from './teams';
import { TEAMS_PAGE } from './teams';
import * as teamsUi from './teamsUi';
import * as teamsCalls from './teamsCalls';
import { built, handle, logged, log, errorText, serial, state, saveState, settings, APP_ICON, preload } from './base';
import { t } from './i18n';
import { cardWindow, setMini, raiseMini, setRingCard, toast, ding } from './toast';
import { settledNow, onNetChange, online, answers } from './network';
import { callName, meetingOn, joinedLately, callStarted, keyGate, meetingCardDue } from './callTimes';
import * as store from './store';
import { missedCalls } from './storeMap';
import { quiet, screenBusy } from './filters';
import { showTeams, openInTeams, teamsView, teamsWin, teamsPage, newTeamsPage, adoptTeamsPage, pressAt } from './teamsWindow';
import { status, chatsAway, chatsBack, backFromCall } from './pageLoad';
import { windowsLetIn } from './callMode';
import { closeSettings } from './panel';
import { card, speakerHold, tuck, tucked, untucked, onScreens, type Rect, type Side } from './compact';
import { linkReady, takeLink } from './linkHandler';
import { teamsArg } from './mailbox';
import { noTransitions, playMotion, fadeOut, toRect } from './callMotion';
import { motionKind, type Motion } from './shared/motion';
import { trayBounds, refreshTray } from './tray';
import { quitting } from './main';
import { pushStrip } from './titleBar';
import { oldPage, ownMode, expectCall, callSeen } from './callWindow';
import { onTopItem } from './onTop';
import { clearWindow } from './clearWindow';
import { placeControls, shareAct, shareBegins, sharingInMini } from './ownShare';

// Teams rings in its own page; the app mirrors that toast — who calls, and Teams' own buttons — in a window of its own
// at the bottom right, above the other cards (toast.ts placeRing), for as long as Teams rings. Teams shows a started meeting for a few seconds only: the app keeps it
// 5 minutes (not during a call), and "Join" then goes through the meeting chat. Accepting or joining shows the Teams window with the call.
// live: Teams still shows its toast. at, chatId: Soroka's own meeting card (meetingLook). ponytail: calling() (pageLoad.ts) and
// trimRam (memory.ts) take the card for a ring too, so a reload or a trim waits until it goes (10 minutes after it came
// at most); ring && !ring.chatId there if that matters
// now, link, until: the card of a meeting from the mail's calendar (mailMeetingCard): no call to pageLoad.ts calling()
type RingCard = teamsCalls.Ring & { live: boolean; at?: string; chatId?: string; now?: boolean; link?: string; until?: number };
export let ring: RingCard | null = null;
let under: RingCard | null = null; // the mail's card a ring took the place of: back once that ring is over (closeRing)
let ringWin: BrowserWindow | null = null;
let ringTimer: NodeJS.Timeout | undefined;
let ringHidden = ''; // the caller whose toast the user hid with its cross: not shown again while that call rings
let took: { title: string; at: number; chat?: string } = { title: '', at: 0 }; // the call or meeting the user took on the ring card (ringAction): its name for state.calls; chat: the meeting's
export const callTaken = () => Date.now() - took.at < 15_000; // its window is on the way (callWindow.ts open)
export function onRing(r: teamsCalls.Ring | null) {
  if (r) {
    if (r.title === ringHidden) return;
    if (!ring?.live) log(`ring: ${r.kind}, buttons: ${r.buttons.map(b => (b.reject ? 'reject' : 'other')).join('/')}, tids: ${r.outline.slice(0, 400)}`);
    clearTimeout(ringTimer);
    if (ring?.now) under = ring;
    ring = { ...r, live: true };
    return showRing();
  }
  ringHidden = '';
  if (!ring?.live) return;
  log(`ring over: ${ring.kind}`);
  if (ring.kind === 'call') return closeRing(); // answered, declined, missed or taken on another device
  // during a call a meeting's Join works only on Teams' toast, in the call's page: kept, it would open the meeting's chat in
  // the chats page, which waits unloaded (the second Teams), or join unseen in the hidden window (2026-12-16)
  if (callWin) return closeRing();
  ring.live = false;
  showRing();
  ringTimer = setTimeout(closeRing, 5 * 60_000);
}
const ringView = () => ring && { kind: ring.kind, title: ring.title, message: ring.message, live: ring.live, buttons: ring.buttons, at: ring.at, now: ring.now };
function showRing() {
  if (ringWin) return ringWin.webContents.send('ring', ringView());
  const win = ringWin = cardWindow({ title: t('call.window') });
  win.loadFile(built('call'));
  win.webContents.on('did-finish-load', () => win.webContents.send('ring', ringView())); // also after a reload (a language change)
  win.on('closed', () => { if (ringWin === win) { ringWin = null; setRingCard(null); } });
}
handle('ring:size', (_e, height: number) => { // bottom right with the other cards, above them (toast.ts placeRing)
  if (!ringWin) return;
  setRingCard(ringWin, height);
  ringWin.setAlwaysOnTop(true, 'screen-saver'); // above full-screen windows too, like Teams' own call toast
  ringWin.showInactive();
  raiseMini(); // the call's compact view stays over it (toast.ts)
});
// The button a call started from, for the 'button' motion (settings.callMotion, motionKind): the card pressed (its window, read
// before it closes), else the user's last press in the main window's Teams as a 44 × 44 square around it; under 10 s old
let cardPress: { rect: Electron.Rectangle; at: number } | null = null;
export const pressedAt = () => Math.max(pressAt?.at ?? 0, cardPress?.at ?? 0);
export function pressedButton(): Electron.Rectangle | null {
  const now = Date.now(), p = pressAt, card = cardPress;
  cardPress = null;
  if (card && now - card.at < 10_000) return card.rect;
  return p && now - p.at < 10_000 ? { x: Math.round(p.x) - 22, y: Math.round(p.y) - 22, width: 44, height: 44 } : null;
}
function closeRing() {
  clearTimeout(ringTimer);
  const back = under;
  ring = under = null;
  if (back && Date.now() < back.until! && !inMeeting(back.title)) showMail(back);
  else ringWin?.destroy(); // close() takes a few ms: a card sent to it meanwhile went with it
  linkReady(); // a Teams link that waited for the ring
}
async function ringAction(i: number) {
  const r = ring;
  const b = r?.buttons[i];
  if (!r || !b) return closeRing();
  const arg = r.link && teamsArg(r.link);
  if (arg && callWin) throw new Error(t('err.linkInCall')); // the card says it and stays: pressed again once the call is over
  // No answer from Teams (a hung Wi-Fi): its window would come empty, the load after it fail, and the meeting go with the card
  // (tried 2026-12-31). A ring in Teams itself is answered as it is, and a meeting elsewhere is the browser's.
  if (!b.reject && !r.live && (arg || !r.link)) {
    if (!(await answers())) { log('meeting card: no answer from Teams, it stays'); throw new Error(t('err.noNet')); }
    if (ring !== r) return; // closed meanwhile, or a call rings over it
  }
  if (r.link) { // the mail's meeting: its own link, as one clicked in the mail
    log(`meeting card: the mail's, join ${arg ? 'in Teams' : 'in the browser'}`);
    if (arg) took = { title: r.title, at: Date.now() };
    closeRing();
    return arg ? takeLink(arg) : shell.openExternal(r.link);
  }
  if (!b.reject && (r.chatId || teamsCalls.joins(b.label))) took = { title: r.title, at: Date.now(), chat: r.chatId }; // a join, not a reply by message
  if (!b.reject && ringWin && !ringWin.isDestroyed()) cardPress = { rect: ringWin.getBounds(), at: Date.now() }; // the call comes out of it
  const since = Date.now();
  let joined = false, before: teams.LeftOff | undefined;
  // the chat the user was in read first: the call window, opening right after, would find the meeting's still on screen; keepLeft
  // guards the watcher's copy
  const join = (f: () => Promise<boolean>) => serial(async () => { before = await teams.leftOff().catch(() => undefined); return teams.keepLeft(f); });
  try {
    // in the page Teams rings in: the main one, or the one gone to a call window. Not through serial(): a call cannot wait for a summary that reads history
    if (r.live) await teamsCalls.ringClick(i, oldPage());
    // the meeting card: its chat opened by id and Teams' Join pressed there
    else if (r.chatId) {
      if (!b.reject) {
        log('meeting card: join');
        joined = await join(() => teamsCalls.joinById(r.chatId!));
      }
    } else if (!b.reject) joined = await join(() => (r.chat ? teamsCalls.joinById(r.chat) : teamsCalls.joinMeeting([r.title, ...r.message.split(' · ')])));
  } catch (e) { showTeams(); throw e; } // the card stays and says why; Teams' own buttons are in its window

  // Taken or joined here: the call window at once, Teams joining in it, not when its call screen shows (a meeting started in
  // a group chat came ~10 s on as Teams' plate over the chat, the chats window shown meanwhile: 2026-12-10). Another button
  // (a reply by message): Teams' window, if no call window came in 5 s. In Teams' own mode its window is waited for (callWindow.ts).
  const early = teamsCalls.earlyWindow({ reject: !!b.reject, live: r.live, meeting: !!r.chatId, label: b.label, joined });
  if (early && ownMode()) void expectCall(`card: ${r.kind}`, before, since).then(got => { if (got === 'none') showTeams(); });
  else if (early && !callWin)
    void popOutCall(`card: ${r.kind}`, true, before).catch(e => log('call:', errorText(e)));
  else if (!b.reject) {
    if (!r.live && !joined) log('meeting card: join not found, Teams\' window instead'); // it shows the meeting chat
    setTimeout(() => { if (!callWin) showTeams(); }, 5000);
  }
  if (!ring?.now) closeRing(); // now: this ring is over already, the mail's card back in its place
}

// ---------- the meeting card: when someone joins a recurring meeting the user goes to ----------
// Teams says nothing of a scheduled meeting's start (only of one started in a group chat: 2026-12-09); its chat gets an
// Event/Call message when the first one joins (2026-12-10: 09:29:48, the user's own join 35 s later). Looked for from 15
// minutes before the start till its scheduled end, in the chats of the series the user joined lately. In the call card's
// window (showRing), with Join; not during a call or over a ring; in quiet hours and over a full-screen app too, as a call.
// Gone 10 minutes on, with ✕, or when the call window opens.
// ponytail: once per occurrence in memory; a restart while the meeting goes on shows it again
const meetingsShown = new Map<string, number>(); // when
// when the last call window closed (meetingCardDue); its call began at Teams' call screen (callJoined: a meeting's join
// screen is no call yet, it may open minutes early), or at a ring taken in it on the card (took: a meeting joined during a call)
let callEnded = 0, callJoined = 0;
async function meetingLook() {
  if (!settings.meetingCard || status !== 'ready' || callWin || ring) return;
  const now = Date.now();
  for (const c of store.meetings()) {
    const o = meetingOn(c.meeting!, new Date(now)), key = `${c.id}|${o?.start}`;
    if (!o || now < o.start - 15 * 60_000 || now >= o.end || meetingsShown.has(key) || !joinedLately(c.meeting!, c.title, state.calls, now)) continue;
    const started = callStarted(await store.callsIn(c.id, o.start - 15 * 60_000) ?? []);
    if (started === undefined || callWin || ring) continue; // not yet, or a call came meanwhile
    if (!meetingCardDue(started, callEnded, Math.max(callJoined, took.at))) { meetingsShown.set(key, now); continue; } // the user was in it: left early, or its end came late
    meetingsShown.set(key, now);
    const at = new Date(started).toTimeString().slice(0, 5);
    log(`meeting card: shown, started ${at}`);
    ring = { kind: 'meeting', title: c.title, message: '', buttons: [{ label: t('call.join'), reject: false }], outline: '', live: false, at, chatId: c.id };
    showRing();
    ringTimer = setTimeout(closeRing, 10 * 60_000);
    return;
  }
}
// the meeting chats of the chats' last read; a meeting's call events from Teams' data only in its window. A throw in a
// main-process timer would be Electron's error dialog.
setInterval(() => void meetingLook().catch(e => log('meeting card:', errorText(e))), 15_000);

// The same card for a meeting of the work mail's calendar at its start (mail.ts remind): «Зараз», Join through its link.
// Nothing holds it back, a call neither. true: shown, now or since the start, or meetingLook's card of the same chat is up
// (one gone before the start does not count); false: another ring is up, to be tried again. Gone 10 minutes after the
// start, with ✕, or once the call window has that meeting.
export function mailMeetingCard(m: { title: string; line: string; link?: string; chat: string; start: number }) {
  const key = `${m.chat}|${m.start}`; // no chat (not a Teams meeting): mail.ts keeps what it showed
  if (m.chat && (ring?.chatId === m.chat || (meetingsShown.get(key) ?? 0) >= m.start)) return true;
  if (Date.now() - took.at < 30_000 && (took.title === m.title || m.chat && took.chat === m.chat)) return true; // just joined on that card: no call window yet (inMeeting)
  if (ring) return false;
  if (m.chat) meetingsShown.set(key, Date.now());
  log(`meeting card: the mail's, shown${m.link ? '' : ', no link'}`);
  showMail({ kind: 'meeting', title: m.title, message: m.line, buttons: m.link ? [{ label: t('mail.join'), reject: false }] : [], outline: '', live: false,
    now: true, link: m.link, until: m.start + 10 * 60_000 });
  ding(true);
  return true;
}
function showMail(card: RingCard) {
  ring = card;
  showRing();
  ringTimer = setTimeout(closeRing, card.until! - Date.now());
}
// The call window is that meeting's, by its page's title
export const inMeeting = (subject: string) => !!subject && !!callPage && !callPage.isDestroyed() && callName(callPage.getTitle()) === subject;

// ---------- a call in a window of its own, as in the Teams app ----------
// The call lives in the Teams page, so the whole page moves to the call window, and the main window gets a fresh page
// for the chats, loaded when something needs it (pageLoad.ts chatsBack). It moves already at a meeting's join screen, as Teams' own
// app opens its meeting window there. The window closes when the call ends, closing it leaves the call.
export let callWin: BaseWindow | null = null;
export let callPage: Electron.WebContents | null = null;
export function onCall(on: string) { // either page may report: the main one a call starting, the call window's one its end
  if (ownMode()) { if (on) void callSeen(on); return; } // Teams' own window: followed by its page (callWindow.ts); this may be its plate over a chat
  // a start only from the chats window's page: the call window's, in its last second after closing, took that page to a
  // second call window and closed the one with the call (2026-12-08)
  if (on && !callWin) void teamsCalls.inCall().catch(() => false)
    .then(main => (main ? (callWin ? undefined : popOutCall(on)) : log(`call: ${on} not in the chats window's page: left`))).catch(e => log('call:', errorText(e)));
  else if (on) {
    log(`call trace: Teams' call screen there (${on})`);
    if (!callJoined && !on.startsWith('prejoin-')) callJoined = Date.now();
    screenGone = false; pushStrip();
  }
  // looked at again 10 s on in a call's first minute: between the join screen and the call itself neither may be in the page
  // for a moment, and Teams took its call screen out of the page for 3.6 s right after a call was taken (2026-12-08: the
  // window closed, the call with it). Later 3 s on, and at once when Teams has gone to the chat, as after every call's end:
  // the call window else stood as a second chats window (8 s, 2026-12-09). Sound alone is looked at again (teamsCalls.endLook):
  // Teams' end-of-call tone plays a moment after the call. A page that does not answer in 5 s counts as ended.
  else if (!on && callWin) {
    const late = Date.now() - callSince > 60_000, page = callPage, win = callWin;
    log(`call trace: Teams' call screen gone, looked at again ${late ? 3 : 10} s on`);
    screenGone = true; pushStrip(); // the pill goes at once (2026-12-18: «Дзвінок триває» 10 s after the user hung up)
    clearTimeout(endTimer); endTimer = setTimeout(endIfOver, late ? 3_000 : 10_000); // one look at a time
    if (late && page && settledNow()) void teamsCalls.afterCall(page).then(chat => {
      if (chat && callWin === win && !joining()) { log('call: over, Teams went to the chat'); endCall(); }
    }, () => {});
  }
}
let endTimer: NodeJS.Timeout | undefined, screenGone = false;
// A ring taken on the card during this call (a meeting joined): Teams goes to the meeting's chat in the call's page, its join
// screen ~10 s on — not the call's end for 30 s (2026-12-14: the window closed, the join with it)
const joining = () => took.at > callSince && Date.now() - took.at < 30_000;
// No network, or just back: Teams' call screen may go while the call reconnects; looked at again once it has settled
// (network.ts, 30 s for Teams to join again). A look of a call whose window closed meanwhile ends nothing: the next call's
// window may be up, its call screen not yet (2026-12-16).
function endIfOver() {
  if (!callWin) return;
  if (!settledNow()) { endTimer = setTimeout(endIfOver, 10_000); return; }
  if (joining()) { endTimer = setTimeout(endIfOver, 5_000); return; }
  // this call's window, not its page: the page comes back as the chats page and may go to the next call (takeBack)
  const page = callPage, win = callWin;
  void Promise.race([page?.executeJavaScript(`!!document.querySelector(${JSON.stringify(teamsCalls.CALL_UI)})`).then(ui => teamsCalls.endLook(!!ui, !!page?.isCurrentlyAudible())),
    new Promise<'over'>(r => setTimeout(() => r('over'), 5000))]).then(look => {
    if (callWin !== win) return;
    if (look === 'again') endTimer = setTimeout(endIfOver, 5_000);
    else if (look !== 'on') { log('call: over, no call screen in its page (or no answer in 5 s)'); endCall(); } // or no page to look at
  }, () => { if (callWin === win) { log('call: over, its page did not answer'); endCall(); } });
}
let endCall = () => { callWin?.close(); }; // the call window's own, set by popOutCall
// ---------- others' video in the call ----------
// Off and back from the compact view, the tray's menu or the call's own bar, in one click; off by itself on a weak
// connection (popOutCall). othersOff: as Soroka last left it, for the button's look. Teams' own View → «Другие видео» flips
// it unseen: a press finding it so already takes Teams' word, the state follows. Each call starts with it on. A call with no
// such switch in Teams (its test call), or a Teams menu open over it ('busy'), says so on a card to the user's press, not
// to the weak connection's own try (auto), which looks again.
export let othersOff = false;
export async function othersVideo(off: boolean, why: string, auto = false) {
  const page = callPage;
  if (!page) return 'missing';
  const r = await teamsCalls.setIncomingVideo(page, off ? 'off' : 'on').catch(e => `failed: ${errorText(e)}`);
  if (callPage !== page) return r;
  if (r === 'off' || r === 'on' || r === 'already') othersOff = off;
  log(`call: others' video ${off ? 'off' : 'on'} (${why}): ${r}`);
  if ((r.startsWith('missing') || r === 'busy') && !auto) toast({ title: t(r === 'busy' ? 'others.busy' : 'others.missing'), message: '' }); // the log has where it stopped
  refreshTray();
  miniLook?.();
  plaque?.();
  return r;
}
// the plaque over the call in its window (teamsCalls.othersPlaque): its click, through the page's binding (pageLoad.ts watch);
// 'share': its second button's
export const othersClick = (what: string) => { if (callWin) void (what === 'share' ? hideShare(!shareHidden, 'the call window') : othersVideo(!othersOff, 'the call window')); };
// A shared screen on Teams' stage hidden and back, its stream not brought in meanwhile (teamsCalls.hideShare; the log's
// "call net" tells). Each call starts with it shown, and its page goes back to the chats so.
let shareHidden = false;
async function hideShare(hide: boolean, why: string) {
  const page = callPage;
  if (!page) return;
  measure?.(); // the time till now, as it was; not waited for: the button acts at once
  const r = await teamsCalls.hideShare(page, hide).catch(e => (log('call: shared screen:', errorText(e)), null));
  if (r === null || callPage !== page) return;
  shareHidden = hide;
  log(`call: shared screen ${hide ? 'hidden' : 'shown'} (${why}): ${r}`);
  plaque?.();
}
let measure: (() => void) | null = null; // the call's traffic since the last look, to the log; set by popOutCall
let plaque: (() => void) | null = null; // shows it as othersOff is now; set by popOutCall while its page is in the call window
// the network gone during a call: its video goes off once it is back (Teams' indicator may never say Bad: 2026-12-16)
let netDropAt = 0;
onNetChange(() => { if (callWin && !online()) netDropAt = Date.now(); });
// Teams' left rail and title bar in the main page, in px: what the call window crops off its left and top (popOutCall).
// Measured while Teams is idle, 10 s after a load (pageLoad.ts), as at a call's start it answers 1.5–3 s late, and at each look
// at a call. The rail folded (Ctrl+\, the button in Teams' header) is there 0 px wide: nothing to crop on the left; taken for a
// page with no rail, its 68 px went off the call itself (2026-12-28). Not measured: said once in a row.
let crop = { left: 68, top: 48 }, cropLost = false;
export const measureCrop = (page = teamsPage) => {
  const lost = (why: string) => { if (!cropLost) log(`call: crop not measured, ${why}: kept ${crop.left}×${crop.top}`); cropLost = true; };
  return page.executeJavaScript(`(() => {
  const r = document.querySelector('[data-tid="app-layout-area--nav"]')?.getBoundingClientRect(), h = document.querySelector('[data-tid="title-bar"]')?.getBoundingClientRect();
  return r && h?.height ? { left: r.width ? Math.round(r.right) : 0, top: Math.round(h.bottom) } : null; })()`)
    .then((c: typeof crop | null) => { if (c) { const z = page.getZoomFactor(); crop = { left: Math.round(c.left * z), top: Math.round(c.top * z) }; cropLost = false; } else lost('no rail or header in the page'); }, e => lost(errorText(e))).then(() => crop);
};
// where the user left it, if that is still on a screen; the first time in the middle, as Teams' own. Never smaller than
// Teams' join screen needs without scrolling (the camera, the microphone and camera settings, Join): 820 × 560 was not (2026-11-24)
export const callArea = () => placed(state.callBounds, { width: 1200, height: 820 }, { width: 1000, height: 760 });
// was: where the user left it; first: its size the first time; min: the least (Teams' other windows: callWindow.ts area)
export function placed(was: Electron.Rectangle | null, first: Electron.Size, min: Electron.Size): { x?: number; y?: number; width: number; height: number } {
  const wa = was && screen.getDisplayMatching(was).workArea;
  const seen = wa && was.x < wa.x + wa.width && was.x + was.width > wa.x && was.y < wa.y + wa.height && was.y + was.height > wa.y;
  const area = seen ? wa : screen.getPrimaryDisplay().workArea;
  const width = Math.min(Math.max((seen ? was : first).width, min.width), area.width), height = Math.min(Math.max((seen ? was : first).height, min.height), area.height);
  return { width, height, ...(seen ? { x: Math.max(area.x, Math.min(was.x, area.x + area.width - width)), y: Math.max(area.y, Math.min(was.y, area.y + area.height - height)) } : {}) };
}
// What a call's window has whichever way it came (popOutCall; Teams' own: callWindow.ts), from its making to its end: the call's
// name and its entry of the day, the user's hands on it, the red dot, the keys, the compact view, the two buttons (show), the weak
// network's look and the traffic line. page: the one drawn in it; peers: the one the call's connections are in; start: when the
// call began, 0 while it is no call yet. A second call's window gives the first one's its place back when it goes.
export type Dressed = { hands: { key: number; click: number; pointer: number }; over: boolean; show(): void; undress(): void }; // pointer: moved or scrolled over it
type Kept = { win: BaseWindow; page: Electron.WebContents | null; since: number; joined: number; gone: boolean; othersOff: boolean; shareHidden: boolean;
  plaque: (() => void) | null; measure: (() => void) | null; before: Kept | null };
let behind: Kept | null = null; // the call before this one, on hold, and the one before that
export function dress(win: BaseWindow, page: Electron.WebContents, o: { peers: Electron.WebContents; joined: boolean; start: () => number; cut: () => { left: number; top: number };
  trace: (what: string) => void }): Dressed {
  if (ring && !ring.live && !ring.now) closeRing(); // a meeting card, Teams' toast gone: its call came, or its Join would miss (onRing)
  const first: Kept | null = callWin && { win: callWin, page: callPage, since: callSince, joined: callJoined, gone: screenGone, othersOff, shareHidden, plaque, measure, before: behind };
  behind = first;
  miniWin?.close(); // the first call's compact view: this one's comes as it is minimized
  const since = callSince = Date.now();
  callWin = win; callPage = page;
  callJoined = o.joined ? since : 0; screenGone = false;
  othersOff = shareHidden = false; plaque = measure = null;
  pushStrip(); // the call's pill (titleBar.ts), from its join
  win.removeMenu();
  for (const [e, what] of [['show', 'shown'], ['hide', 'hidden'], ['minimize', 'minimized'], ['restore', 'restored']]) win.on(e as 'show', () => o.trace(`call window ${what}`));
  // the call's name for state.calls: the ring card's when the user took it there (30 s at most before), else the page's
  // title while the call goes on — Teams' route's, which may still name a chat read before the call; "Microsoft Teams"
  // alone never replaces a name (callName '')
  const card = Date.now() - took.at < 30_000 ? took.title : '';
  let title = card || callName(page.getTitle()), recorded = false;
  const joined = () => { if (ring?.now && ring.title === title) closeRing(); }; // the mail's meeting, entered past its card
  const named = (_e: Electron.Event, text: string) => { if (!call.over && !card) { title = callName(text) || title; joined(); } };
  joined();
  page.on('page-title-updated', named);
  // once per call window, a minute long at least (a join screen opened and left: none). Windows signing out or shutting
  // down sends the window session-end, not close.
  const record = () => {
    const start = o.start();
    if (recorded || !start || Date.now() - start < 60_000) return;
    recorded = true;
    state.calls.push({ start, end: Date.now(), title, ...(card ? { card: true } : {}) });
  };
  win.on('session-end', () => { record(); saveState(); });
  const keyed = (_e: Electron.Event, i: Electron.Input) => { if (i.type === 'keyDown') call.hands.key = Date.now(); };
  const moused = (_e: Electron.Event, m: Electron.MouseInputEvent) => {
    if (m.type === 'mouseDown') call.hands.click = Date.now(); else if (m.type === 'mouseMove' || m.type === 'mouseWheel') call.hands.pointer = Date.now();
  };
  page.on('before-input-event', keyed);
  page.on('before-mouse-event', moused);
  // A weak connection (settings.poorNetVideo): the first time Teams marks it Poor or Bad in this call, or the network drops
  // in it, others' video goes off and a card says so, with a way back; once a call, whatever came of it, so video the user
  // turned back on stays on. Off by the user already: nothing to do.
  // 'busy' (a menu open) and the user's hands on the window (handsOff: a key, a click, the pointer) wait for the next look;
  // the first wait for the hands is logged, to tell it from Teams never marking Bad.
  let netDone = false, netBusy = false, netHeld = false;
  const net = setInterval(async () => {
    if (netDone || netBusy || !settings.poorNetVideo || callWin !== win) return; // the call before it, on hold: not now
    if (othersOff) { netDone = true; return; }
    netBusy = true;
    try {
      const dropped = teamsCalls.netDropped(netDropAt, since, Date.now());
      if ((!dropped && !(await teamsCalls.callNetBad(page).catch(() => false))) || call.over || win.isDestroyed()) return; // closed meanwhile
      if (!teamsCalls.handsOff({ now: Date.now(), inputAt: Math.max(...Object.values(call.hands)), focused: win.isFocused(), minimized: win.isMinimized() })) {
        if (!netHeld) { netHeld = true; log('call: weak network: waiting, the call window is in use'); }
        return;
      }
      const r = await othersVideo(true, dropped ? 'the network dropped' : 'weak connection', true);
      if (r === 'busy') return;
      netDone = true;
      if (r === 'off') toast({ title: t('toast.poorNet'), message: t('toast.poorNetText'), long: true, actions: [{ label: t('toast.poorNetOn'),
        run: () => { if (callWin === win) void othersVideo(false, 'the card'); } }] }); // this call's: its page may come back for the next
    } finally { netBusy = false; }
  }, 5000);
  // What the call brings in, every 20 s and at each press of «hide the shared screen» (teamsCalls.netLine), with the shared
  // screen and others' video as they were: the log tells whether hiding a shared screen lowers it, before Soroka hides one by
  // itself on a weak network (2026-12-18). Under a second since the last look: too short to count, left to the next one
  let netSeen: teamsCalls.NetSnap | undefined, netSeenAt = 0;
  const count = measure = () => {
    const hidden = shareHidden;
    void teamsCalls.callIn(o.peers, page).then(cur => {
      const ms = Date.now() - netSeenAt;
      if (ms < 1000) return;
      const line = teamsCalls.netLine(netSeen, cur, ms);
      netSeen = cur; netSeenAt = Date.now();
      if (line && !call.over) log(`call net: ${line}; shared screen ${!cur.share ? 'none' : hidden ? 'hidden' : 'shown'}, others' video ${othersOff ? 'off' : 'on'}`);
    }, () => {});
  };
  const traffic = setInterval(count, 20_000);
  // as Teams' own: out of screenshots and of a shared screen, a red dot on the taskbar button, the compact view while minimized
  win.setContentProtection(true);
  callKeys();
  win.setOverlayIcon(CALL_DOT, t('call.on'));
  win.on('minimize', () => { if (callWin === win) showMini(); });
  win.on('restore', () => { if (callWin === win) miniWin?.close(); });
  win.on('closed', () => {
    clearInterval(net); clearInterval(traffic);
    if (shareHidden && callWin === win && !page.isDestroyed()) void teamsCalls.hideShare(page, false).catch(() => {}); // the page goes back to the chats
    if (callWin === win) {
      shareWin?.close(); // the picker over all windows: nothing left to share to; Teams gets null ('closed')
      miniWin?.destroy(); clearTimeout(keyShown); // gone at once: close() takes a few ms, and the first call's (showMini below) found it there
      let back = first;
      while (back?.win.isDestroyed()) back = back.before;
      behind = back?.before ?? null;
      callWin = back?.win ?? null; callPage = back?.page ?? null;
      if (back) { callSince = back.since; callJoined = back.joined; } else shareKnown = [];
      screenGone = !!back?.gone; othersOff = !!back?.othersOff; shareHidden = !!back?.shareHidden; plaque = back?.plaque ?? null; measure = back?.measure ?? null;
      log(`call: window closed${back ? ', the call before it goes on' : ''}`);
      refreshTray(); pushStrip();
      if (back?.win.isMinimized()) showMini();
    }
    callEnded = Date.now();
    callKeys(); // no call window: the keys are let go
  });
  const call: Dressed = { hands: { key: 0, click: 0, pointer: 0 }, over: false,
    show() {
      plaque = () => void teamsCalls.othersPlaque(page, { label: t(othersOff ? 'others.isOff' : 'others.off'), tip: t(othersOff ? 'others.back' : 'others.off'),
        off: othersOff, ...o.cut(),
        share: { label: t(shareHidden ? 'stage.isHidden' : 'stage.hide'), tip: t(shareHidden ? 'stage.back' : 'stage.hide'), off: shareHidden } })
        .catch(e => log('call: plaque:', errorText(e)));
      plaque();
      void teamsCalls.watchPeers(o.peers).catch(e => log('call net: not watched:', errorText(e)));
    },
    undress() { // its page may come back as the chats page (takeBack)
      record(); // first: as the app quits, the window may be gone already
      if (!win.isDestroyed()) state.callBounds = win.getNormalBounds();
      saveState();
      page.off('page-title-updated', named); page.off('before-input-event', keyed); page.off('before-mouse-event', moused);
      if (callWin === win) plaque = null;
      if (!page.isDestroyed()) void teamsCalls.othersPlaque(page, null).catch(() => {});
    } };
  return call;
}
// Teams' own window at each look (callWindow.ts): when the user joined, and whether its call is gone. Of a window that is not the
// call's now (on hold behind a second one): nothing, its next look tells
export function callState(win: BaseWindow, joinedAt: number, gone: boolean) {
  if (callWin !== win || (callJoined === joinedAt && screenGone === gone)) return;
  callJoined = joinedAt; screenGone = gone;
  pushStrip();
}
export async function popOutCall(what: string, early = false, before?: teams.LeftOff) { // early: from the card, before Teams has the call (ringAction); before: the chat read before its join
  log(`call: to its own window (${what})`);
  const since = Date.now();
  // The call window's steps and where its page is, in the log with the ms since the call came, no texts: what happened is
  // read from the log alone (the user's ask, 2026-12-15)
  const trace = (what: string) => log(`call trace +${Date.now() - since} ms: ${what}`);
  // started for Teams' own windows (callMode.ts), the page does not come back as the chats page: a new one may start without them
  const view = teamsView, inMode = windowsLetIn();
  // the main window as the user had it: open, it goes with the call and comes back after it (reopen), unless the user opens
  // it during the call (their choice stands)
  const mainShown = teamsWin.isVisible() && !teamsWin.isMinimized();
  let reopen = mainShown;
  const opened = () => { reopen = false; };
  const win = new BaseWindow({ ...callArea(), show: false, title: t('call.window'), icon: APP_ICON }), page = view.webContents;
  onTopItem(win);
  const call = dress(win, page, { peers: page, joined: !what.startsWith('prejoin-'), start: () => since, cut: () => cutNow(), trace });
  // the chat the call came over, while this page is still the one the teams module reads (newTeamsPage below): the main
  // window goes back to it after the call; none from the launch's self-chat under "on watch", read before that cover goes.
  // By now Teams shows the call, not the chat: the one the watcher saw last (2 minutes at most) stands in.
  const left = (before ? Promise.resolve(before) : teams.leftOff().catch(() => undefined)).then(l => l ?? teams.leftBefore(Date.now()));
  // Only the call: Teams' left rail and its title bar (search, the Office menu, Soroka's header) stay out of the call window,
  // cropped off its left and top edges (cut). The page keeps its size, so the call stays where it was on screen and nothing
  // lays out again; no style on the page either, which Teams, busy starting a call, takes 1.5–3 s to answer (2026-12-15:
  // the call stood 3 s in the main window). The header's drag area, which Electron keeps for a window with a frame
  // (WebContents::DraggableRegionsChanged drops a framed window's news), lies above the window then: it took Teams' "Leave"
  // and "Share" when a style hid the header and the call bar moved up under it (2026-11-26).
  // In Teams' own full screen (its View menu) there is no rail or header to crop: the call's time stands at the top left
  // there, and was off the screen (2026-12-28).
  let cut = { ...crop }, full = false;
  const cutNow = () => (full ? { left: 0, top: 0 } : cut);
  const fit = () => { const [width, height] = win.getContentSize(), { left, top } = cutNow(); view.setBounds({ x: 0 - left, y: 0 - top, width: width + left, height: height + top }); }; // 0 - left: never -0
  // a rail or a header of another size than the last measure (crop), or the rail folded or unfolded in the middle of the call,
  // is cropped anew; not in full screen, with no header to measure, nor once the page is back in the main window (takeBack)
  const recrop = () => { if (!full) void measureCrop(page).then(c => {
    if (full || adopted || win.isDestroyed() || (c.left === cut.left && c.top === cut.top)) return;
    trace(`crop ${cut.left}×${cut.top} → ${c.left}×${c.top}`); cut = { ...c }; fit(); plaque?.();
  }); };
  const movePage = () => {
    void teamsUi.stopUi().then(() => trace('ui watcher off'), () => {}); // still this page's: newTeamsPage attaches the next one
    closeSettings();
    teamsWin.contentView.removeChildView(view);
    win.contentView.addChildView(view);
    fit();
    trace('page in the call window');
    void page.executeJavaScript(`document.documentElement.removeAttribute('data-soroka-pick')`).catch(() => {}); // the call under "select a chat" (pickHint)
    call.show();
    recrop(); // once Teams answers
  };
  win.on('resize', fit);
  const toFull = (on: boolean) => () => { full = on; trace(`full screen ${on ? 'on' : 'off'}`); fit(); plaque?.(); };
  const fullOn = toFull(true), fullOff = toFull(false);
  page.on('enter-html-full-screen', fullOn); page.on('leave-html-full-screen', fullOff);
  // How it comes (callMotion.ts), never with Windows' own animation: in the main window's place while that is up, the call
  // staying where it was (the user's pick, 2026-12-15); else out of the tray icon on Soroka's own motion; none when Windows'
  // animations are off. In place: its content over the main window's call, Teams' rail and header cropped, its title bar over
  // the header; with no room above (the main window at the top of the screen), the main window's own bounds; maximized,
  // maximized on that window's screen.
  noTransitions(win);
  const button = pressedButton(), still = systemPreferences.getAnimationSettings().prefersReducedMotion;
  let opening = motionKind(settings.callMotion as Motion, still, mainShown, !!button);
  if (opening === 'tray' && !trayBounds()) opening = 'off';
  const maximized = opening === 'main' && teamsWin.isMaximized();
  if (maximized) win.setBounds(teamsWin.getNormalBounds());
  else if (opening === 'main') {
    const c = teamsWin.getContentBounds(), v = view.getBounds();
    win.setContentBounds({ x: c.x + v.x + cut.left, y: c.y + v.y + cut.top, width: v.width - cut.left, height: v.height - cut.top });
    if (win.getBounds().y < screen.getDisplayMatching(c).workArea.y) win.setBounds(teamsWin.getBounds());
  }
  trace(`opens ${opening}${maximized ? ', maximized' : ''}, the main window ${mainShown ? 'open' : 'closed'}, set ${settings.callMotion}${button ? ', a button pressed' : ''}`);
  const mainShow = () => trace('main window shown'), mainHide = () => trace('main window hidden');
  teamsWin.on('show', mainShow); teamsWin.on('hide', mainHide);
  // The call over, the window goes with its page: the chats window is left as the user had it (the page that went on there
  // instead, as up to 0.34.2, came over the user's own chat in it, the window blinking).
  endCall = () => {
    if (call.over || win.isDestroyed()) return;
    call.over = true;
    log('call: ended');
    win.close();
  };
  // leaving: Teams' own hang-up first (teamsCalls.hangUp); then the page goes and its memory with it (closePage), or, its
  // call gone (wait), it comes back as the chats page (takeBack)
  const leaveCall = (wait: boolean) => {
    call.undress();
    page.off('before-mouse-event', looked);
    page.off('enter-html-full-screen', fullOn); page.off('leave-html-full-screen', fullOff);
    if (full) { full = false; void page.executeJavaScript('document.exitFullscreen()').catch(() => {}); } // Teams leaves it by its own button only
    return teamsCalls.hangUp(page, wait).catch(() => false);
  };
  const closePage = () => setTimeout(() => { if (!page.isDestroyed()) page.close(); }, 1000);
  // The page back in the main window as the chats page (pageLoad.ts backFromCall), on the chat the call came over: no reload
  // (the user's pick, 2026-12-15). show: the main window comes in its own place at once and the call window goes, neither
  // with Windows' animation.
  let adopted = false;
  const takeBack = (show: boolean) => {
    adopted = true;
    win.off('resize', fit);
    win.contentView.removeChildView(view);
    adoptTeamsPage(view);
    teams.readDataIn(null);
    // a Teams button the call left focused showed its tooltip over the main window once it came ("Свернуть панель
    // приложения (Ctrl+\)", 2026-12-16): the focus goes
    void page.executeJavaScript(`document.activeElement?.tagName === 'BUTTON' && document.activeElement.blur()`).catch(() => {});
    void backFromCall().catch(e => log('call: back:', errorText(e)));
    trace(`page back in the main window${show ? ', shown' : ''}`);
    if (!show) return;
    noTransitions(teamsWin);
    showTeams();
    win.hide();
    setTimeout(() => noTransitions(teamsWin, false), 200);
  };
  // The first 'close' is held till the page is back or gone, Teams' Leave clicked at once; never while the app quits (a held
  // close would stop the quit). The page comes back when no chats page loaded during the call ('call') and its call is gone.
  // The main window open before (reopen): it comes in place at once. Else the call window goes back into the tray icon, or
  // fades; minimized (the compact view's Leave), or with Windows' animations off, it just goes.
  let closing = false, closed = false;
  // Teams' Leave is waited for either way: a page closed before Teams has left (its call screen goes ~1.2–1.5 s after the
  // click) left the user in the meeting for the others, «Presenting» in Teams' status (2026-12-18)
  const leave = async () => {
    const own = status === 'call' && !inMode; // no chats page loaded during the call: the page may come back as it
    const adopt = leaveCall(true).then(async gone => {
      trace(gone ? `the call gone from its page: ${own ? 'the page comes back' : `the page closes (${inMode ? 'started for Teams\' own windows' : 'a chats page loaded during the call'})`}` : 'the page closes (its call still on 2 s after Leave)');
      await whereNow().catch(() => {}); // where Teams went after the call
      return gone && own;
    });
    if (reopen && !teamsWin.isVisible() && await adopt) return takeBack(true);
    const icon = trayBounds();
    const atOnce = opening === 'off' || still; // Windows' animations off: no fade either ('main' stays 'main' then)
    trace(`goes ${win.isMinimized() ? 'minimized' : atOnce ? 'at once' : opening === 'tray' && icon ? 'into the tray icon' : 'with a fade'}`);
    if (win.isMinimized() || atOnce) { /* no motion */ }
    else if (opening === 'tray' && icon) await playMotion('tray', false, toRect(icon), toRect(win.getContentBounds()), { hide: () => win.hide(), show: () => {} });
    else await fadeOut(win, 150);
    if (await adopt) takeBack(false); else closePage();
  };
  win.on('close', e => {
    if (closed) return;
    if (!closing) trace(`close asked ${call.over ? 'by Soroka' : 'by the user'}${quitting ? ', the app quits' : ''}`);
    if (quitting) { closed = true; void leaveCall(false).finally(closePage); return; }
    e.preventDefault();
    if (closing) return;
    closing = true;
    void leave().catch(err => log('call: leaving:', errorText(err))).finally(() => { closed = true; if (!win.isDestroyed()) win.close(); });
  });
  // Where the page is, logged when it changes: on the call or away in a chat, and how it came back (teamsCalls.callPlace).
  // Away after the user's own "Leave", or its call screen gone, the window closes (teamsCalls.leftByHangup), in any minute of
  // the call: the end onCall waits for may never come, and in a call's first minute it waits 10 s
  // (2026-12-10, the daily left by the user, the last one in it: the window stood over its chat; why, "call screen …" says next time)
  // Looked at every 2 s, and 0.3 s and 1 s after each click in the window: after the user's "Leave" Teams shows the chat in
  // the call window at once, beside the same chat in the chats window, for up to 2 s (2026-12-11)
  let away: boolean | undefined, placeSeen = '';
  // where the page is, traced when it changes: its address, the call screen, the user's last press, Teams' call parts and
  // what its main area shows
  const whereNow = () => Promise.all([teamsCalls.callPlace(page), teamsCalls.pageArea(page).catch(() => '?')]).then(([p, area]) => {
    const seen = `at ${p.at}, call screen ${p.ui || 'none'}, last press ${p.press || 'none'}, area ${area || 'none'}, parts ${p.tids || 'none'}`;
    if (seen !== placeSeen) { placeSeen = seen; trace(`page: ${seen}`); }
    return p;
  });
  const look = () => void whereNow().then(p => {
    if (call.over) return;
    if (p.away !== away) log(`call: page ${p.away ? 'away from the call' : 'on the call'}: at ${p.at}, history ${p.hist}, pip ${p.pip}, hang-up in ${p.hangup || 'none'}; parts ${p.tids || 'none'}; last press ${p.press || 'none'}${p.away ? `; call screen ${p.ui || 'none'}, sound ${page.isCurrentlyAudible()}` : ''}`);
    away = p.away;
    if (teamsCalls.leftByHangup(p)) { log(`call: over, left with Teams' hang-up, ${Date.now() - call.hands.click} ms after the click`); endCall(); }
    else if (teamsCalls.leftToSettings(p)) { log('call: over, Teams went to its settings'); endCall(); }
  }, () => {});
  const place = setInterval(() => { look(); recrop(); }, 2000);
  // Teams' «join on this device» banner in the main window: closed while this window has the call (dropTransferBanner)
  const banner = setInterval(() => void teamsCalls.dropTransferBanner().then(x => x && log('call: Teams\' "join on this device" banner closed in the main window'), () => {}), 3000);
  const looked = (_e: Electron.Event, m: Electron.MouseInputEvent) => { if (m.type === 'mouseUp' && !call.over) { setTimeout(look, 300); setTimeout(look, 1000); } };
  page.on('before-mouse-event', looked);
  win.on('closed', () => {
    clearInterval(place); clearInterval(banner);
    clearTimeout(endTimer); // its call's look: the next call's window may come before its call screen (endIfOver)
    teams.readDataIn(null); // its page goes: the data is read in the chats page again
    teamsWin.off('show', opened);
    setTimeout(() => { teamsWin.off('show', mainShow); teamsWin.off('hide', mainHide); }, 5000); // the main window's coming back traced too
    if (adopted) return; // its page is the chats page again (takeBack)
    void chatsBack().catch(e => log('call: chats page:', errorText(e))); // what came during the call comes now
    if (reopen && !teamsWin.isVisible()) showTeams(); // open before the call: back, Teams loading in it
  });
  // the page to the call window, a fresh one for the chats; in one go, so nothing loads into the call page meanwhile
  const handOver = () => {
    movePage();
    newTeamsPage();
    teams.readDataIn(page); // the call page is the one the store was reading: its cards come from it (watcher.ts callTick)
    chatsAway(left);
  };
  // One Teams in a call: the chats page waits for a need (pageLoad.ts chatsBack), and the main window goes, so Windows has
  // nothing to hand the focus to (2026-12-15: minimizing the call window gave it the focus, and the second Teams loaded).
  // It goes once the call window is up, so the screen never shows a gap between them.
  const mainGoes = () => { if (mainShown) teamsWin.hide(); teamsWin.on('show', opened); };
  if (opening === 'tray') await playMotion('tray', true, toRect(trayBounds()!), toRect(win.getContentBounds()), { hide: handOver, show: () => { win.show(); mainGoes(); } });
  else if (opening === 'button' && button) await playMotion('button', true, toRect(button), toRect(win.getContentBounds()), { hide: handOver, show: () => { win.show(); mainGoes(); } });
  else {
    if (mainShown) noTransitions(teamsWin);
    await handOver();
    trace('chats page made');
    if (maximized) win.maximize(); else win.show();
    mainGoes();
    if (mainShown) setTimeout(() => noTransitions(teamsWin, false), 200);
  }
  // opened early: no call in 30 s, none came (taken on another device, or the join failed): the window goes
  if (early) setTimeout(() => {
    if (callWin !== win || call.over) return;
    void page.executeJavaScript(`!!document.querySelector(${JSON.stringify(teamsCalls.CALL_UI)})`).then(ui => {
      if (teamsCalls.endLook(!!ui, page.isCurrentlyAudible()) === 'over') { log('call: none came in 30 s'); endCall(); }
    }, () => {});
  }, 30_000);
  // the call on its own screen, not as Teams' small plate over a chat: looked for every 0.3 s in the first 30 s (a meeting's
  // join takes ~10 s), till the user's own key or click
  for (let i = 0; i < 100 && !call.over && !call.hands.key && !call.hands.click; i++) {
    if (await teamsCalls.callBack(page).catch(() => false)) { log('call: from the plate over a chat to the call'); break; }
    await new Promise(r => setTimeout(r, 300));
  }
}
const CALL_DOT = (() => { // Teams' red (#c4314b) in BGRA, its edge smoothed
  const s = 16, px = Buffer.alloc(s * s * 4);
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    const a = Math.max(0, Math.min(1, s / 2 - 0.5 - Math.hypot(x + 0.5 - s / 2, y + 0.5 - s / 2)));
    px.set([0x4b * a, 0x31 * a, 0xc4 * a, 255 * a], (y * s + x) * 4); // premultiplied, as Windows takes it
  }
  return nativeImage.createFromBitmap(px, { width: s, height: s });
})();

// ---------- the compact view of a call, as Teams' own ----------
// While the call window is minimized: a small window above the others, gone when the call window comes back. Who speaks and
// who is in, how long the call goes (since the user's join, as the title bar's pill), and Teams' own microphone, camera, hand, people and leave
// buttons; folded, the buttons alone (state.miniMode, kept for the next call). A button of its own on the taskbar.
// Dropped past the left or right screen edge, it tucks there as the user's NeonTunes player does (src/compact.ts): its tab
// brings it back where it was dropped (miniBefore); state.miniAt keeps that place, so the next call shows it whole.
let miniWin: BrowserWindow | null = null;
let callSince = 0;
// when the call began for the user: their join at Teams' call screen, else the call's page going to its window (the strip's clock)
export const callStart = () => callJoined || callSince;
// The call's pill in the title bar (titleBar.ts; 2026-12-18, «светить всегда если действительно в другом окне тимса идет звонок»):
// the user's join of the call going on in its own window, 0 without one or before its join; a click on it shows that window
export const callOn = () => (callWin && !screenGone ? callJoined : 0);
export const miniBounds = () => (miniWin && !miniWin.isDestroyed() && miniWin.isVisible() ? miniWin.getBounds() : null);
export const showCall = () => { if (callWin && !callWin.isDestroyed()) { callWin.restore(); callWin.focus(); } };
let miniTucked: '' | Side = '', miniBefore: Rect | null = null, miniLook: (() => void) | null = null;
function showMini() {
  if (miniWin || !callPage) return;
  const page = callPage;
  const title = () => callName(page.getTitle()) || 'Microsoft Teams';
  const speaker = speakerHold(3000); // held through a pause in their words: the card is not rebuilt at each (compact.ts)
  // clear like the app's cards: the page draws the card with its shadow and asks for its size (mini:size). Not on the
  // taskbar: the minimized call window has the call's button there already (two for one call, 2026-12-15)
  const win = miniWin = clearWindow({ width: 360, height: 160,
    maximizable: false, minimizable: false, fullscreenable: false, alwaysOnTop: true, skipTaskbar: true, icon: APP_ICON, title: `${t('call.mini')} | ${title()}`, webPreferences: { preload } });
  setMini(win); // over Soroka's cards where it stands in their corner (toast.ts raiseMini)
  win.on('page-title-updated', e => e.preventDefault()); // Alt+Tab names the call, not the page
  win.loadFile(built('mini'));
  let first = true;
  const look = () => void teamsCalls.callView(page).then(v => {
    if (first) { first = false; log(`call: compact view: speaker ${v.speaker ? 'found' : 'none'}, people ${v.people.length}, count ${v.count}; ${v.probe}`); }
    if (!win.isDestroyed()) win.webContents.send('mini', { ...v, speaker: speaker(v.speaker, Date.now()), probe: undefined, title: title(), since: callStart(), folded: state.miniMode === 'bar', tucked: miniTucked, others: othersOff, share: sharingInMini() });
  }, () => {});
  miniLook = look;
  win.webContents.on('did-finish-load', look);
  const timer = setInterval(look, 1000);
  win.on('moved', () => { // once, when the user lets go of it (Windows' end of a move: the code's own moves send none)
    if (miniTucked) return; // tucked, the strip on screen is all tab: nothing to drag
    const b = win.getBounds(), d = screen.getDisplayMatching(b), wa = d.workArea, c = card(b), mid = c.y + c.height / 2;
    const other = (x: number) => screen.getAllDisplays().some(o => o.id !== d.id && x >= o.bounds.x && x < o.bounds.x + o.bounds.width && mid >= o.bounds.y && mid < o.bounds.y + o.bounds.height);
    const side = tuck(b, wa, { left: other(d.bounds.x - 1), right: other(d.bounds.x + d.bounds.width) });
    if (side) {
      miniBefore = untucked(b, wa);
      win.setBounds(tucked(side, b, wa));
      miniTucked = side;
      log(`compact view: tucked ${side}`);
    }
    const at = miniBefore ?? b;
    state.miniAt = { x: at.x, y: at.y };
    saveState();
    look();
  });
  win.on('closed', () => { clearInterval(timer); if (miniWin === win) { miniWin = null; miniTucked = ''; miniBefore = null; miniLook = null; setMini(null); placeControls(); } });
}

// ---------- the microphone and the camera from any program during a call: the user's keys (settings micKey, cameraKey) ----------
// Held while the call window is open (popOutCall), so other programs have them the rest of the time; a key changed in the
// settings meanwhile is held at once (main.ts updateSettings). Teams' own button is clicked in the page: the focus stays
// with the user. Under other windows the compact view shows the change for 3 s.
// ponytail: Chromium registers a key without MOD_NOREPEAT: a held key repeats every ~33 ms after Windows' repeat delay
// (250–1000 ms), so events less than 700 ms apart are one press. With the delay set past 700 ms a held key toggles twice;
// a longer gap, or the key's release (a keyboard hook), if that matters.
const CALL_KEYS = { micKey: 'mic', cameraKey: 'video' } as const;
const keyPress = { mic: keyGate(700), video: keyGate(700) };
let keysHeld: string[] = [], keyShown: NodeJS.Timeout | undefined;
export function callKeys() {
  for (const k of keysHeld) globalShortcut.unregister(k);
  keysHeld = [];
  if (!callWin) return;
  for (const [setting, what] of Object.entries(CALL_KEYS) as [keyof typeof CALL_KEYS, 'mic' | 'video'][]) {
    const key = settings[setting];
    if (!key) continue;
    if (globalShortcut.register(key, () => void callKey(what))) keysHeld.push(key);
    else log(`call key: ${key} taken by another program`);
  }
}
async function callKey(what: 'mic' | 'video') {
  const win = callWin, page = callPage;
  if (!keyPress[what](Date.now()) || !win || !page) return; // the gate first: every repeat of a held key pushes it on
  try {
    if (!(await teamsCalls.callPress(page, what))) return log(`call key: no ${what === 'mic' ? 'microphone' : 'camera'} button`);
    if (win.isFocused() || win.isMinimized()) return; // Teams' button in sight, or the compact view up already
    showMini();
    clearTimeout(keyShown);
    keyShown = setTimeout(() => { if (!callWin?.isMinimized()) miniWin?.close(); }, 3000);
  } catch (e) { log('call key:', errorText(e)); }
}
// The page's size: where the user left it, its right and bottom edges kept (tucked: still at its edge), its card on the screen
// (the bar unfolded at the top went past it, 2026-12-16), across two screens as it was put; the first time at the bottom right of the call's screen
handle('mini:size', (e, width: number, height: number) => {
  if (!miniWin || e.sender !== miniWin.webContents) return;
  const size = { width: Math.ceil(width), height: Math.ceil(height) };
  if (miniWin.isVisible()) {
    const b = miniWin.getBounds(), next = { ...size, x: b.x + b.width - size.width, y: b.y + b.height - size.height }, wa = screen.getDisplayMatching(b).workArea;
    miniWin.setBounds(miniTucked ? tucked(miniTucked, next, wa) : onScreens(next, screen.getAllDisplays().map(d => d.workArea)) ? next : untucked(next, wa));
    return placeControls();
  }
  const at = state.miniAt, wa = screen.getDisplayNearestPoint(at ?? screen.getCursorScreenPoint()).workArea;
  const seen = at && at.x >= wa.x && at.x < wa.x + wa.width && at.y >= wa.y && at.y < wa.y + wa.height;
  const top = callWin ? screen.getDisplayMatching(callWin.getNormalBounds()).workArea : wa;
  miniWin.setBounds({ ...size, ...(seen ? at : { x: top.x + top.width - size.width - 16, y: top.y + top.height - size.height - 16 }) });
  miniWin.showInactive();
  placeControls();
});

// ---------- sharing a screen or a window in a call ----------
// Teams asks with getDisplayMedia; Electron has no picker of its own on Windows, so a small window lists the screens and
// windows, as Teams' own app does. Only the picture goes: the computer's sound would bring the others' voices back to them.
let shareWin: BrowserWindow | null = null;
let shareSources: Electron.DesktopCapturerSource[] = []; // what the open picker lists: the call's earlier list, then the fresh one
let shareFresh = false;
let shareDone: ((streams: Electron.Streams | null) => void) | null = null;
// Electron takes 2.5–3.3 s to list them, the same without the pictures, the icons or WGC (2026-12-14), and the whole app stands
// still meanwhile (the screens 2 s, the windows 0.5; 2026-12-31): read at each opening alone, the picker in sight first, with the call's
// last list if there was one (shareKnown). Not as a call begins: 40 calls stood 3 s, their Leave too, for 6 shares.
let shareKnown: Electron.DesktopCapturerSource[] = [];
let shareRead: Promise<Electron.DesktopCapturerSource[]> | null = null;
// the pictures large enough for the large one of the chosen (web/share); the windows' programs' icons for their list
const readShare = () => shareRead ??= desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 480, height: 270 }, fetchWindowIcons: true })
  .then(s => { if (callWin) shareKnown = s; return s; }) // kept for the call only: the pictures show the screen
  .finally(() => { shareRead = null; });
const shareView = (list: Electron.DesktopCapturerSource[]) => list.map(s => ({ id: s.id, name: s.name, screen: s.id.startsWith('screen:'),
  thumb: s.thumbnail.toDataURL(), icon: s.appIcon?.isEmpty() === false ? s.appIcon.toDataURL() : '' }));
export async function pickShare(request: Electron.DisplayMediaRequestHandlerHandlerRequest, callback: (streams: Electron.Streams | null) => void) {
  if (shareWin || !request.videoRequested || !TEAMS_PAGE.test(`${request.securityOrigin}/`)) return callback(null); // one at a time, Teams only
  shareSources = shareKnown;
  shareFresh = false;
  shareDone = callback;
  // as Teams desktop's share tray: a card dropped over the top of the call window, under Teams' bar with its Share button
  const at = (callWin ?? teamsWin).getBounds(), width = Math.max(640, Math.min(880, at.width - 24)), height = 520;
  const win = shareWin = new BrowserWindow({ width, height, x: Math.round(at.x + (at.width - width) / 2), y: at.y + Math.min(96, Math.max(0, at.height - height)),
    show: false, frame: false, resizable: false, minimizable: false, maximizable: false, fullscreenable: false, title: t('share.title'), icon: APP_ICON,
    alwaysOnTop: true, webPreferences: { preload } });
  win.setContentProtection(true); // the pictures of all windows: not for the viewers of a share going on
  win.removeMenu();
  win.loadFile(built('share'));
  win.on('closed', () => { shareWin = null; shareSources = []; shareDone?.(null); shareDone = null; }); // closed without a choice: nothing shared
  const since = Date.now(), known = shareSources.length;
  await new Promise<void>(up => win.once('ready-to-show', () => { win.show(); setTimeout(up, 100); }));
  if (shareWin !== win) return; // closed already
  const fresh = await readShare().catch(e => { log('share: list:', errorText(e)); return shareSources; });
  log(`share: ${fresh.length} screens and windows in ${Date.now() - since} ms, ${known} shown at once`);
  if (shareWin !== win) return; // closed or chosen meanwhile
  shareSources = fresh;
  shareFresh = true;
  win.webContents.send('share', shareView(fresh));
}
handle('share:sources', e => e.sender !== shareWin?.webContents ? { sources: [], fresh: true } // the thumbnails show the screen: only to the picker
  : { sources: shareView(shareSources), fresh: shareFresh });
handle('share:pick', (e, id: unknown) => {
  if (e.sender !== shareWin?.webContents) return;
  const source = shareSources.find(s => s.id === id), screens = shareSources.filter(s => s.id.startsWith('screen:'));
  shareDone?.(source ? { video: source } : null);
  if (source) shareBegins(source, !screens.includes(source) ? source.name : screens.length > 1 ? t('share.screenN', { n: screens.indexOf(source) + 1 }) : t('share.screen')); // as the picker names them (web/share)
  shareDone = null;
  shareWin.close();
});

// ---------- a missed call, from Teams' call history (store.calls), looked at every 2 minutes ----------
// The card waits for the quiet hours (the tray's hour too), a full-screen app, a call (the chats page waits unloaded) and
// the user's absence (the computer idle a minute); told once (state.missedSeen), never for a call before state.missedFrom.
// A message card: 10 s, then in the tray's recent ones by its title, which says who called. Every 2 minutes, not 30 s:
// each look reads the whole call history (up to 2 MB), and the card waits for the user anyway.
let missedBusy = false;
async function missedLook() {
  if (missedBusy || status !== 'ready' || callWin || quiet() || screenBusy() || powerMonitor.getSystemIdleState(60) !== 'active') return;
  missedBusy = true;
  try {
    const got = await store.calls();
    for (const m of got ? missedCalls(got.calls, got.chats, state.missedSeen, Date.now(), state.missedFrom) : []) {
      state.missedSeen = [...state.missedSeen, ...m.ids].slice(-50);
      saveState();
      log(`calls: missed, ${m.kind}, ${m.ids.length}`);
      const open = m.chatId ? () => openInTeams(m.chatId) : showTeams;
      toast({ title: [t('toast.missed'), m.name].filter(Boolean).join(': '), message: m.times.join(', '), tone: 'accent', long: true, click: open,
        actions: m.chatId ? [{ label: t('act.openChat'), run: open }] : [] });
    }
  } finally { missedBusy = false; }
}
setInterval(() => void missedLook().catch(e => log('calls: missed:', errorText(e))), 120_000);

// title: the card the user pressed; a call over that moment, and the mail's card back under the pointer is not it
const passed = (title: string) => { if (ring?.title !== title) log('ring: a press for the card before this one, not taken'); return ring?.title !== title; };
handle('ring:click', logged('ring', (_e, i: number, title: string) => (passed(title) ? undefined : ringAction(Number(i)))));
handle('ring:dismiss', (_e, title: string) => { if (passed(title)) return; if (ring?.live) ringHidden = ring.title; closeRing(); });
handle('mini:act', logged('compact view', async (e, what: string) => {
  if (!miniWin || e.sender !== miniWin.webContents || !callWin || !callPage) return;
  if (what === 'fold' || what === 'unfold') { state.miniMode = what === 'fold' ? 'bar' : ''; return saveState(); } // the page folds itself
  if (what === 'leave') return callWin.close(); // as closing the call window: Teams' "Leave", then the page goes
  if (what === 'others') return void othersVideo(!othersOff, 'the compact view');
  if (what.startsWith('share')) return shareAct(what.slice(5).toLowerCase());
  if (what === 'back') { // the tab of the view tucked at an edge: back where it was dropped
    if (miniTucked && miniBefore) miniWin.setBounds(miniBefore);
    miniTucked = '';
    miniBefore = null;
    log('compact view: back');
    return miniLook?.();
  }
  if (what === 'expand' || what === 'roster') { callWin.restore(); callWin.focus(); }
  if (what === 'mic' || what === 'video' || what === 'hand' || what === 'roster') await teamsCalls.callPress(callPage, what);
}));
