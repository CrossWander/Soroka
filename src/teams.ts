// Drives the Teams web page in the hidden window: DOM reads via executeJavaScript, real input via the DevTools protocol.
// Selectors use Teams' own data-tid / ids and image names, not UI texts, so any Teams language works.
import type { WebContents } from 'electron';
import { storePage, type StoreArg } from './storePage';

export const TEAMS_URL = 'https://teams.cloud.microsoft/';
// preview: the last message as the chat list shows it ("Author: text" in group chats, cut by Teams); time: "16:33" today, a date before
// last*: only from Teams' local data (store.ts), not from the screen
export type Chat = { id: string; title: string; preview: string; time: string; type: string; unread: boolean; mention: boolean;
  lastId?: string; lastAt?: number; lastMine?: boolean; lastAuthor?: string };
// replyTo, quote: a quoted reply's author and text, kept out of the message's own text
// images: the srcs of the message's pictures (not its emoji), for imageData
export type Message = { id: string; author: string; mine: boolean; text: string; replyTo?: string; quote?: string; images?: string[] };
export type ChatRef = Pick<Chat, 'id' | 'title'>;

export const fail = (status: number, message: string) => Object.assign(new Error(message), { status });
export const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
// Teams may render emoji as images, so text checks compare without them.
export const plain = (t: string) => t.replace(/[\p{Extended_Pictographic}️​-‍⁠﻿]/gu, '').replace(/\s+/g, ' ').trim();

// Teams' own pages: the app talks to these only.
export const TEAMS_PAGE = /^https:\/\/([\w-]+\.)*(teams\.cloud\.microsoft|teams\.microsoft\.com|teams\.live\.com)\//;
// A page that stopped answering (a hung renderer) fails the step instead of holding the app's queue for ever.
const within = <T>(p: Promise<T>, ms: number, what: string) => new Promise<T>((ok, no) => {
  const timer = setTimeout(() => no(fail(504, `the Teams page did not answer in ${ms / 1000} s (${what})`)), ms);
  p.then(v => { clearTimeout(timer); ok(v); }, e => { clearTimeout(timer); no(e); });
});

// The driver's primitives (run, cdp, click, press, waitFor, exists…) are exported for the teams*.ts files only.
let wc: WebContents;
export const cdp = (method: string, params: object = {}) => within(wc.debugger.sendCommand(method, params), 20_000, method);

export function attach(contents: WebContents) {
  wc = contents;
  if (!wc.debugger.isAttached()) wc.debugger.attach('1.3'); // a call window's page coming back to the chats window has it still
}
// Microsoft's sign-in pages (and a company's own) draw light whatever the scheme: in a dark theme Chromium's own darkening goes
// on them, and off again for Teams, which has a dark theme of its own. Kept by the page across loads: set on every navigation.
export const darkenSignIn = (on: boolean) => cdp('Emulation.setAutoDarkModeOverride', on ? { enabled: true } : {});
// Call once a page is loaded (hangs before that): the hidden window then takes keyboard input.
export const emulateFocus = () => cdp('Emulation.setFocusEmulationEnabled', { enabled: true });
// The window hidden or back, told to Teams' page as Teams' own app tells it (it reports its window's visibility and focus):
// hidden, Teams leaves new messages in the open chat unread, as a hidden Teams does, so the user's chat can stay open.
// Only what the page's scripts see changes (visibilityState, hidden, hasFocus and their events): the focus emulation stays, so
// Soroka's keys still reach a hidden page. A new document starts visible: told again on its dom-ready (main.ts).
const HIDE = (hidden: boolean) => {
  const w = window as any;
  if (!w.__tbVis) {
    w.__tbVis = true;
    const proto = Document.prototype, vis = Object.getOwnPropertyDescriptor(proto, 'visibilityState')!, hid = Object.getOwnPropertyDescriptor(proto, 'hidden')!;
    const focus = proto.hasFocus;
    Object.defineProperty(document, 'visibilityState', { configurable: true, get() { return w.__tbHidden ? 'hidden' : vis.get!.call(this); } });
    Object.defineProperty(document, 'hidden', { configurable: true, get() { return w.__tbHidden ? true : hid.get!.call(this); } });
    document.hasFocus = function () { return w.__tbHidden ? false : focus.call(this); };
  }
  if (!!w.__tbHidden === hidden) return false;
  w.__tbHidden = hidden;
  document.dispatchEvent(new Event('visibilitychange'));
  window.dispatchEvent(new FocusEvent(hidden ? 'blur' : 'focus'));
  return true; // changed
};
// in order: a hide and a show close together end as the last one says
let telling: Promise<unknown> = Promise.resolve();
export const pageHidden = (hidden: boolean): Promise<boolean> => (telling = telling.then(() => run(HIDE, hidden), () => run(HIDE, hidden))) as Promise<boolean>;

// Runs fn inside the page. fn is serialized: it must not use anything from this module and must return plain data.
// A page that never loaded anything waits for a load to run a script, for ever: the fresh page a call leaves behind (popOutCall)
// loads in its turn in the app's queue, so a task already in it would wait for itself. There it fails at once.
export const run = (fn: (arg: any) => unknown, arg: unknown = null): Promise<any> => !wc.getURL() ? Promise.reject(fail(503, 'Teams page not loaded yet'))
  : within(wc.executeJavaScript(`(${fn})(${JSON.stringify(arg)})`, true), 30_000, 'a script');
// Teams' own local data, read in its page without touching the view (storePage.ts; store.ts uses it)
export const storeRun = (arg: StoreArg): Promise<any> => run(storePage, arg);

export async function waitFor(fn: (arg: any) => unknown, arg: unknown = null, timeout = 15_000) {
  for (const end = Date.now() + timeout; ; await sleep(250)) {
    if (await run(fn, arg).catch(() => false)) return true; // fails while the page navigates
    if (Date.now() > end) return false;
  }
}
export const exists = (sel: string, timeout?: number) => waitFor(s => !!document.querySelector(s), sel, timeout);
// Teams' left rail is there on every view (Chat, Activity, Teams), unlike the chat list; the loading screen keeps the focus.
export const ready = (timeout = 0) => waitFor(() => !!document.querySelector('[data-tid="app-bar-wrapper"]')
  && !document.getElementById('loading-screen')?.getClientRects().length, null, timeout);
// Teams' own app ids on the rail: Activity and Chat
const ACTIVITY = '[data-tid="14d6962d-6eeb-4f48-8890-de55454bb136"]', CHAT_APP = '[data-tid="86fcd49b-61a2-4701-b771-54728cd291fb"]';
// The page elements the app's features stand on, looked up without a click: after a Teams update a missing one means
// that feature has stopped working. null: cannot tell from the current view (no chat open, or Activity shown).
export const selfCheck = (): Promise<Record<string, boolean | null>> => run(() => {
  const has = (s: string) => !!document.querySelector(s);
  const listShown = has('[role="tree"]'), pane = document.querySelector('[data-tid="message-pane-list-viewport"]') as HTMLElement | null;
  const chatOpen = !!pane && pane.innerText.trim().length > 40; // an empty new chat has no messages to find
  const items = [...document.querySelectorAll('[role="treeitem"][data-item-type="chat"]')];
  return {
    rail: has('[data-tid="app-bar-wrapper"]'),
    chat: has('[data-tid="86fcd49b-61a2-4701-b771-54728cd291fb"]'),
    activity: has('[data-tid="14d6962d-6eeb-4f48-8890-de55454bb136"]'),
    list: listShown ? has('[role="treeitem"][data-item-type="chat"] [id^="title-chat-list-item_"]') : null,
    // a chat's id ("<kind>|<id>") and the ids its unread and @mention marks are named by
    ids: listShown && items.length ? items.every(e => (e.getAttribute('data-fui-tree-item-value') || '').includes('|')) : null,
    marks: listShown && items.length ? items.some(e => (e.getAttribute('aria-labelledby') || '').includes('chat-list-item_')) : null,
    header: chatOpen ? has('[id^="chat-header-"]') : null,
    messages: chatOpen ? has('[data-tid="chat-pane-message"][data-mid]') && has('[id^="content-"]') : null,
    compose: chatOpen ? has('[id^="new-message-"]') : null,
    chips: chatOpen && has('[id^="chat-header-"]') ? has('[data-tb-chips]') : null, // Soroka's buttons above the box (watchUi)
    menu: has('[data-tid="more-options-header"]'),
    bar: has('[data-tb-group]'), // Soroka's ▤ ⚙ in Teams' header (watchUi)
  };
});

// Back to the chat list from Activity or Teams (the user's, or the app's own visit to Activity).
export async function showChats(stop?: () => boolean) {
  if (await exists('[role="tree"]', 0)) return;
  await click(CHAT_APP, 0, stop);
  if (!(await exists('[role="tree"]', 10_000))) throw fail(502, 'the chat list did not open');
}

// Soroka's own presses on their way: Electron reports each once to the page's 'before-mouse-event' like the user's (its keys it
// does not), before the command returns (seen 2026-12-01). Counted, not timed: a user's click meanwhile is one press more.
let ownPresses = 0;
export const ownPress = () => ownPresses > 0 && (ownPresses--, true);
// Real mouse click in the middle of the index-th match (negative index counts from the end). stop: the user went on meanwhile,
// asked right before the press: a page just back from the page file answers in seconds, and the user's own click comes first.
export async function click(sel: string, index = 0, stop?: () => boolean) {
  const at = await run(({ sel, index }) => {
    const e = [...document.querySelectorAll(sel)].at(index);
    if (!e) return null;
    e.scrollIntoView({ block: 'center' });
    const r = e.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }, { sel, index });
  if (!at) throw fail(404, `not found: ${sel}`);
  for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) {
    const press = type === 'mousePressed';
    if (press) { if (stop?.()) throw fail(409, 'the user went on'); ownPresses++; }
    try { await cdp('Input.dispatchMouseEvent', { type, x: at.x, y: at.y, button: 'left', clickCount: 1 }); }
    finally { if (press) ownPresses = 0; } // reported by now; one never reported must not take the user's next click
  }
}

const KEYS: Record<string, { key: string; code: string; windowsVirtualKeyCode: number; text?: string }> = {
  Enter: { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' },
  Escape: { key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 },
  Tab: { key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 },
  End: { key: 'End', code: 'End', windowsVirtualKeyCode: 35 },
  Backspace: { key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8 },
  Delete: { key: 'Delete', code: 'Delete', windowsVirtualKeyCode: 46 },
  a: { key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65 },
};
export const CTRL = 2, SHIFT = 8;
export async function press(name: string, modifiers = 0) {
  const { text, ...key } = KEYS[name];
  const typed = modifiers & CTRL ? undefined : text;
  await cdp('Input.dispatchKeyEvent', { type: typed ? 'keyDown' : 'rawKeyDown', modifiers, ...key, text: typed });
  await cdp('Input.dispatchKeyEvent', { type: 'keyUp', modifiers, ...key });
}

const TYPES: Record<string, string> = {
  OneGQL_OneOnOneChatConversation: 'direct', OneGQL_GroupChatConversation: 'group',
  OneGQL_MeetingChatConversation: 'meeting', OneGQL_SelfChatConversation: 'self',
};
// Unread and personal @mention come from aria-labelledby ids, which do not depend on the UI language.
export async function chatList(): Promise<Chat[]> {
  const raw: (Chat & { kind: string })[] = await run(() => [...document.querySelectorAll('[role="treeitem"][data-item-type="chat"]')].map(e => {
    // value is "<folder kind>|<folder id>/<chat kind>|<chat id>" inside a folder, "<chat kind>|<chat id>" outside
    const [kind, id] = (e.getAttribute('data-fui-tree-item-value') || '').split('/').pop()!.split('|');
    const by = (e.getAttribute('aria-labelledby') || '').split(/\s+/);
    // title / time / last message have their own ids: "<part>-chat-list-item_<chat id>"
    const part = (name: string) => ((e.querySelector(`[id^="${name}-chat-list-item_"]`) as HTMLElement | null)?.innerText || '').replace(/\s+/g, ' ').trim();
    return { id, kind, title: part('title'), preview: part('message-preview'), time: part('time'),
      unread: by.some(x => x.includes('chat_list_unread_text')), mention: by.some(x => x.includes('simple_collab_voiceover_personal_mention_string')) };
  }));
  const seen = new Set<string>(); // a favourite chat is listed twice
  return raw.filter(c => c.id && !seen.has(c.id) && seen.add(c.id)).map(({ kind, ...c }) => ({ ...c, type: TYPES[kind] ?? kind }));
}

// Calls onChange soon after the set of unread chats or their last messages changes: Teams updates the page itself,
// a MutationObserver in the page notices and calls a DevTools binding. Install again after every page load.
// Page → app calls go through DevTools bindings; one listener serves them all.
// Only Teams' own page may call them: a binding stays in the page across navigations, to a sign-in page or wherever a link leads.
const bindings = new Map<string, (payload: string) => void>();
export async function bind(name: string, fn: (payload: string) => void) {
  const page = wc;
  if (!page.debugger.listenerCount('message'))
    page.debugger.on('message', (_e, method, params) => {
      if (method !== 'Runtime.bindingCalled' || !TEAMS_PAGE.test(page.getURL())) return;
      try { bindings.get(params.name)?.(String(params.payload)); } catch { /* a malformed call: nothing to do */ }
    });
  bindings.set(name, fn);
  await cdp('Runtime.addBinding', { name });
}
const BINDING = 'tbChatsChanged';
export async function watchChats(onChange: () => void) {
  await bind(BINDING, () => onChange());
  await run(name => {
    const w = window as any;
    w.__tbWatch?.disconnect();
    const unread = () => [...document.querySelectorAll('[role="treeitem"][data-item-type="chat"]')]
      .filter(e => (e.getAttribute('aria-labelledby') || '').includes('chat_list_unread_text'))
      .map(e => `${e.getAttribute('data-fui-tree-item-value')} ${e.querySelector('[id^="message-preview-chat-list-item_"]')?.textContent}`).join('\n');
    let last = unread(), timer = 0;
    w.__tbWatch = new MutationObserver(() => { // Teams changes the page constantly: compare at most twice a second
      if (timer) return;
      timer = window.setTimeout(() => { timer = 0; const now = unread(); if (now !== last) { last = now; w[name]?.(''); } }, 500);
    });
    w.__tbWatch.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['aria-labelledby'] });
  }, BINDING);
}

// Teams' own parts, never the inside of a message: a card or formatted text in a message might carry an id or a data-tid
// that looks like one of them (not seen; nothing known keeps a message's markup from bringing one).
const MSG = '[data-tid="chat-pane-message"]';
const OUT = `:not(${MSG} *)`;
export const BOX = `[id^="new-message-"]${OUT}`;

// ---------- calls: an incoming call, or a meeting that started, as Teams shows it in its page ----------
// Teams' toast for them, at the bottom right, marks its parts with data-testid (its notifications app, read in its bundle):
// a call is calling-notification (or its compact layout), its round buttons in calling-actions, labelled by aria-label only;
// a started meeting is meeting-notification, its buttons in msn-actions, and the toast's ✕ (dismiss-toast-button) declines it.
// (reject-call-button / reject-meeting-button, looked for before, belong to a meeting room console: a web Teams never shows them.)
// The buttons are taken as they are, with Teams' own labels, and numbered for ringClick.
// title/message: the toast's text lines that are not button labels (the caller first). outline: its data-testid ids, for the log.
export type Ring = { kind: 'call' | 'meeting'; title: string; message: string; buttons: { label: string; reject: boolean }[]; outline: string };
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
export async function ringClick(i: number) {
  if (veiling) { await veiling.page.removeInsertedCSS(veiling.key).catch(() => {}); veiling = null; }
  await click(`[data-tb-ring="${i}"]${OUT}`); // a message could carry one too
}
// Teams' own toasts in this page, of any kind, reported once each — only logged for now, to learn what Teams shows here.
// Each sits in a notification-wrapper; its content's data-testid is the kind (normal-notification for a message,
// calling-notification, meeting-notification, calling-notification-compact-layout). title: the content's first text line.
export type TeamsToast = { kind: string; title: string; outline: string };
const TOASTS = 'tbToasts';
export async function watchToasts(onToast: (toast: TeamsToast) => void) {
  await bind(TOASTS, payload => {
    const x = JSON.parse(payload);
    onToast({ kind: String(x.kind ?? ''), title: String(x.title ?? ''), outline: String(x.outline ?? '') });
  });
  await run(([name, sel]) => {
    const w = window as any;
    w.__tbToasts?.disconnect();
    const seen = new WeakSet<Element>();
    let timer = 0;
    const look = () => {
      timer = 0;
      for (const e of document.querySelectorAll(sel)) {
        if (seen.has(e) || !e.getClientRects().length) continue;
        seen.add(e);
        const content = e.querySelector('[data-testid$="-notification"], [data-testid$="-compact-layout"]') ?? e;
        let title = '';
        const walk = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
        for (let n = walk.nextNode(); n && !title; n = walk.nextNode()) if (!n.parentElement?.closest('button')) title = n.textContent!.trim();
        w[name]?.(JSON.stringify({ kind: content.getAttribute('data-testid') || '', title: title.slice(0, 80),
          outline: [...e.querySelectorAll('[data-testid]')].map(x => x.getAttribute('data-testid')).join(' ').slice(0, 300) }));
      }
    };
    w.__tbToasts = new MutationObserver(() => { if (!timer) timer = window.setTimeout(look, 500); });
    w.__tbToasts.observe(document.body, { subtree: true, childList: true });
    look();
  }, [TOASTS, `[data-testid="notification-wrapper"]${OUT}`]);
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

// ---------- Teams asking to sign in again ----------
// Its banner ("Sign in again… a request from your IT department or Teams") has a Sign in button that here only retries
// Teams' quiet sign-in in the page, which Microsoft refuses when it wants the password again: nothing happens. Told when
// the button comes ('shown') and goes ('gone'), the state as it is at every (re)attach, and its click ('click'), so the
// app says so even with the window hidden and opens Microsoft's sign-in itself.
// ponytail: the button is told by its label in a ru/uk/en Teams (outside messages); another language: the banner as it is.
const SIGNIN = 'tbSignIn';
export async function watchSignIn(onChange: (what: 'shown' | 'gone' | 'click') => void) {
  await bind(SIGNIN, what => { if (what === 'shown' || what === 'gone' || what === 'click') onChange(what); });
  await run(([name, msg]) => {
    const w = window as any;
    const LABEL = /^(войти|увійти|sign in)$/i;
    const ours = (b: Element | null) => !!b && !b.closest(msg) && LABEL.test((b.textContent ?? '').trim());
    if (w.__tbSignIn) document.removeEventListener('click', w.__tbSignIn, true);
    w.__tbSignIn = (e: Event) => { if (ours((e.target as Element | null)?.closest?.('button') ?? null)) w[name]?.('click'); };
    document.addEventListener('click', w.__tbSignIn, true);
    const read = () => [...document.querySelectorAll('button')].some(b => ours(b) && b.getClientRects().length) ? 'shown' : 'gone';
    w.__tbSignInSeen?.disconnect();
    let last = read(), timer = 0;
    w[name]?.(last);
    w.__tbSignInSeen = new MutationObserver(() => { // once a second at most: the banner is no call
      if (timer) return;
      timer = window.setTimeout(() => { timer = 0; const now = read(); if (now !== last) { last = now; w[name]?.(now); } }, 1000);
    });
    w.__tbSignInSeen.observe(document.body, { subtree: true, childList: true });
  }, [SIGNIN, MSG]);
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
// ---------- Jira: a ticket's status and name in the chat's messages ----------
// In a message's text (not in link previews, not in the compose box):
// - a link to <base>/browse/KEY gets data-tb-jira, which the app's style draws after the link;
// - a bare key ("PROJ-123") Jira knows is underlined and opens in Jira on a click, and the text goes after the run of
//   text it stands in, in an empty element of the app's own, also drawn by the style.
// Teams draws its messages with React, which keeps its own text nodes: they are never cut or changed. The underline is a
// CSS highlight (no element), the click is caught on the document, the app's elements are only added next to Teams' own;
// and since a style draws all the texts, the messages' text as read (innerText: the app's own reading) stays as it was.
// Keys with no text yet, or an expired one, go to onKeys, jiraText brings the answer; a click on a key goes to onOpen.
// base '' takes it all away.
const JIRA = 'tbJira', JIRA_OPEN = 'tbJiraOpen';
export const JIRA_KEY = /^[A-Z][A-Z0-9]{1,9}-\d{1,6}$/;
export async function watchJira(base: string, onKeys: (keys: string[]) => void, onOpen: (key: string) => void) {
  await bind(JIRA, payload => {
    const keys: unknown = JSON.parse(payload);
    if (Array.isArray(keys)) onKeys(keys.filter(k => typeof k === 'string' && JIRA_KEY.test(k)).slice(0, 50));
  });
  let opened = 0; // one ticket a second at most, whatever the page sends
  await bind(JIRA_OPEN, key => { if (Date.now() - opened > 1000) { opened = Date.now(); onOpen(key); } });
  await run(([name, openName, base]) => {
    const w = window as any;
    w.__tbJira?.disconnect();
    if (w.__tbJiraClick) document.removeEventListener('click', w.__tbJiraClick, true);
    w.__tbJiraInfo = {}; // key → { text, until, found }
    w.__tbJiraAsked = new Set();
    for (const a of document.querySelectorAll('a[data-tb-jira]')) a.removeAttribute('data-tb-jira');
    for (const s of document.querySelectorAll('span.tb-jira')) s.remove();
    (CSS as any).highlights?.delete('tb-jira');
    if (!base) return;
    if (!document.getElementById('tb-jira')) {
      const s = document.createElement('style');
      s.id = 'tb-jira'; // inline-block: the link's underline stays off the text
      s.textContent = 'a[data-tb-jira]::after,span.tb-jira::after{content:"· " attr(data-tb-jira);display:inline-block;margin-left:5px;color:var(--colorNeutralForeground3,#888);text-decoration:none}'
        + '::highlight(tb-jira){text-decoration:underline dotted;text-underline-offset:3px;color:var(--colorBrandForegroundLink,#5b5fc7)}';
      document.head.append(s);
    }
    const prefix = `${base.toLowerCase()}/browse/`;
    const KEY = /\b[A-Z][A-Z0-9]{1,9}-\d{1,6}\b/g;
    let keysAt = new WeakMap<Text, { start: number; end: number; key: string }[]>(); // the underlined keys, for a click
    const ask = (key: string, want: string[]) => {
      const info = w.__tbJiraInfo[key];
      if ((!info || Date.now() > info.until) && !w.__tbJiraAsked.has(key)) { w.__tbJiraAsked.add(key); want.push(key); }
      return info;
    };
    const scan = () => {
      const want: string[] = [], ranges: Range[] = [], kept = new Set<Element>();
      keysAt = new WeakMap();
      for (const content of document.querySelectorAll('[data-tid="chat-pane-message"] [id^="content-"]')) {
        for (const a of content.querySelectorAll<HTMLAnchorElement>('a[href]')) {
          const key = a.href.toLowerCase().startsWith(prefix) && !a.isContentEditable ? a.href.slice(prefix.length).match(/^([a-z][a-z0-9]{1,9}-\d{1,6})(?:[/?#]|$)/i)?.[1].toUpperCase() : undefined;
          const info = key && ask(key, want);
          if (info?.text && a.getAttribute('data-tb-jira') !== info.text) a.setAttribute('data-tb-jira', info.text);
          if (info && !info.text) a.removeAttribute('data-tb-jira');
        }
        const walk = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
        for (let node = walk.nextNode() as Text | null; node; node = walk.nextNode() as Text | null) {
          if (!node.parentElement || node.parentElement.isContentEditable || node.parentElement.closest('a, code, pre')) continue; // an edited message: its editor's own
          const text = node.nodeValue ?? '', found: { start: number; end: number; key: string }[] = [];
          for (const m of text.matchAll(KEY)) if (ask(m[0], want)?.found) found.push({ start: m.index!, end: m.index! + m[0].length, key: m[0] });
          if (!found.length) continue;
          keysAt.set(node, found);
          for (const f of found) { const r = new Range(); r.setStart(node, f.start); r.setEnd(node, f.end); ranges.push(r); }
          // the key named again only where the text goes on after it, or there are several
          const label = found.map(f => (found.length > 1 || /[\p{L}\p{N}]/u.test(text.slice(f.end)) ? `${f.key}: ` : '') + w.__tbJiraInfo[f.key].text).join('; ');
          let note = node.nextSibling as Element | null;
          if (!(note instanceof HTMLSpanElement && note.classList.contains('tb-jira'))) { note = Object.assign(document.createElement('span'), { className: 'tb-jira' }); node.after(note); }
          if (note.getAttribute('data-tb-jira') !== label) note.setAttribute('data-tb-jira', label);
          kept.add(note);
        }
      }
      for (const s of document.querySelectorAll('span.tb-jira')) if (!kept.has(s)) s.remove(); // its text changed or went
      (CSS as any).highlights?.set('tb-jira', new (window as any).Highlight(...ranges));
      if (want.length) w[name]?.(JSON.stringify(want));
    };
    w.__tbJiraScan = scan;
    w.__tbJiraClick = (e: MouseEvent) => { // a click on an underlined key, not the end of selecting text
      const at = (document as any).caretPositionFromPoint?.(e.clientX, e.clientY);
      const hit = at && keysAt.get(at.offsetNode)?.find(f => at.offset >= f.start && at.offset < f.end);
      if (!hit || String(getSelection() ?? '')) return;
      e.preventDefault(); e.stopPropagation();
      w[openName]?.(hit.key);
    };
    document.addEventListener('click', w.__tbJiraClick, true);
    let timer = 0;
    w.__tbJira = new MutationObserver(() => { if (!timer) timer = window.setTimeout(() => { timer = 0; scan(); }, 500); });
    w.__tbJira.observe(document.body, { subtree: true, childList: true });
    scan();
  }, [JIRA, JIRA_OPEN, base]);
}
// The text after a ticket's links and keys ('' for none), for how long it holds before the page asks again, and whether
// Jira knows the ticket: only then a bare key is marked (UTF-8 or ISO-8601 look like keys too).
export const jiraText = (key: string, text: string, ttl: number, found: boolean) => run(([key, text, ttl, found]) => {
  const w = window as any;
  if (!w.__tbJiraInfo) return;
  w.__tbJiraInfo[key] = { text, until: Date.now() + ttl, found };
  w.__tbJiraAsked.delete(key);
  w.__tbJiraScan?.();
}, [key, text, ttl, found]);
// Chromium's "memory is short" pass and a full garbage collection: the page drops what it can rebuild.
export const trimMemory = () => cdp('Memory.simulatePressureNotification', { level: 'critical' }).then(() => cdp('HeapProfiler.collectGarbage'));

// The chat a Claude session names by its title or a part of it, in chats newest first (store.readChats): one titled exactly
// so (the newest of those), else the only one whose title has it; several: 409 with the 5 newest, never one picked.
export function findChat(part: string, chats: Chat[]) {
  const exact = chats.find(c => c.title === part);
  if (exact) return exact;
  const hits = chats.filter(c => c.title.includes(part));
  if (!hits.length) throw fail(404, `no chat matches "${part}"`);
  if (hits.length > 1) throw fail(409, `ambiguous "${part}": ${hits.slice(0, 5).map(c => c.title).join(' | ')}${hits.length > 5 ? ` | … ${hits.length - 5} more` : ''}`);
  return hits[0];
}
export async function selfChat() {
  const c = (await chatList()).find(x => x.type === 'self');
  if (!c) throw fail(500, 'self-chat "(вы)" not in the chat list');
  return c;
}
// The user's display name: the self-chat title without its "(you)" suffix in whatever language.

// The user's own status as their avatar button names it ("Ваш профиль, состояние Не беспокоить"), in Teams' language.
export const myStatus = (): Promise<string> => run(() => document.getElementById('idna-me-control-avatar-trigger')?.getAttribute('aria-label') ?? '');
// ---------- theme ----------
// Teams draws itself in the scheme the app set: its page background is dark exactly when prefers-color-scheme says dark.
export const themeFollowed = (): Promise<boolean> => run(() => {
  const [r, g, b, a = 1] = (getComputedStyle(document.body).backgroundColor.match(/[\d.]+/g) ?? []).map(Number);
  return !a || (r + g + b < 384) === matchMedia('(prefers-color-scheme: dark)').matches; // a transparent body tells nothing
});
const step = async (sel: string, what: string, timeout = 8000) => {
  if (!(await exists(sel, timeout))) throw fail(502, `${what} not found in Teams`);
  await click(sel);
};
// A section of Teams' settings (… → Settings → section); the caller goes back to the chats.
async function settingsSection(section: string) {
  await click('[data-tid="more-options-header"]');
  await step('[data-tid="settings-button-menu"]', 'Settings', 3000);
  await step(`[data-tid="${section}"]`, `the "${section}" settings`);
}
// Teams' own theme set to "as the operating system" (… → Settings → Appearance), so it follows the app's theme from then on.
export async function followSystemTheme() {
  try {
    await settingsSection('appearance');
    await step('[data-tid="appearance-settings-theme-selector-dropdown"]', 'the theme choice');
    await step('[data-tid="appearance-settings-theme-selector-dropdown-followOsTheme-dropdown-option"]', 'the "as the system" theme', 3000);
  } finally { await showChats(); }
}
// Teams' app language (Settings → General → "Language and regional formats"): the locale's option ("uk-UA"), then "Save and
// restart", and Teams reloads its page in it. Its switch "Use the Microsoft 365 account's language" goes off first: on, it keeps
// the account's language. false: Teams has that language already, nothing changed.
export async function setLanguage(locale: string) {
  let applied = false;
  try {
    await settingsSection('general');
    if (!(await exists('[data-tid="language-dropdown-combobox"]', 8000))) throw fail(502, 'the language choice not found in Teams');
    const SWITCH = '[data-tid="language-switch-toggle-switch"]';
    if (await run(s => document.querySelector(s)?.getAttribute('data-checked') === 'true', SWITCH)) await click(SWITCH);
    await click('[data-tid="language-dropdown-combobox"]');
    const option = `[data-tid="language-dropdown-${locale.toLowerCase()}-combobox-option"]`;
    if (!(await exists(option, 4000))) { await press('Escape'); throw fail(404, `Teams has no language ${locale}`); }
    if (await run(s => document.querySelector(s)?.getAttribute('aria-selected') === 'true', option)) { await press('Escape'); return false; }
    await click(option);
    await step('[data-tid="apply-language-change-button"]', '"Save and restart"', 4000);
    applied = true;
    return true;
  } finally { if (!applied) await showChats().catch(() => {}); } // applied: the page reloads by itself
}

// ---------- Activity: mentions in channels ----------
// kind: the icon Teams gives the item — iconsMention (you), everyoneMentionIcon, tagIcon, followChannelIcon (a new post)…
// title: who did what, in Teams' words; where: the channel or chat.
export type Activity = { id: string; kind: string; title: string; text: string; where: string };
// A number on the Activity button: something new there. ponytail: its badge was never seen unread; the caller also reads on a timer
export const activityBadge = (): Promise<boolean> => run(s => {
  const b = document.querySelector(s) as HTMLElement | null;
  return !!b && (/\d/.test(b.innerText) || !!b.querySelector('[class*="adge"]'));
}, ACTIVITY);
// The latest items of the Activity feed; Teams is back on the chat list afterwards.
export async function activity(): Promise<Activity[]> {
  await click(ACTIVITY);
  try {
    if (!(await exists('[data-tid="activity-feed-list-item"]', 10_000))) return [];
    return await run(() => [...document.querySelectorAll('[data-tid="activity-feed-list-item"]')].slice(0, 20).map(e => {
      const id = e.querySelector('[data-tid^="activity-feed-item-media-"]')?.getAttribute('data-tid')?.slice('activity-feed-item-media-'.length) ?? '';
      const part = (name: string) => (document.getElementById(`activity-feed-item-${name}-${id}`) as HTMLElement | null)?.innerText.replace(/\s+/g, ' ').trim() ?? '';
      return { id, kind: e.querySelector('[data-tid^="activity-feed-item-activity-icon-"] svg[data-testid]')?.getAttribute('data-testid') ?? '',
        title: part('title'), text: part('message-preview'), where: part('location') };
    }).filter(a => a.id));
  } finally { await showChats(); }
}
// Opens an Activity item where Teams shows it (the channel post), for the user: the page stays there.
export async function openActivity(id: string) {
  await click(ACTIVITY);
  const item = `[data-tid="activity-feed-item-media-${id}"]`;
  if (!(await exists(item, 10_000))) throw fail(404, 'the item is no longer in Activity');
  await click(item);
}
const HEADER = `[id^="chat-header-"]${OUT}`;
export const currentChatId =(): Promise<string | undefined> => run(h => document.querySelector(h)?.id.replace('chat-header-', ''), HEADER);
const header = ([h, id]: string[]) => [...document.querySelectorAll(h)].some(e => e.id === `chat-header-${id}`);
export const isOpen = (c: ChatRef): Promise<boolean> => run(header, [HEADER, c.id]);
export async function openChat<T extends ChatRef>(c: T, stop?: () => boolean) {
  if (await isOpen(c)) return c;
  await showChats(stop);
  // right after load the list still shifts and a click can miss, so retry
  for (let attempt = 1; ; attempt++) {
    await click(`[role="treeitem"][data-fui-tree-item-value$="|${c.id}"]`, 0, stop);
    if (await waitFor(header, [HEADER, c.id], 5000)) break;
    if (attempt === 3) throw fail(502, `chat "${c.title}" did not open`);
  }
  await exists('[id^="message-body-"]');
  return c;
}
// A chat opened the way Teams' own notifications open it: its chatById, at a message when given (Teams scrolls there), any
// chat, not only the drawn ones. Reached through Teams' React context (entityCommanding); ponytail: an inner API of Teams,
// so without it the list is clicked and the view scrolled to the message (backTo), as before.
export async function openAt(c: ChatRef, mid?: string) {
  const called = await run(({ id, mid }) => {
    const el = document.querySelector('[data-tid="app-bar-wrapper"]') as any, key = el && Object.keys(el).find(k => k.startsWith('__reactFiber$'));
    let ec: any;
    for (let f = key ? el[key] : null; f && !ec; f = f.return) ec = f.memoizedProps?.value?.entityCommanding;
    if (typeof ec?.chat?.chatById !== 'function') return false;
    // the command as Teams' own callers give it; without it chatById does nothing
    const entityCommand = { stateTransition: 'new', visibilityState: 'show', correlation: { id: crypto.randomUUID(), source: 'NotificationsActivation', startTimestamp: Date.now() } };
    void Promise.resolve(ec.chat.chatById(id, { entityCommand, ...(mid ? { entityOptions: { messageId: mid } } : {}) })).catch(() => {});
    return true;
  }, { id: c.id, mid }).catch(() => false);
  if (called && await waitFor(header, [HEADER, c.id], 5000)) return;
  if (mid) await backTo({ id: c.id, spot: { mid, at: 40 } }, () => false);
  else await openChat(c);
}
// The chat in the user's sight and where in it: the message at the top of the view and how far down it sat (no spot at the
// newest messages, where Teams opens a chat itself). None under Soroka's "select a chat" (pickHint).
export type LeftOff = { id: string; spot?: { mid: string; at: number } };
export const leftOff = (): Promise<LeftOff | undefined> => run(h => {
  const id = !document.documentElement.hasAttribute('data-soroka-pick') && document.querySelector(h)?.id.replace('chat-header-', '');
  if (!id) return undefined;
  const v = document.querySelector('[data-tid="message-pane-list-viewport"]');
  if (!v || v.scrollHeight - v.scrollTop - v.clientHeight < 50) return { id };
  const top = v.getBoundingClientRect().top;
  const m = [...v.querySelectorAll<HTMLElement>('[data-tid="chat-pane-message"][data-mid]')].find(e => e.getBoundingClientRect().top >= top);
  return { id, spot: m && { mid: m.dataset.mid, at: Math.round(m.getBoundingClientRect().top - top) } };
}, HEADER);
// Back there: Teams opens a chat at its newest messages and loads older ones as the view nears the top, so it goes up
// until the message is there (a few loads), then puts it where it was. stop: the user went on (a click or key of theirs),
// then theirs stays and it says false.
export async function backTo(c: LeftOff, stop: () => boolean): Promise<boolean> {
  try { await openChat({ id: c.id, title: c.id }, stop); } catch (e) { if (stop()) return false; throw e; }
  for (let i = 0; c.spot && i < 8; i++, await sleep(700)) {
    if (stop()) return false;
    const r = await run(({ mid, at, id, h }) => {
      if (document.querySelector(h)?.id !== `chat-header-${id}`) return 'away';
      const v = document.querySelector('[data-tid="message-pane-list-viewport"]');
      if (!v) return '';
      const m = v.querySelector(`[data-mid="${CSS.escape(mid)}"]`);
      if (!m) { v.scrollTop = 0; return ''; }
      v.scrollTop += m.getBoundingClientRect().top - v.getBoundingClientRect().top - at;
      return 'there';
    }, { ...c.spot, id: c.id, h: HEADER });
    if (r) return r === 'there';
  }
  return true;
}

// Own messages carry Fluent's ChatMyMessage class; consecutive messages may show the author only once.
export const lastMessages = (n: number): Promise<Message[]> => run(n => {
  let author = '';
  return [...document.querySelectorAll('[data-tid="chat-pane-message"]')].map(m => {
    author = (m.closest('[data-tid="chat-pane-item"]')?.querySelector('[data-tid="message-author-name"]') as HTMLElement | null)?.innerText.trim() || author;
    const mid = m.getAttribute('data-mid') || '';
    // the message element itself also holds reactions ("1 реакция"); content-<id> is the text alone
    // looked for inside this message: another message cannot lend it its text
    const content = ([...m.querySelectorAll('[id^="content-"]')].find(e => e.id === `content-${mid}`) ?? m) as HTMLElement;
    // "Reply with quote" draws the quoted message as a card inside the content: its author and text are not this message's
    const card = content.querySelector('[data-tid="quoted-reply-card"]') as HTMLElement | null;
    const box = (card?.closest('[data-track-module-name="messageQuotedReply"]') ?? card) as HTMLElement | null;
    const flat = (s: string) => s.replace(/\s+/g, ' ').trim();
    const quote = card && { replyTo: flat((card.querySelector('[data-tid="quoted-reply-timestamp"]')?.previousElementSibling as HTMLElement | null)?.innerText ?? ''),
      quote: flat((card.querySelector('[data-tid="quoted-reply-preview-content"]') as HTMLElement | null)?.innerText ?? '') };
    // pictures pasted in a chat: AMSImage, a blob: src (seen live 2026-11-13); emoji are pictures too and stay out
    const images = [...content.querySelectorAll('img')].filter(i => i.src && !box?.contains(i) && !/\/emoticons\//.test(i.src) && !/Emoji/i.test(i.getAttribute('itemtype') || ''))
      .map(i => i.src);
    return { id: mid, author, mine: m.className.includes('ChatMyMessage'), text: flat(box ? content.innerText.replace(box.innerText, '') : content.innerText), ...quote,
      ...(images.length ? { images } : {}) };
  }).filter(m => m.id).slice(-n);
}, n);
// The pictures as data URLs, read by the Teams page itself: its own blob: copy, else the picture it shows already, drawn
// out of it; null for one it cannot give (gone from the page, or another site's without CORS). No token leaves Teams.
export const imageData = (srcs: string[]): Promise<(string | null)[]> => run(srcs => Promise.all((srcs as string[]).map(async src => {
  try {
    const b = await (await fetch(src)).blob();
    if (!b.type.startsWith('image/') || b.size > 10_000_000) return null; // ponytail: 10 MB a picture
    return await new Promise<string>((ok, no) => { const f = new FileReader(); f.onload = () => ok(String(f.result)); f.onerror = no; f.readAsDataURL(b); });
  } catch {
    const img = [...document.querySelectorAll('img')].find(i => i.src === src && i.complete && i.naturalWidth);
    if (!img) return null;
    try {
      const c = document.createElement('canvas');
      c.width = img.naturalWidth; c.height = img.naturalHeight;
      c.getContext('2d')!.drawImage(img, 0, 0);
      return c.toDataURL('image/png');
    } catch { return null; }
  }
})), srcs);

// Up to n latest messages, newer than `since` (epoch ms) or, with afterMine, after the user's own last message:
// Teams keeps only a window of them in the page, so scroll up and collect until enough, no more, or stopped.
// veil: a text shown over the page while it reads; the veil also takes the clicks, since a click on another chat
// would mix that chat into the history.
type HistoryOptions = { since?: number; afterMine?: boolean; signal?: AbortSignal; veil?: string };
let veiling: { page: WebContents; key: string } | null = null; // the veil on screen: a call's buttons take it away (ringClick)
const VEIL = (text: string) => `body::before { content: ''; position: fixed; inset: 0; z-index: 2147483646; background: rgba(0, 0, 0, .35); cursor: progress; }
  body::after { content: ${JSON.stringify(text)}; position: fixed; left: 50%; top: 40%; transform: translateX(-50%); z-index: 2147483647; max-width: 60vw;
    padding: 12px 18px; border-radius: 8px; background: #292929; color: #fff; font: 14px "Segoe UI", system-ui, sans-serif; box-shadow: 0 4px 16px rgba(0, 0, 0, .4); }`;
export async function history(c: ChatRef, n: number, { since = 0, afterMine, signal, veil }: HistoryOptions = {}): Promise<Message[]> {
  await openChat(c);
  // the page it went on: a call may take this page to its own window meanwhile (popOutCall), the veil must leave with it
  const page = wc, veiled = veil ? await page.insertCSS(VEIL(veil)) : undefined; // a JSON string is a valid CSS string: the title cannot break out of it
  if (veiled) veiling = { page, key: veiled };
  const seen = new Map<string, Message>();
  const collect = async () => { for (const m of await lastMessages(1000)) seen.set(m.id, m); };
  const scroll = (top: boolean) => run(top => { const v = document.querySelector('[data-tid="message-pane-list-viewport"]'); if (v) v.scrollTop = top ? 0 : v.scrollHeight; }, top);
  const lastMine = () => Math.max(0, ...[...seen.values()].filter(m => m.mine).map(m => Number(m.id))); // ids are epoch ms
  const enough = () => seen.size >= n || Math.min(...[...seen.keys()].map(Number)) < since || (!!afterMine && lastMine() > 0);
  try {
    await collect();
    for (let idle = 0, rounds = 0; !enough() && idle < 3 && rounds < 60 && !signal?.aborted; rounds++) { // ponytail: ~60 screens max, enough for a working day
      const before = seen.size;
      await scroll(true);
      await sleep(1200); // older messages load lazily
      await collect();
      idle = seen.size === before ? idle + 1 : 0;
    }
    await scroll(false);
    // another chat opened meanwhile (from the keyboard, say): what was collected may belong to it
    if (!(await isOpen(c))) throw Object.assign(new Error('another chat was opened while reading'), { switched: true });
  } finally {
    if (veiled) { await page.removeInsertedCSS(veiled).catch(() => {}); if (veiling?.key === veiled) veiling = null; }
  }
  const from = Math.max(since, afterMine ? lastMine() + 1 : 0);
  return [...seen.values()].filter(m => Number(m.id) >= from).sort((a, b) => Number(a.id) - Number(b.id)).slice(-n);
}


