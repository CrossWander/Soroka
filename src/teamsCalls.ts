// Calls in Teams' page: the ringing toast and its buttons, joining a meeting, a call going on, the call window's compact view.
import type { WebContents } from 'electron';
import { run, bind, click, exists, within, chatList, openChat, openAt, OUT, MSG, dropVeil } from './teams';
import { netBad, incomingVideo } from './netPage';

// ---------- calls: an incoming call, or a meeting that started, as Teams shows it in its page ----------
// Teams' toast for them, at the bottom right, marks its parts with data-testid (its notifications app, read in its bundle):
// a call is calling-notification (or its compact layout), its round buttons in calling-actions, labelled by aria-label only;
// a started meeting is meeting-notification, its buttons in msn-actions, and the toast's ✕ (dismiss-toast-button) declines it.
// (reject-call-button / reject-meeting-button, looked for before, belong to a meeting room console: a web Teams never shows them.)
// The buttons are taken as they are, with Teams' own labels, and numbered for ringClick.
// title/message: the toast's text lines that are not button labels (the caller first). outline: its data-testid ids, for the log.
export type Ring = { kind: 'call' | 'meeting'; title: string; message: string; buttons: { label: string; reject: boolean }[]; outline: string };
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
    if (Array.isArray(r.buttons)) onChange({ kind: r.kind === 'call' ? 'call' : 'meeting', title: String(r.title ?? ''), message: String(r.message ?? ''),
      buttons: r.buttons.map((b: { label?: unknown; reject?: unknown }) => ({ label: String(b?.label ?? ''), reject: b?.reject === true })), outline: String(r.outline ?? '') });
  });
  await run(([name, toastSel]) => {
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
  }, [RING, TOAST]);
}
// A button of the ringing toast, by its number in Ring.buttons: a real click, so the veil of a summary reading goes first.
// Teams' toasts are hidden (teamsUi UI_CSS): shown for the press, and left shown if it fails, for the user's own click.
export async function ringClick(i: number) {
  await dropVeil();
  await run(() => document.documentElement.setAttribute('data-tb-press', ''));
  await click(`[data-tb-ring="${i}"]${OUT}`); // a message could carry one too
  await run(() => document.documentElement.removeAttribute('data-tb-press'));
}

// "Join" after Teams' own meeting toast is gone: the meeting chat named in the toast, and its Join button.
// The longest title in it: a meeting named with a part of another's title ("Daily") does not take its place.
export async function joinMeeting(text: string) {
  const c = (await chatList()).filter(x => x.type === 'meeting' && x.title && text.includes(x.title)).sort((a, b) => b.title.length - a.title.length)[0];
  if (!c) return false;
  await openChat(c);
  const join = `[data-tid="chat-join-button"]${OUT}`; // the chat header's, not a button-like thing in a message
  if (!(await exists(join, 3000))) return false;
  await click(join);
  return true;
}
// The meeting card's Join (calls.ts): the meeting's chat by its id, any chat, not only the drawn ones, then its Join
export async function joinById(id: string) {
  await openAt({ id, title: id });
  const join = `[data-tid="chat-join-button"]${OUT}`;
  if (!(await exists(join, 3000))) return false;
  await click(join);
  return true;
}
// A call or meeting in progress: its hang-up button ("Leave" is #hangup-button in a live call; the compact view's one not seen yet)
export const HANGUP = `[data-tid*="hangup" i]${OUT}, [id*="hangup" i]${OUT}`;
export const LEAVE = `#hangup-button${OUT}`;
// ...or the screen before joining a meeting (camera and microphone choice, the lobby): its parts are "prejoin-…"
export const CALL_UI = `${HANGUP}, [data-tid^="prejoin-"]${OUT}`;
export const inCall = (): Promise<boolean> => run(s => !!document.querySelector(s), CALL_UI);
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
const runOn = (page: WebContents, fn: (arg: any) => unknown, arg: unknown): Promise<any> =>
  within(page.executeJavaScript(`(${fn})(${JSON.stringify(arg)})`, true), 5_000, 'a script in the call window');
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
// what of the call's screen is still in the page (CALL_UI: what keeps the call window open once its call is over).
export type CallPlace = { away: boolean; at: string; hist: number; pip: boolean; hangup: string; tids: string; press: string; ui: string };
export const callPlace = (page: WebContents): Promise<CallPlace> => runOn(page, ([hangup, ui]) => {
  const w = window as any, tag = (e: Element) => e.getAttribute('data-tid') || e.id;
  const chain = (from: Element | null, n: number) => { const a: string[] = []; for (let e = from; e && a.length < n; e = e.parentElement) if (tag(e)) a.push(tag(e)); return a.join(' < '); };
  if (w.__tbPress === undefined) { w.__tbPress = ''; document.addEventListener('pointerdown', e => { w.__tbPress = chain(e.target as Element, 6); }, true); }
  const tids = new Set([...document.querySelectorAll('[data-tid]')].map(e => e.getAttribute('data-tid')!).filter(t => /monitor|pip|stage|return|resume|calling|meeting/i.test(t)));
  return { away: !!document.querySelector('[id^="chat-header-"]'), at: location.pathname + (location.hash.includes('=') ? '#…' : location.hash.split('?')[0].replace(/^(#\/(?:l\/[\w-]+|meet))\/.+/, '$1/…')), // a Teams link's ids name a meeting or a chat
    hist: history.length, pip: !!w.documentPictureInPicture?.window, hangup: chain(document.querySelector(hangup), 8), tids: [...tids].slice(0, 40).join(' '), press: w.__tbPress,
    ui: chain(document.querySelector(ui), 3) };
}, [HANGUP, CALL_UI]);
// The user's own "Leave" in Teams' call bar, and Teams on the chat after it: the call is over for them, whatever Teams still
// keeps in the page (2026-12-10: the daily left by the user, the last one in it, the call window stood over its chat). Or
// the call screen gone after it, with no chat: Teams' own end screen after a meeting (2026-12-15: the window stood 10 s)
// Any of Teams' hang-up buttons, as HANGUP finds them: a meeting's is hangup-main-btn (2026-12-15: the window stood 10 s)
export const leftByHangup = (p: CallPlace) => /hangup/i.test(p.press.split(' < ')[0]) && (p.away || !p.ui);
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
export const setIncomingVideo = (page: WebContents, want: 'off' | 'on'): Promise<'off' | 'on' | 'already' | 'missing' | 'busy'> => runOn(page, incomingVideo, want);
