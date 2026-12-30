// Calls in Teams' page: the ringing toast and its buttons, joining a meeting, a call going on, the call window's compact view.
import type { WebContents } from 'electron';
import { run, bind, click, exists, within, sleep, chatList, openChat, openAt, OUT, MSG, SETTINGS, TOAST_ID, dropVeil } from './teams';
import { withServices, operation } from './teamsClient';
import { netBad, incomingVideo, peerWatch, videoIn, SHARE_STAGE } from './netPage';

// ---------- calls: an incoming call, or a meeting that started, as Teams shows it in its page ----------
// Teams' toast for them, at the bottom right, marks its parts with data-testid (its notifications app, read in its bundle):
// a call is calling-notification (or its compact layout), its round buttons in calling-actions, labelled by aria-label only;
// a started meeting is meeting-notification, its buttons in msn-actions, and the toast's ✕ (dismiss-toast-button) declines it.
// (reject-call-button / reject-meeting-button, looked for before, belong to a meeting room console: a web Teams never shows them.)
// The buttons are taken as they are, with Teams' own labels, and numbered for ringClick.
// title/message: the toast's text lines that are not button labels (the caller first). outline: its data-testid ids, for the log.
// chat: the chat's id, where the toast has it (as teams.watchToasts reads it).
export type Ring = { kind: 'call' | 'meeting'; title: string; message: string; chat?: string; buttons: { label: string; reject: boolean }[]; outline: string };
// a button of the card that takes the call or joins the meeting (Teams' own labels, uk/ru/en): its window opens at once
export const joins = (label: string) => /^(прийняти|приєднатися|принять|присоединиться|accept|join)/i.test(label.trim());
// Taken or joined from Soroka's card: the call window at once (calls.ts ringAction) only when Teams took it — a live call's
// Accept or Join, or a meeting joined (joined: Teams found its chat and its Join); a decline, a reply by message, a failed join:
// none, and Teams' window shows the meeting chat instead
export const earlyWindow = (o: { reject: boolean; live: boolean; meeting: boolean; label: string; joined: boolean }) =>
  !o.reject && (o.live || o.joined) && (o.meeting || joins(o.label));
const RING = 'tbRing';
const TOAST = ['calling-notification', 'calling-notification-compact-layout', 'meeting-notification'].map(id => `[data-testid="${id}"]${OUT}`).join(', ');
export async function watchRings(onChange: (ring: Ring | null) => void) {
  await bind(RING, payload => {
    const r = payload ? JSON.parse(payload) : null;
    if (!r) return onChange(null);
    if (Array.isArray(r.buttons)) onChange({ kind: r.kind === 'call' ? 'call' : 'meeting', title: String(r.title ?? ''), message: String(r.message ?? ''), ...(/^19:[^/\s]+@thread\.v2$/.test(String(r.chat)) ? { chat: String(r.chat) } : {}),
      buttons: r.buttons.map((b: { label?: unknown; reject?: unknown }) => ({ label: String(b?.label ?? ''), reject: b?.reject === true })), outline: String(r.outline ?? '') });
  });
  await run(([name, toastSel, idPrefix]) => {
    const w = window as any;
    w.__tbRing?.disconnect();
    const read = () => {
      const toast = document.querySelector(toastSel) as HTMLElement | null;
      if (!toast?.getClientRects().length) return '';
      const kind = toast.getAttribute('data-testid') === 'meeting-notification' ? 'meeting' : 'call';
      // the text of an element outside its buttons, a line per text node (the caller's name, "Video call")
      const texts = (e: Element) => {
        const out: string[] = [];
        const walk = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
        for (let n = walk.nextNode(); n; n = walk.nextNode()) if (!n.parentElement?.closest('button') && n.textContent!.trim()) out.push(n.textContent!.trim());
        return out;
      };
      const seen = (b: Element | null | undefined) => !!b?.getClientRects().length;
      const buttons = [...toast.querySelectorAll('[data-testid="calling-actions"] button, [data-testid="msn-actions"] button')].filter(seen) as HTMLElement[];
      const labels = buttons.map(b => (b.getAttribute('aria-label') || b.innerText || '').trim());
      // a call's decline button is told only by its label, in the uk/ru/en Teams the app keeps ("Відхилити виклик", "Отклонить звонок", "Decline call");
      // a meeting has none in the toast: its ✕ closes the toast, which is how Teams declines it
      let reject = buttons.findIndex((_b, i) => /^(відхилити|отклонить|decline)/i.test(labels[i]));
      const close = toast.closest('[data-testid="notification-wrapper"]')?.querySelector('[data-testid="dismiss-toast-button"]') as HTMLElement | null;
      if (kind === 'meeting' && seen(close)) { reject = buttons.push(close!) - 1; labels.push((close!.getAttribute('aria-label') || '').trim()); }
      buttons.forEach((b, i) => b.setAttribute('data-tb-ring', String(i)));
      const lines = texts(toast);
      return JSON.stringify({ kind, title: lines[0] || '', message: lines.slice(1, 3).join(' · '),
        chat: (toast.closest('[data-testid="notification-wrapper"]')?.querySelector(`[id^="${idPrefix}"]`)?.id ?? '').slice(idPrefix.length),
        buttons: buttons.map((_b, i) => ({ label: labels[i], reject: i === reject })),
        outline: [toast, ...toast.querySelectorAll('[data-testid]')].map(e => e.getAttribute('data-testid')).join(' ') });
    };
    let last = read(), timer = 0;
    if (last) w[name]?.(last);
    w.__tbRing = new MutationObserver(() => { // a call must not wait: look three times a second at most
      if (timer) return;
      timer = window.setTimeout(() => { timer = 0; const now = read(); if (now !== last) { last = now; w[name]?.(now); } }, 300);
    });
    w.__tbRing.observe(document.body, { subtree: true, childList: true });
  }, [RING, TOAST, TOAST_ID]);
}
// A button of the ringing toast, by its number in Ring.buttons: a real click, so the veil of a summary reading goes first.
// Teams' toasts are hidden (teamsUi UI_CSS): shown for the press, and left shown if it fails, for the user's own click.
// page: the call window's during a call, where a second call rings (the chats page waits unloaded then)
export async function ringClick(i: number, page?: WebContents) {
  await dropVeil();
  await run(() => document.documentElement.setAttribute('data-tb-press', ''), null, page);
  await click(`[data-tb-ring="${i}"]${OUT}`, 0, undefined, page); // a message could carry one too
  await run(() => document.documentElement.removeAttribute('data-tb-press'), null, page);
}

// "Join" after Teams' own meeting toast is gone, one with no chat's id in it: the only chat titled as a line of the toast, and its Join
// button. A part of the text or one of two alike is no answer: anyone who invites the user names a meeting as they like.
export const namedIn = <C extends { type?: string; title: string }>(lines: string[], chats: C[]) => {
  const [c, ...more] = chats.filter(x => (x.type === 'meeting' || x.type === 'group') && x.title && lines.includes(x.title));
  return more.length ? undefined : c;
};
export async function joinMeeting(lines: string[]) {
  const c = namedIn(lines, await chatList());
  if (!c) return false;
  await openChat(c);
  return pressJoin();
}
// The meeting card's Join (calls.ts): the meeting's chat by its id, any chat, not only the drawn ones, then its Join
export async function joinById(id: string) {
  await openAt({ id, title: id });
  return pressJoin();
}
// By its own click, not the mouse's: as the chat's tabs load, one lies over Join for a frame, and the press went to it (2026-12-29)
async function pressJoin() {
  const join = `[data-tid="chat-join-button"]${OUT}`; // the chat header's, not a button-like thing in a message
  if (!(await exists(join, 3000))) return false;
  await run(s => document.querySelector<HTMLElement>(s)?.click(), join);
  return true;
}
// A call or meeting in progress: its hang-up button ("Leave" is #hangup-button in a live call; the compact view's one not seen yet)
export const HANGUP = `[data-tid*="hangup" i]${OUT}, [id*="hangup" i]${OUT}`;
export const LEAVE = `#hangup-button${OUT}`;
// ...or the screen before joining a meeting (camera and microphone choice, the lobby): its parts are "prejoin-…"
const PREJOIN = `[data-tid^="prejoin-"]${OUT}`;
export const CALL_UI = `${HANGUP}, ${PREJOIN}`;
export const inCall = (): Promise<boolean> => run(s => !!document.querySelector(s), CALL_UI);
// The calls Teams itself has, whatever window shows them: the state of each (its CallState: 1 ringing, 2 joining, 3 in the call,
// 4 and 5 on hold, 9 early media, 10 in the lobby, from 1000 on connecting again or being transferred), without the ones being left
// or over (6, 7) and those only made ready (8, 11, 12). null: Teams did not say.
export const callStates = (): Promise<number[] | null> => run(withServices(async (query, { client }) =>
  client ? (await client.query({ query, fetchPolicy: 'no-cache' })).data.getAllCalls.map((c: { state: number }) => c.state) : null),
  operation('query', 'TbCalls', 'getAllCalls', {}, ['id', 'state'])).then((s: number[] | null) => s && s.filter(x => (x >= 1 && x <= 5) || x === 9 || x === 10 || x >= 1000)).catch(() => null);
// Told at once when a call or a meeting's join screen comes or goes in the page, as the rings are:
// with what matched (its data-tid or id, for the log), or '' when it is gone.
const CALL = 'tbCall';
export async function watchCall(onChange: (on: string) => void) {
  await bind(CALL, onChange);
  await run(([name, sel]) => {
    const w = window as any;
    w.__tbCall?.disconnect();
    const read = () => { const e = document.querySelector(sel); return e ? e.getAttribute('data-tid') || e.id || '?' : ''; };
    let last = read(), timer = 0;
    if (last) w[name]?.(last);
    w.__tbCall = new MutationObserver(() => {
      if (timer) return;
      timer = window.setTimeout(() => { timer = 0; const now = read(); if (now !== last) { last = now; w[name]?.(now); } }, 300);
    });
    w.__tbCall.observe(document.body, { subtree: true, childList: true });
  }, [CALL, CALL_UI]);
}

// ---------- the compact view of a call: what the call window's page shows, and its buttons ----------
// The call window's page is not the one this module is attached to: its scripts run through its own webContents.
// Teams' meeting bar has no raise-hand button of its own (only its compact view has): it is in the reactions menu.
// ponytail: on and off are told by Teams' labels in a ru/uk/en Teams (as the call card, web/call, tells a video button), null in another;
// the speaker by a "… говорит / is speaking" label and the people by Teams' avatars, both seen only in Teams' compact view:
// in the full meeting view either may stay empty. The log line of popOutCall's first look says which were found.
export type CallView = { mic: boolean | null; video: boolean | null; hand: boolean | null; count: number; speaker: string; people: string[]; probe: string };
const CALL_SEL = { mic: `#microphone-button${OUT}`, video: `#video-button${OUT}`, hand: `#raisehands-button${OUT}`, react: `#reaction-menu-button${OUT}`,
  roster: `#roster-button${OUT}`, msg: MSG };
const runOn = async (page: WebContents, fn: (arg: any) => unknown, arg: unknown, ms = 5_000): Promise<any> => // async: a page gone already is a failed answer, not a throw
  within(page.executeJavaScript(`(${fn})(${JSON.stringify(arg)})`, true), ms, 'a script in the call window');
// a person's tile is named by their address: it goes to the log as (person), a chat's or a meeting's id stays
const unnamed = (s: string) => s.replace(/[\w.+-]+@(?!unq\.gbl\.spaces|thread\.)[\w-]+(?:\.[\w-]+)+/g, '(person)');
// What a window Teams opened for itself shows now (callWindow.ts): its hang-up button, or the screen before joining; what: the
// name of its first part, for the log
// content: the window of a shared screen taken out of the call's (its «Content» button); hangup: not the one on Teams' small plate of
// a call that goes on elsewhere
export const callUi = (page: WebContents): Promise<{ hangup: boolean; join: boolean; content: boolean; what: string }> => runOn(page, ([hangup, join]) => ({
  hangup: [...document.querySelectorAll(hangup)].some(b => !b.closest('[data-tid="floating-call-monitor"]')), join: !!document.querySelector(join), content: !!document.querySelector('[data-tid="stage-content-popout-window"]'), what: (document.querySelector('[data-tid]') as HTMLElement | null)?.dataset.tid ?? '' }), [HANGUP, PREJOIN])
  .then(r => ({ ...r, what: unnamed(r.what).slice(0, 60) }));
// Leaving a call in its window (calls.ts leave): Teams' own Leave, seen in a live call, so the others see it at once; then,
// wait: the call gone from the page, 2 s at most (Teams drops its screen a moment later). false: the call still on there (a
// Leave not found), or a page that stopped answering (a hung renderer, 5 s): the page goes with its window, not back.
// While the user shares, Teams asks first ("you are sharing, leave?" · Stay · Leave, seen 2026-12-30): the user has pressed Leave already,
// so the page itself answers, within a second.
const ASKED = '[data-tid="hangup-button-popover"] button';
export async function hangUp(page: WebContents, wait: boolean) {
  if (page.isDestroyed() || !(await runOn(page, ([leave, asked]) => {
    const answer = () => { const two = document.querySelectorAll<HTMLElement>(asked); if (two.length === 2) two[1].click(); return two.length === 2; }; // more of them: another question, not Soroka's to answer
    if (answer()) return true; // asked already, by Teams' own button
    (document.querySelector(leave) as HTMLElement | null)?.click();
    let looks = 0;
    const t = setInterval(() => { if (answer() || ++looks === 20) clearInterval(t); }, 50);
    return true;
  }, [LEAVE, ASKED]).catch(() => false))) return false;
  for (let i = 0; wait && i < 8; i++, await sleep(250)) {
    const on = await runOn(page, sel => !!document.querySelector(sel), CALL_UI).catch(() => null);
    if (on !== true) return on === false;
  }
  return false;
}
export const callView = (page: WebContents): Promise<CallView> => runOn(page, sel => {
  const seen = (e: Element | null) => e && e.getClientRects().length ? e : null;
  const label = (e: Element | null) => (e?.getAttribute('aria-label') ?? '').trim();
  // "Включить микрофон" while it is off, "Отключить микрофон" while on (uk Увімкнути/Вимкнути, en Unmute/Mute, Turn … on/off)
  const on = (e: Element | null) => !e ? null : /включить|увімкн|unmute|turn( \w+)? on\b/i.test(label(e)) ? false
    : /отключить|выключить|вимкн|\bmute\b|turn( \w+)? off\b/i.test(label(e)) ? true : null;
  const mic = seen(document.querySelector(sel.mic)), video = seen(document.querySelector(sel.video)), hand = seen(document.querySelector(sel.hand));
  const roster = document.querySelector(sel.roster);
  let speaker = '';
  for (const e of document.querySelectorAll('[aria-label]')) {
    const m = /^(.+?)[,.]?\s+(говорит|говорить|is speaking)$/i.exec(label(e));
    if (m && seen(e) && !e.closest(sel.msg)) { speaker = m[1]; break; }
  }
  const people = new Map<string, string>(); // name → initials, as Teams shows them
  for (const a of document.querySelectorAll('.fui-Avatar')) {
    if (!seen(a) || a.closest(sel.msg)) continue;
    const name = label(a) || a.querySelector('img')?.getAttribute('alt') || '';
    const initials = a.querySelector('.fui-Avatar__initials')?.textContent?.trim()
      || name.split(/\s+/).filter(w => /^\p{L}/u.test(w)).slice(0, 2).map(w => w[0].toUpperCase()).join('');
    if (name && initials && !people.has(name)) people.set(name, initials);
  }
  return { mic: on(mic), video: on(video), hand: hand ? /опуст|lower/i.test(label(hand)) : null, count: Number(/\d+/.exec(roster?.textContent ?? '')?.[0] ?? 0),
    speaker, people: [...people.values()],
    probe: `mic ${mic ? [...mic.attributes].map(a => a.name === 'data-state' ? `data-state=${a.value}` : a.name).join(' ') : 'none'}; video ${video ? 'yes' : 'none'}; `
      + `hand ${hand ? 'in the bar' : document.querySelector(sel.react) ? 'in the reactions menu' : 'none'}; roster ${roster ? 'yes' : 'none'}` };
}, CALL_SEL);
// Presses Teams' own button: mic, video, hand (through the reactions menu when the bar has none), roster (opens the people
// pane, never closes it). False when Teams has no such button.
export const callPress = (page: WebContents, what: 'mic' | 'video' | 'hand' | 'roster'): Promise<boolean> => runOn(page, async ([what, sel]) => {
  const seen = (s: string) => [...document.querySelectorAll(s)].find(e => e.getClientRects().length) as HTMLElement | undefined;
  if (what !== 'hand') {
    const b = seen(sel[what]);
    if (b && !(what === 'roster' && b.getAttribute('aria-expanded') === 'true')) b.click();
    return !!b;
  }
  let hand = seen(sel.hand);
  const menu = hand ? undefined : seen(sel.react);
  if (menu) { menu.click(); for (let i = 0; i < 20 && !(hand = seen(sel.hand)); i++) await new Promise(r => setTimeout(r, 100)); }
  hand?.click();
  if (menu?.getAttribute('aria-expanded') === 'true') menu.click(); // the menu it opened
  return !!hand;
}, [what, CALL_SEL]);
// A weak connection as Teams marks it, and Teams' switch for others' video (netPage.ts; calls.ts popOutCall acts on them)
export const callNetBad = (page: WebContents): Promise<boolean> => runOn(page, netBad, null);
// Where the call window's page is: on the call, or away in a chat (a Teams toast clicked there took it, the call shrank into
// a small plate: 2026-12-08). For the log, to learn Teams' way back before Soroka takes it: what holds the hang-up button,
// Teams' parts named like a call's, the address without its query, what the user last pressed (data-tid or id, up 6), and
// what of the call's screen is still in the page (CALL_UI: what keeps the call window open once its call is over), and
// whether Teams' settings are up (leftToSettings).
export type CallPlace = { away: boolean; at: string; hist: number; pip: boolean; hangup: string; tids: string; press: string; ui: string; settings: boolean };
export const callPlace = (page: WebContents): Promise<CallPlace> => runOn(page, ([hangup, ui, settings]) => {
  // a person's tile is named by their address: it goes to the log as (person), a chat's or a meeting's id stays
  const mask = (s: string) => s.replace(/[\w.+-]+@(?!unq\.gbl\.spaces|thread\.)[\w-]+(?:\.[\w-]+)+/g, '(person)');
  const w = window as any, tag = (e: Element) => mask(e.getAttribute('data-tid') || e.id);
  const chain = (from: Element | null, n: number) => { const a: string[] = []; for (let e = from; e && a.length < n; e = e.parentElement) if (tag(e)) a.push(tag(e)); return a.join(' < '); };
  if (w.__tbPress === undefined) { w.__tbPress = ''; document.addEventListener('pointerdown', e => { w.__tbPress = chain(e.target as Element, 6); }, true); }
  const tids = new Set([...document.querySelectorAll('[data-tid]')].map(e => e.getAttribute('data-tid')!).filter(t => /monitor|pip|stage|return|resume|calling|meeting/i.test(t)).map(mask));
  return { away: !!document.querySelector('[id^="chat-header-"]'), at: location.pathname + (location.hash.includes('=') ? '#…' : location.hash.split('?')[0].replace(/^(#\/(?:l\/[\w-]+|meet))\/.+/, '$1/…')), // a Teams link's ids name a meeting or a chat
    hist: history.length, pip: !!w.documentPictureInPicture?.window, hangup: chain(document.querySelector(hangup), 8), tids: [...tids].slice(0, 40).join(' '), press: w.__tbPress,
    ui: chain(document.querySelector(ui), 3), settings: !!document.querySelector(settings) };
}, [HANGUP, CALL_UI, SETTINGS]);
// For the call trace (calls.ts): Teams' parts in its main area and any dialog over it, by data-tid, the first 8 — what Teams
// shows once no call screen is left (its settings after a test call, 2026-12-15)
export const pageArea = (page: WebContents): Promise<string> => runOn(page, () =>
  [...new Set([...document.querySelectorAll('[data-tid="app-layout-area--main"] [data-tid], [role="dialog"][data-tid]')].map(e => e.getAttribute('data-tid')!.replace(/[\w.+-]+@(?!unq\.gbl\.spaces|thread\.)[\w-]+(?:\.[\w-]+)+/g, '(person)')))].slice(0, 8).join(' '), null);
// The user's own "Leave" in Teams' call bar, and Teams on the chat after it: the call is over for them, whatever Teams still
// keeps in the page (2026-12-10: the daily left by the user, the last one in it, the call window stood over its chat). Or
// the call screen gone after it, with no chat: Teams' own end screen after a meeting (2026-12-15: the window stood 10 s)
// Any of Teams' hang-up buttons, as HANGUP finds them: a meeting's is hangup-main-btn (2026-12-15: the window stood 10 s)
export const leftByHangup = (p: CallPlace) => /hangup/i.test(p.press.split(' < ')[0]) && (p.away || !p.ui);
// A test call starts from Teams' settings, and Teams goes back there once it ends, its call screen gone: over (2026-12-15:
// the window stood 10 s over the settings, the first minute's wait)
export const leftToSettings = (p: CallPlace) => p.settings && !p.ui;
// A look at the call window's page once its call screen went (calls.ts endIfOver): the call screen back, the call goes on;
// sound only, looked at again (Teams' end-of-call tone plays a moment after the call: the window stood, 2026-12-10, twice);
// neither, the call is over
export const endLook = (ui: boolean, audible: boolean): 'on' | 'again' | 'over' => (ui ? 'on' : audible ? 'again' : 'over');
// The call window's page after its call: Teams shows the chat there, its header and no call screen (each call ended so,
// 2026-12-08 and 2026-12-09); a call still on keeps its screen, or its plate over a chat (callBack)
export const afterCall = (page: WebContents): Promise<boolean> => runOn(page, ui => !document.querySelector(ui) && !!document.querySelector('[id^="chat-header-"]'), CALL_UI);
// A meeting joined from its chat stays on the chat, the call shrunk into Teams' small plate over it (2026-12-09, "Join" on
// the card after Teams' toast was gone): the plate's own button to the call's screen, the one the user pressed then
export const callBack = (page: WebContents): Promise<boolean> => runOn(page, sel => {
  const b = [...document.querySelectorAll(sel)].find(e => e.getClientRects().length) as HTMLElement | undefined;
  b?.click();
  return !!b;
}, `[data-tid="call-monitor-navigate-cw-button"]${OUT}`);
// The switch opens Teams' "More" and "View" menus in the call window: only with the user's hands off it — the window not in
// focus or minimized, and no key or click in it for 15 s
export const handsOff = ({ now, inputAt, focused, minimized }: { now: number; inputAt: number; focused: boolean; minimized: boolean }) =>
  (!focused || minimized) && now - inputAt > 15_000;
// The network dropped in this call (at: when, since: the call's start) and lately: it may turn others' video off for 2
// minutes, not for the rest of the call (the user's hands on the window may hold the switch that long)
export const netDropped = (at: number, since: number, now: number) => at > since && now - at < 120_000;
// its two menus take ~3 s, more on a slow page: given up at 5 s, the switch still went on there, with no card to undo it
export const setIncomingVideo = (page: WebContents, want: 'off' | 'on'): ReturnType<typeof incomingVideo> => runOn(page, incomingVideo, want, 15_000);
// What the call brings in (netPage.ts peerWatch, videoIn), and a line for the log from two looks ms apart: kbit/s per
// stream (bytes × 8 / ms), the biggest first, streams that brought nothing left out; null on the first look
export const watchPeers = (page: WebContents): Promise<void> => runOn(page, peerWatch, null);
export type NetSnap = Awaited<ReturnType<typeof videoIn>>;
// stage: the page the call is drawn in, when it is not the one with its connections (Teams' own call window)
export const callIn = async (page: WebContents, stage = page): Promise<NetSnap> => {
  const [seen, share] = await Promise.all([runOn(page, videoIn, SHARE_STAGE), stage === page ? undefined : runOn(stage, s => !!document.querySelector(s), SHARE_STAGE)]);
  return { ...seen, share: share ?? seen.share };
};
export function netLine(prev: NetSnap | undefined, cur: NetSnap, ms: number): string | null {
  if (!prev) return null;
  const before = new Map(prev.streams.map(s => [s.id, s.bytes]));
  const rated = cur.streams.map(s => ({ ...s, kbps: before.has(s.id) ? Math.round(((s.bytes - before.get(s.id)!) * 8) / ms) : 0 }));
  const sum = (kind: string) => rated.filter(s => s.kind === kind).reduce((n, s) => n + s.kbps, 0);
  const video = rated.filter(s => s.kind === 'video' && s.kbps > 0).sort((a, b) => b.kbps - a.kbps).map(s => `${s.w}×${s.h}@${s.fps} ${s.kbps}`);
  return `in ${sum('video') + sum('audio')} kbit/s: video ${sum('video')}${video.length ? ` (${video.join(', ')})` : ''}, audio ${sum('audio')}; ${cur.pcs} connection${cur.pcs === 1 ? '' : 's'}`;
}
// A shared screen on Teams' stage hidden by a style, with Teams' zoom buttons for it, and back (calls.ts hideShare). The style
// alone left it coming in (2026-12-24: 70 to 250 kbit/s through 3 minutes hidden), so its stream stops too, Teams' own way: a
// tile's stream has a controller, in a state hook of a component over the tile, which at each updateVideoStreams starts or
// stops it by its shouldStartStream; one that says no unsubscribes, as for a tile off the stage. A share begun while hidden:
// within a second. What it answers is for the log; that nothing comes in, the log's "call net" tells (callIn).
export const hideShare = (page: WebContents, hide: boolean): Promise<string> => runOn(page, ([hide, stage]) => {
  type Stream = { isMounted: boolean; props?: { streamType?: string }; shouldStartStream?: () => boolean; updateVideoStreams(): void };
  const w = window as any, off: Set<Stream> = (w.__tbShareOff ??= new Set());
  const stream = (tile: Element): Stream | undefined => {
    const key = Object.keys(tile).find(k => k.startsWith('__reactFiber$'));
    for (let f = key ? (tile as any)[key] : null, i = 0; f && i < 15; f = f.return, i++)
      for (let h = f.memoizedState, n = 0; h && n < 200; h = h.next, n++) {
        const c = h.memoizedState;
        if (typeof c?.updateVideoStreams === 'function' && typeof c.shouldStartStream === 'function' && c.props?.streamType === 'ScreenSharing') return c;
      }
  };
  const stop = () => {
    for (const c of [...document.querySelectorAll(stage)].map(stream)) if (c && !off.has(c)) { off.add(c); c.shouldStartStream = () => false; c.updateVideoStreams(); }
  };
  clearInterval(w.__tbShareTimer);
  let turned = 0;
  if (hide) { stop(); turned = off.size; w.__tbShareTimer = setInterval(stop, 1000); }
  else {
    for (const c of off) { delete c.shouldStartStream; if (c.isMounted) { c.updateVideoStreams(); turned++; } } // a tile gone: not started again
    off.clear();
  }
  const style = document.getElementById('tb-share-hide');
  if (!hide) style?.remove();
  else if (!style) document.head.append(Object.assign(document.createElement('style'), { id: 'tb-share-hide', textContent: `${stage},[data-tid="screen-share-zoom-controls"]{display:none!important}` }));
  return !document.querySelector(stage) ? 'none on the stage' : `one on the stage, its stream ${turned ? (hide ? 'stopped' : 'started') : 'not found: the picture only'}`;
}, [hide, SHARE_STAGE]);
// Teams' banner «You're in the meeting on another device. Join on this one?» in the main window's Teams during a call in the
// call window (2026-12-17): to Teams' server the two pages are two devices. Its Join would join a second time or move the
// call out of the call window, so it goes with its own ✕. Teams' code (2026-12-15): a banner is [data-tid="banner-notification-id"]
// whose banner object has bannerScenario "EndpointTransfer"; its ✕ is the transparent icon button. true: one was closed.
export const dropTransferBanner = (page?: WebContents): Promise<boolean> => run(() => {
  const fibers = function* (e: Element, n: number) {
    const key = Object.keys(e).find(k => k.startsWith('__reactFiber$'));
    let f = key ? (e as unknown as Record<string, any>)[key] : null;
    for (let i = 0; f && i < n; i++, f = f.return) if (f.memoizedProps && typeof f.memoizedProps === 'object') yield f.memoizedProps as Record<string, any>;
  };
  const transfer = (e: Element) => { for (const p of fibers(e, 15)) if (p.bannerScenario === 'EndpointTransfer' || Object.values(p).some(v => v?.bannerScenario === 'EndpointTransfer')) return true; return false; };
  const close = (b: Element) => [...b.querySelectorAll<HTMLElement>('button')].find(x => { for (const p of fibers(x, 4)) if (p.appearance === 'transparent' && 'icon' in p) return true; return false; });
  const x = [...document.querySelectorAll('[data-tid="banner-notification-id"]')].filter(transfer).map(close).find(Boolean);
  x?.click();
  return !!x;
}, null, page);

// Soroka's plaque over the call in the call window: others' video off and back in one click (calls.ts othersVideo; the user's
// pick of 2026-12-16 over a button in Teams' bar, which packs its own buttons into "More" when narrow), and beside it a
// shared screen hidden and back (hideShare), only while one is on the stage. At the top left of what the window shows
// (left, top: the crop), under Teams' bar when that is at the top; only with a call screen (none at the join screen). Its
// layer, 1000: over the call (258 at most in Teams' styles), under Teams' menus (1030) and tooltips (1040 and up), which
// open down from the bar over it (2026-12-29). A click calls OTHERS, bound in every Teams page (pageLoad.ts watch), with
// 'share' for the second. null takes it away.
export const OTHERS = 'tbOthers';
type Look = { label: string; tip: string; off: boolean };
export type Plaque = Look & { left: number; top: number; share: Look };
export const othersPlaque = (page: WebContents, p: Plaque | null): Promise<void> => runOn(page, ([p, binding, hangup, bar, stage]) => {
  const w = window as any;
  clearInterval(w.__tbPlaque);
  if (!p) { for (const id of ['tb-others', 'tb-share']) document.getElementById(id)?.remove(); return; }
  const ns = 'http://www.w3.org/2000/svg';
  // a button made once, as the look says now; its icon's slash shown while off
  const button = (id: string, payload: string, icon: [string, Record<string, string>][], look: Look) => {
    let el = document.getElementById(id);
    if (!el) {
      el = document.createElement('button');
      el.id = id;
      (el as HTMLButtonElement).type = 'button';
      for (const ev of ['pointerdown', 'mousedown']) el.addEventListener(ev, e => e.stopPropagation()); // not Teams' stage's
      el.addEventListener('click', e => { e.stopPropagation(); (w[binding] ?? w.opener?.[binding])?.(payload); }); // Teams' own call window: bound in the page that opened it
      const svg = document.createElementNS(ns, 'svg');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('style', 'width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round;flex:none');
      for (const [tag, attrs] of [...icon, ['path', { d: 'M3.5 3.5l17 17', 'data-slash': '' }] as [string, Record<string, string>]]) {
        const part = document.createElementNS(ns, tag);
        for (const [k, v] of Object.entries(attrs)) part.setAttribute(k, v);
        svg.append(part);
      }
      el.append(svg, document.createElement('span'));
      document.body.append(el);
    }
    el.title = look.tip;
    el.setAttribute('aria-label', look.tip);
    el.lastElementChild!.textContent = look.label;
    (el.querySelector('[data-slash]') as SVGElement).style.display = look.off ? '' : 'none';
    el.style.cssText = 'position:fixed;z-index:1000;display:none;align-items:center;gap:6px;padding:5px 12px 5px 10px;margin:0;border:0;border-radius:16px;'
      + `background:rgba(30,30,30,.85);color:${look.off ? '#ff9aa2' : '#fff'};outline:1px solid ${look.off ? 'rgba(228,90,100,.6)' : 'rgba(255,255,255,.15)'};`
      + 'font:600 12px/1.3 "Segoe UI",system-ui,sans-serif;box-shadow:0 2px 8px rgba(0,0,0,.5);cursor:pointer;appearance:none;'
      + `left:${p.left + 12}px;top:${p.top + 8}px`;
    return el;
  };
  const others = button('tb-others', '', [['rect', { x: '2.75', y: '4.75', width: '18.5', height: '14.5', rx: '2.5' }], ['circle', { cx: '12', cy: '10.25', r: '2.5' }],
    ['path', { d: 'M7.25 17.25c.9-1.9 2.6-2.9 4.75-2.9s3.85 1 4.75 2.9' }]], p);
  const share = button('tb-share', 'share', [['rect', { x: '2.75', y: '3.75', width: '18.5', height: '12.5', rx: '2' }], ['path', { d: 'M8.5 20.25h7M12 16.25v4' }]], p.share);
  const place = () => {
    const r = document.querySelector(bar)?.getBoundingClientRect(), up = !!r && r.height > 0 && r.top < innerHeight / 2;
    const call = !!document.querySelector(hangup), top = `${(up ? Math.max(p.top, r!.bottom) : p.top) + 8}px`;
    others.style.top = share.style.top = top;
    others.style.display = call ? 'inline-flex' : 'none';
    share.style.display = call && document.querySelector(stage) ? 'inline-flex' : 'none';
    if (call) share.style.left = `${others.getBoundingClientRect().right + 8}px`;
  };
  place();
  w.__tbPlaque = setInterval(place, 1000);
}, [p, OTHERS, HANGUP, '[data-tid="ubar-toolbar-wrapper"]', SHARE_STAGE]);
