// Drives the Teams web page in the hidden window: DOM reads via executeJavaScript, real input via the DevTools protocol.
// Selectors use Teams' own data-tid / ids and image names, not UI texts, so any Teams language works.
import type { WebContents } from 'electron';
import { storePage, type StoreArg } from './storePage';
import { statusPage } from './statusPage';
import type { StatusCategory } from './schedule';
import { chatKey } from './channelPost';

export const TEAMS_URL = 'https://teams.cloud.microsoft/';
// preview: the last message as the chat list shows it ("Author: text" in group chats, cut by Teams); time: "16:33" today, a date before
// last*: only from Teams' local data (store.ts), not from the screen
export type Chat = { id: string; title: string; preview: string; time: string; type: string; unread: boolean; mention: boolean;
  lastId?: string; lastAt?: number; lastMine?: boolean; lastAuthor?: string; lastFrom?: string; lastKind?: string; lastText?: string }; // last*: from Teams' local data only; lastFrom: the author's id
// replyTo, quote: a quoted reply's author and text, kept out of the message's own text; quotes: its further ones, for filters.ts forAi
// images: the srcs of the message's pictures (not its emoji), for imageData
// reactions, ai (an AI wrote it: storePage.ts), from (the author's id, never given to an AI): from Teams' local data only (store.ts history); who by name ('' unknown)
export type Message = { id: string; author: string; mine: boolean; text: string; replyTo?: string; quote?: string; quotes?: { who: string; text: string }[]; images?: string[];
  reactions?: { key: string; who: string; at: number }[]; ai?: true; from?: string };
export type ChatRef = Pick<Chat, 'id' | 'title'>;

export const fail = (status: number, message: string) => Object.assign(new Error(message), { status });
export const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
// Teams may render emoji as images, so text checks compare without them.
export const plain = (t: string) => t.replace(/[\p{Extended_Pictographic}️​-‍⁠﻿]/gu, '').replace(/\s+/g, ' ').trim();
// Whether what a card shows («Name: words», with or without the name; either may end with «…», cut) is this message
export function isShown(shown: string, text: string) {
  const cut = (s: string) => s.trimEnd().endsWith('…'), of = (s: string) => { const w = s.replace(/…\s*$/, ''); return plain(w) || w.trim(); }, whole = of(text);
  return [shown, shown.replace(/^[^:\n]{1,80}: /, '')].some(s => { const seen = of(s); return seen === whole || (!!seen && cut(s) && whole.startsWith(seen)) || (!!whole && cut(text) && seen.startsWith(whole)); });
}

// Teams' own pages: the app talks to these only.
export const TEAMS_PAGE = /^https:\/\/([\w-]+\.)*(teams\.cloud\.microsoft|teams\.microsoft\.com|teams\.live\.com)\//;
// Links Teams' page may hand to Windows (session.ts): an e-mail address, and Office's own ("Open in the desktop app") as Teams
// builds them, always to a document on the web: "ms-word:ofe|or|…|cid|…|ct|…|u|https://…" or "onenote:https://…". No other
// program, no file or share (\\host), no second target: Office reads %7C as "|" and %5C as "\", so none of them either.
export const DESKTOP_LINK = /^(mailto:|(ms-(word|excel|powerpoint|visio)|onenote):(of[ev](\|(or|cid|ct)\|[^|%\\]*)*\|u\|)?https:\/\/(?![^]*%(7c|5c))[^|\\]+$)/i;
// An address from someone's message, opened by the nest: a web page in the app's window or the browser, nothing else — no
// scheme Windows hands to a program, no file, no whitespace.
export const WEB_LINK = /^https?:\/\/\S+$/i;
// A page that stopped answering (a hung renderer) fails the step instead of holding the app's queue for ever.
export const within = <T>(p: Promise<T>, ms: number, what: string) => new Promise<T>((ok, no) => {
  const timer = setTimeout(() => no(fail(504, `the Teams page did not answer in ${ms / 1000} s (${what})`)), ms);
  p.then(v => { clearTimeout(timer); ok(v); }, e => { clearTimeout(timer); no(e); });
});

// The driver's primitives (run, cdp, click, press, waitFor, exists…) are exported for the teams*.ts files only.
let wc: WebContents;
// page: another page than the main one (a ring in the call window: teamsCalls.ringClick)
export const cdp = (method: string, params: object = {}, page = wc) => within(page.debugger.sendCommand(method, params), 20_000, method);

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
// Soroka's keys still reach a hidden page. A new document starts visible: told again on its dom-ready (teamsWindow.ts).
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

// Runs fn inside the page. fn is serialized (or its text: teamsClient.ts): it must not use anything from this module and must return plain data.
// A page that never loaded anything waits for a load to run a script, for ever: the fresh page a call leaves behind (popOutCall)
// loads in its turn in the app's queue, so a task already in it would wait for itself. There it fails at once.
export const run = (fn: ((arg: any) => unknown) | string, arg: unknown = null, page = wc): Promise<any> => !page.getURL() ? Promise.reject(fail(503, 'Teams page not loaded yet'))
  : within(page.executeJavaScript(`(${fn})(${JSON.stringify(arg)})`, true), 30_000, 'a script');
// The page Teams' local data is read in when it is not the main one: the call window's during a call (calls.ts), while the
// chats page waits unloaded; null: the main page. A page gone counts as none.
let dataWc: WebContents | null = null;
export const readDataIn = (page: WebContents | null) => { dataWc = page; };
export const dataPage = (): WebContents | null => (dataWc && !dataWc.isDestroyed() ? dataWc : null);
// Teams' own local data, read in its page without touching the view (storePage.ts; store.ts uses it)
export const storeRun = (arg: StoreArg): Promise<any> => {
  const page = dataPage();
  return page ? within(page.executeJavaScript(`(${storePage})(${JSON.stringify(arg)})`, true), 30_000, 'a script') : run(storePage, arg);
};

export async function waitFor(fn: (arg: any) => unknown, arg: unknown = null, timeout = 15_000) {
  for (const end = Date.now() + timeout; ; await sleep(250)) {
    if (await run(fn, arg).catch(() => false)) return true; // fails while the page navigates
    if (Date.now() > end) return false;
  }
}
export const exists = (sel: string, timeout?: number) => waitFor(s => !!document.querySelector(s), sel, timeout);
// Teams' left rail is there on every view (Chat, Activity, Teams), unlike the chat list; the loading screen keeps the focus till
// it begins to fade (aria-hidden), and in a hidden window the fade takes 3 s (2026-12-29); no click stops at it (teamsUi.ts).
export const ready = (timeout = 0) => waitFor(() => {
  const screen = document.getElementById('loading-screen');
  return !!document.querySelector('[data-tid="app-bar-wrapper"]') && (!screen?.getClientRects().length || screen.getAttribute('aria-hidden') === 'true');
}, null, timeout);
// Teams' own app ids on the rail: Activity and Chat
const ACTIVITY = '[data-tid="14d6962d-6eeb-4f48-8890-de55454bb136"]', CHAT_APP = '[data-tid="86fcd49b-61a2-4701-b771-54728cd291fb"]';
// The page elements the app's features stand on, looked up without a click: after a Teams update a missing one means
// that feature has stopped working. null: cannot tell from the current view (no chat open, or Activity shown).
export const selfCheck = (): Promise<Record<string, boolean | null>> => run(() => {
  const has = (s: string) => !!document.querySelector(s);
  // a tree with chats: the Teams app's channels are a tree too, and the list fills a moment after the load (2026-12-16: "list
  // MISSING" at start). No chats there after Soroka pressed Chat (showChats: listLost): MISSING, a renamed item type
  const listShown = has('[role="treeitem"][data-item-type="chat"]'), pane = document.querySelector('[data-tid="message-pane-list-viewport"]') as HTMLElement | null;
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
    chips: chatOpen && has('[id^="chat-header-"]') ? has('[data-tb-chips]') : null, // Soroka's buttons above the box (teamsUi.watchUi)
    menu: has('[data-tid="more-options-header"]'),
    bar: has('[data-tb-group]'), // Soroka's ▤ ⚙ in Teams' header (teamsUi.watchUi)
  };
}).then((r: Record<string, boolean | null>) => (r.list === null && listLost ? { ...r, list: false } : r));

// Back to the chat list from Activity or Teams (the user's, or the app's own visit to Activity). The list is a tree with chats:
// the Teams app's channels are a tree too, and it stayed there (2026-12-16)
const CHAT_ITEM = '[role="treeitem"][data-item-type="chat"]';
let listLost = false; // Chat pressed and no chats came (selfCheck)
export async function showChats(stop?: () => boolean) {
  if (await exists(CHAT_ITEM, 0)) { listLost = false; return; }
  await click(CHAT_APP, 0, stop);
  listLost = !(await exists(CHAT_ITEM, 10_000));
  if (listLost) throw fail(502, 'the chat list did not open');
}

// Soroka's own presses on their way: Electron reports each once to the page's 'before-mouse-event' like the user's (its keys it
// does not), before the command returns (seen 2026-12-01). Counted, not timed: a user's click meanwhile is one press more.
let ownPresses = 0;
export const ownPress = () => ownPresses > 0 && (ownPresses--, true);
export let ownPressAt = 0; // Soroka's last press, for the log of who changed the chat in sight (pageLoad.ts connect)
// Soroka's last chat or post opened by Teams' own command (openAt, openPost): no press, but the view in sight changed all the same
export let ownNavAt = 0;
// Real mouse click in the middle of the index-th match (negative index counts from the end). stop: the user went on meanwhile,
// asked right before the press: a page just back from the page file answers in seconds, and the user's own click comes first.
// scroll false: pressed where it is — a message's hover bar goes once the message moves from under the mouse
// A button of Teams' left rail with the rail folded (Ctrl+\: 0 px wide, its buttons unseen) is pressed by its own click, which it
// takes all the same: the mouse missed Chat there, and the chats did not come back after a call (2026-12-28).
export async function click(sel: string, index = 0, stop?: () => boolean, page = wc, scroll = true) {
  const at = await run(({ sel, index, scroll }) => {
    const e = [...document.querySelectorAll(sel)].at(index);
    if (!e) return null;
    if (scroll) e.scrollIntoView({ block: 'center' });
    const r = e.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, folded: e.closest('[data-tid="app-layout-area--nav"]')?.getBoundingClientRect().width === 0 };
  }, { sel, index, scroll }, page);
  if (!at) throw fail(404, `not found: ${sel}`);
  if (at.folded) {
    if (stop?.()) throw fail(409, 'the user went on');
    ownPressAt = Date.now();
    return void await run(({ sel, index }) => { ([...document.querySelectorAll(sel)].at(index) as HTMLElement | undefined)?.click(); }, { sel, index }, page);
  }
  for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) {
    const press = type === 'mousePressed';
    if (press) {
      if (stop?.()) throw fail(409, 'the user went on');
      await run(() => { (globalThis as any).__tbOwnPress = Date.now(); }, null, page); // the page's header listener lets it by (teamsUi watchUi)
      ownPresses++; ownPressAt = Date.now();
    }
    try { await cdp('Input.dispatchMouseEvent', { type, x: at.x, y: at.y, button: 'left', clickCount: 1 }, page); }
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
export async function press(name: string, modifiers = 0, page = wc) {
  const { text, ...key } = KEYS[name];
  const typed = modifiers & CTRL ? undefined : text;
  await cdp('Input.dispatchKeyEvent', { type: typed ? 'keyDown' : 'rawKeyDown', modifiers, ...key, text: typed }, page);
  await cdp('Input.dispatchKeyEvent', { type: 'keyUp', modifiers, ...key }, page);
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
// Once a page, by the page: another listener on its debugger (a call windows experiment's, gone since) made a count of them skip this one, and
// every binding went unheard (2026-12-08: the header's buttons, the chats and calls watchers).
const bindings = new Map<string, (payload: string) => void>();
const heard = new WeakSet<WebContents>();
export async function bind(name: string, fn: (payload: string) => void) {
  const page = wc;
  if (!heard.has(page) && heard.add(page))
    page.debugger.on('message', (_e, method, params) => {
      if (method !== 'Runtime.bindingCalled' || !TEAMS_PAGE.test(page.getURL())) return;
      try { bindings.get(params.name)?.(String(params.payload)); } catch { /* a malformed call: nothing to do */ }
    });
  bindings.set(name, fn);
  await cdp('Runtime.addBinding', { name });
}
const BINDING = 'tbChatsChanged', SHOWN = 'tbChatShown';
// told of each chat (or Teams' settings) that comes into sight, for the log after a load (pageLoad.ts connect)
let shownHook: ((what: string) => void) | null = null;
export const onChatShown = (fn: typeof shownHook) => { shownHook = fn; };
// The channel open in the page, told as it changes: its id ("19:…@thread.tacv2"), '?' for a channel's header in sight but no
// id found, '' for none. The id is a prop of the header's title in React's tree, as Teams' code has it (2026-12-24; the
// channels list's selected item, asked before, never had it). The log says whether it is found (noteChannel).
const CHANNEL = 'tbChannelShown';
const CHANNEL_SEL = '[data-tid="channelTitle-text"]';
export let channelInSight = '';
let channelHook: ((id: string) => void) | null = null;
export const onChannelShown = (fn: typeof channelHook) => { channelHook = fn; };
export async function watchChats(onChange: () => void) {
  channelInSight = ''; // a page loaded anew tells of a channel only when one is open
  await bind(BINDING, () => onChange());
  await bind(CHANNEL, id => { channelInSight = id; channelHook?.(id); });
  // another chat in sight: where the user is gets read again (leftOff), for a call to go back to (leftBefore). Teams'
  // settings in sight instead: no chat to go back to, Teams' own way back stands (2026-12-15: a test call, started from the
  // settings, went back to the chat before them)
  await bind(SHOWN, what => { shownHook?.(what); if (what !== 'settings') void leftOff().catch(() => {}); else if (!kept) lastLeft = undefined; });
  await run(([name, shown, h, settings, chanName, chanTitle]) => {
    const w = window as any;
    w.__tbWatch?.disconnect();
    const unread = () => [...document.querySelectorAll('[role="treeitem"][data-item-type="chat"]')]
      .filter(e => (e.getAttribute('aria-labelledby') || '').includes('chat_list_unread_text'))
      .map(e => `${e.getAttribute('data-fui-tree-item-value')} ${e.querySelector('[id^="message-preview-chat-list-item_"]')?.textContent}`).join('\n');
    // up from the title to the root, then down its current tree: an element keeps the fiber it was made with, whose props may
    // be the channel before; the nearest channel above the title counts
    const openChannel = () => {
      const e = document.querySelector(chanTitle) as any, key = e && Object.keys(e).find(k => k.startsWith('__reactFiber$')), up: any[] = [];
      for (let f = key && e[key]; f; f = f.return) up.push(f);
      let id = e ? '?' : '';
      for (let at = up.pop()?.stateNode?.current; at;) {
        const own = String(at.memoizedProps?.channelId ?? ''), next = up.pop();
        if (/^19:.+@thread\.(tacv2|skype)$/.test(own)) id = own;
        for (at = next && at.child; at && at !== next && at !== next.alternate;) at = at.sibling;
      }
      return id;
    };
    let last = unread(), chat = '', channel = '', timer = 0;
    w.__tbWatch = new MutationObserver(() => { // Teams changes the page constantly: compare at most twice a second
      if (timer) return;
      timer = window.setTimeout(() => {
        timer = 0;
        const now = unread(); if (now !== last) { last = now; w[name]?.(''); }
        const c = document.querySelector(h)?.id ?? ''; if (c && c !== chat) { chat = c; w[shown]?.(c.replace('chat-header-', '')); }
        else if (!c && chat && document.querySelector(settings)) { chat = ''; w[shown]?.('settings'); }
        const ch = openChannel(); if (ch !== channel) { channel = ch; w[chanName]?.(ch); }
      }, 500);
    });
    w.__tbWatch.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['aria-labelledby'] });
  }, [BINDING, SHOWN, HEADER, SETTINGS, CHANNEL, CHANNEL_SEL]);
}

// Teams' own parts, never the inside of a message: a card or formatted text in a message might carry an id or a data-tid
// that looks like one of them (not seen; nothing known keeps a message's markup from bringing one).
export const MSG = '[data-tid="chat-pane-message"]';
export const OUT = `:not(${MSG} *)`;
export const BOX = `[id^="new-message-"]${OUT}`;

// Teams' own toasts in this page, of any kind, reported once each: logged, and a channel's brings Soroka's card (watcher fromTeamsToast).
// Each sits in a notification-wrapper; its content's data-testid is the kind (normal-notification for a message,
// calling-notification, meeting-notification, calling-notification-compact-layout). title: the content's first text line.
// lines: its text lines outside its buttons (the first is the title), 4 at most. id: Teams' own, from its title's element id
// (cn-normal-notification-toast-title-<id>): a chat's id, or a channel's {"channelId","replyChainId"} as JSON; '' for none
export type TeamsToast = { kind: string; title: string; outline: string; lines: string[]; id: string };
export const TOAST_ID = 'cn-normal-notification-toast-title-';
const TOASTS = 'tbToasts';
export async function watchToasts(onToast: (toast: TeamsToast) => void) {
  await bind(TOASTS, payload => {
    const x = JSON.parse(payload);
    onToast({ kind: String(x.kind ?? ''), title: String(x.title ?? ''), outline: String(x.outline ?? ''), lines: Array.isArray(x.lines) ? x.lines.map(String) : [],
      id: String(x.id ?? '') });
  });
  await run(([name, sel, idPrefix]) => {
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
        // a line per block: a post's @mention or bold word is a text node of its own, not a line (review of Q12: its pieces
        // were taken for the channel and the author)
        const parts: string[] = [];
        const walk = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
        const blockOf = (n: Node) => { let el = n.parentElement; while (el && el !== content && getComputedStyle(el).display.startsWith('inline')) el = el.parentElement; return el; };
        let block: Element | null | undefined;
        for (let n = walk.nextNode(); n; n = walk.nextNode()) {
          if (n.parentElement?.closest('button') || !n.textContent!.trim()) continue;
          const b = blockOf(n);
          if (b === block) { parts[parts.length - 1] += n.textContent; continue; }
          if (parts.length === 4) break;
          block = b; parts.push(n.textContent!);
        }
        const lines = parts.map(l => l.replace(/\s+/g, ' ').trim().slice(0, 300));
        w[name]?.(JSON.stringify({ kind: content.getAttribute('data-testid') || '', title: (lines[0] ?? '').slice(0, 80), lines,
          outline: [...e.querySelectorAll('[data-testid]')].map(x => x.getAttribute('data-testid')).join(' ').slice(0, 300),
          id: (e.querySelector(`[id^="${idPrefix}"]`)?.id ?? '').slice(idPrefix.length) }));
      }
    };
    w.__tbToasts = new MutationObserver(() => { if (!timer) timer = window.setTimeout(look, 500); });
    w.__tbToasts.observe(document.body, { subtree: true, childList: true });
    look();
  }, [TOASTS, `[data-testid="notification-wrapper"]${OUT}`, TOAST_ID]);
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
  }, [SIGNIN, `${MSG}, [data-tid="channel-pane-message"], [data-tid="channel-replies-pane-message"]`]); // a card in a post may have such a button too
}

// Chromium's "memory is short" pass and a full garbage collection: the page drops what it can rebuild.
export const trimMemory = () => cdp('Memory.simulatePressureNotification', { level: 'critical' }).then(() => cdp('HeapProfiler.collectGarbage'));

// The chat a Claude session names by its title or a part of it, in chats newest first (store.readChats): one titled exactly
// so (the newest of those), else the only one whose title has it; several: 409 with the 5 newest, never one picked. By its key
// (the hand-off gives it) always that chat. one: to write into — of several with this very title none is picked either.
export function findChat(part: string, chats: Chat[], one = false) {
  const byKey = chats.find(c => chatKey(c.id) === part), same = chats.filter(c => c.title === part);
  if (byKey) return byKey;
  if (one && same.length > 1) throw fail(409, `${same.length} chats are titled so: ask the user which one, then give its key instead of the title: ${same.slice(0, 5).map(c => `${chatKey(c.id)} (last message ${c.time})`).join(' | ')}`);
  if (same[0]) return same[0];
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
// A status until a time, through Teams' own Duration panel (statusPage.ts): Teams' server ends it, Soroka never resets it.
// The menus close with Escape, only while one is still open, in the page they were opened in: a call may take the main page
// meanwhile (calls.ts popOutCall). The keyboard then goes back where it was (Teams leaves it on the avatar).
const STATUS_AT: Record<StatusCategory, number> = { DoNotDisturb: 2, BeRightBack: 3, Away: 4, Offline: 5 }; // in Teams' list of statuses
const STATUS_UI = '[data-tid="me-control-menu-dialog"],[data-tid="me-control-set-availability"],[data-tid="me-control-set-presence-status-popover"]';
export async function setStatusUntil(status: StatusCategory, end: Date): Promise<void> {
  const page = wc;
  await run(() => document.activeElement?.setAttribute('data-tb-focus', ''), null, page).catch(() => {});
  try {
    const r = await run(statusPage, { index: STATUS_AT[status], endMs: end.getTime() }, page);
    if (r === 'unconfirmed') throw fail(504, 'Teams kept its status panel open after Done');
    if (typeof r === 'object') throw Object.assign(fail(502, `${r.missing} not found in Teams`), { step: r.missing });
  } finally {
    for (let i = 0; i < 4 && await run(sel => !!document.querySelector(sel), STATUS_UI, page).catch(() => false); i++) await press('Escape', 0, page).catch(() => {});
    await run(() => {
      const e = document.querySelector<HTMLElement>('[data-tb-focus]');
      e?.removeAttribute('data-tb-focus');
      if (e?.isConnected && e !== document.body) e.focus();
    }, null, page).catch(() => {});
  }
}
// The input Teams' idle tracker counts (it listens on window for scroll, wheel, touch, mouse and key events, trusted or
// not; seen 2026-12-03): an old-style wheel event, which nothing else in the page acts on.
export const nudgePresence = async (): Promise<void> => { await run(() => { dispatchEvent(new Event('DOMMouseScroll')); }); };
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
// title: who did what, in Teams' words; where: the channel or chat; thread: its id, from Teams' local data only.
// post: in a channel, the post the item is on (its thread), from Teams' local data only; read: read already, on any device, from there too
export type Activity = { id: string; kind: string; title: string; text: string; where: string; thread?: string; post?: string; read?: boolean };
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
// The view in sight with no chat open, before Soroka's work in a chat replaces it (teamsWindow.ts inChat): a channel or Activity,
// and the way back there — its app's button on the rail, the Teams app keeping its channel open. ponytail: the Teams app's
// button by Teams' own app id, not seen live (2026-12-16); a miss is logged ("restore view").
const TEAMS_APP = '[data-tid="2a84919f-59d8-4441-a975-2a8c2643b741"]';
export async function viewBack() {
  const app = channelInSight ? TEAMS_APP : await exists('[data-tid="activity-feed-list-item"]', 0) ? ACTIVITY : '';
  return app ? () => click(app) : undefined;
}
const HEADER = `[id^="chat-header-"]${OUT}`;
// Teams' settings page: its list of sections, or the devices section a test call goes back to
export const SETTINGS = '[data-tid="settings-list"], [data-tid="AudioSettings"]';
export const currentChatId = (page?: WebContents): Promise<string | undefined> => run(h => document.querySelector(h)?.id.replace('chat-header-', ''), HEADER, page); // page: a chat's own window (callWindow.ts)
// What is typed in a chat's own window, as its editor has it (HTML): Teams keeps it in the page's memory alone, and a load loses it;
// the main window's it saves (tried 2026-12-29). back: put in, unless something is typed there already
export const typedIn = (page: WebContents, back = ''): Promise<string> => run(([box, back]) => {
  const ed = (document.querySelector(box) as any)?.ckeditorInstance;
  if (back && ed && !ed.getData()) ed.setData(back);
  return ed?.getData() ?? '';
}, [BOX, back], page);
const header = ([h, id]: string[]) => [...document.querySelectorAll(h)].some(e => e.id === `chat-header-${id}`);
export const isOpen = (c: ChatRef): Promise<boolean> => run(header, [HEADER, c.id]);
// The chat Teams is still on: in sight with its messages drawn, and its view, its header (Teams adds its tabs late) and the
// messages' height unchanged for `still` ms, from `from` on at the earliest; undefined if none by `timeout`. Teams goes on
// for ~1 s after opening a chat (recorded 2026-12-18: its scroll, its tabs), and opens its own last one once after a load.
export async function settledChat(still: number, timeout: number, from = 0): Promise<string | undefined> {
  let last = '', since = Date.now();
  for (const end = Date.now() + timeout; Date.now() < end; await sleep(150)) {
    const now: string = await run(([h]) => {
      const head = document.querySelector(h) as HTMLElement | null, v = document.querySelector('[data-tid="message-pane-list-viewport"]');
      return head && v && document.querySelector('[id^="message-body-"]')
        ? `${head.id.replace('chat-header-', '')}|${Math.round(v.scrollTop)}|${v.scrollHeight}|${head.innerText.length}` : '';
    }, [HEADER]).catch(() => '');
    if (now !== last) { last = now; since = Date.now(); }
    else if (now && Date.now() - since >= still && Date.now() >= from) return now.split('|')[0];
  }
  return undefined;
}
// The chat Soroka last opened, and who brought a chat into sight, for the log after a load (pageLoad.ts connect): Soroka only
// for the one it opened (2026-12-18: by the time alone, Teams' own last chat was put down as Soroka's)
// A click of the user's since then: the chat is theirs, though Soroka had opened it before (2026-12-31)
let ownChat = '', ownChatAt = 0;
export const shownBy = (id: string, touchedAt: number, now = Date.now()) => (id && id === ownChat && touchedAt <= ownChatAt ? 'Soroka' : now - touchedAt < 3000 ? 'the user' : 'Teams itself');
export async function openChat<T extends ChatRef>(c: T, stop?: () => boolean) {
  ownChat = c.id; ownChatAt = Date.now();
  if (await isOpen(c)) return c;
  await showChats(stop);
  // right after load the list still shifts and a click can miss, so retry
  for (let attempt = 1; ; attempt++) {
    await click(`[role="treeitem"][data-fui-tree-item-value$="|${c.id}"]`, 0, stop);
    if (await waitFor(header, [HEADER, c.id], 5000)) break;
    if (attempt === 3) throw fail(502, 'the chat did not open'); // no name: it goes to the log
  }
  await exists('[id^="message-body-"]');
  return c;
}
// Teams' own commands (entityCommanding), reached through its React context; false: no such one (ponytail: an inner API of Teams).
// The last argument is the command as Teams' own callers give it, without which they do nothing. 'flush': in this window; 'new', as Teams'
// notifications have it, is a window of its own once calls have one (callMode.ts; 2026-12-29: three of them at each start)
type Commanded = (ec: any, arg: any, entityCommand: object) => unknown;
const commanding = (fn: Commanded, { arg, stateTransition }: { arg: unknown; stateTransition: string }) => {
  const el = document.querySelector('[data-tid="app-bar-wrapper"]') as any, key = el && Object.keys(el).find(k => k.startsWith('__reactFiber$'));
  let ec: any;
  for (let f = key ? el[key] : null; f && !ec; f = f.return) ec = f.memoizedProps?.value?.entityCommanding;
  void Promise.resolve(fn(ec, arg, { stateTransition, visibilityState: 'show', correlation: { id: crypto.randomUUID(), source: 'NotificationsActivation', startTimestamp: Date.now() } })).catch(() => {});
  return true;
};
const command = (fn: Commanded, arg: unknown, stateTransition: 'flush' | 'new' = 'flush'): Promise<boolean> => run(`arg => (${commanding})(${fn}, arg)`, { arg, stateTransition }).catch(() => false);
// A chat opened the way Teams' own notifications open it: its chatById, at a message when given (Teams scrolls there), any
// chat, not only the drawn ones; without the command the list is clicked and the view scrolled to the message (backTo), as before.
// Right after a load Teams may let the command pass (2026-12-18, recorded: the chat came by the list's click 6.7 s on, past the
// quick view's 8 s): given again each 1.5 s, 3 times, before the list.
const chatById = (id: string, stateTransition: 'flush' | 'new', mid?: string) =>
  command((ec, { id, mid }, entityCommand) => ec.chat.chatById(id, { entityCommand, ...(mid ? { entityOptions: { messageId: mid } } : {}) }), { id, mid }, stateTransition);
export const openApart = (id: string) => chatById(id, 'new'); // in a window of its own (callWindow.ts chatsAgain)
export async function openAt(c: ChatRef, mid?: string) {
  ownChat = c.id; ownChatAt = Date.now();
  for (let i = 0; i < 3; i++) {
    if (!(await chatById(c.id, 'flush', mid))) break;
    ownNavAt = Date.now();
    if (await waitFor(header, [HEADER, c.id], 1500)) return;
  }
  if (mid) await backTo({ id: c.id, spot: { mid, at: 40 } }, () => false);
  else await openChat(c);
}
// A channel post's thread, opened as Teams' own search and notifications open one (entityCommanding.channel.channelMessagesById
// with the post as replyChainId, Teams' code 2026-12-15): the channel, the post's replies in their own view.
export const openPost = (conv: string, mid: string) => (ownNavAt = Date.now(), command((ec, { conv, mid }, entityCommand) => ec.channel.channelMessagesById(conv, { replyChainId: mid, entityCommand }), { conv, mid }));
// A new chat, a new meeting's form, the calendar (whichever of its two the user has): by Teams' own links, with no load (tried 2026-12-29)
export type Place = 'chat' | 'meeting' | 'calendar';
export const openPlace = (place: Place) => (ownNavAt = Date.now(), command((ec, place, entityCommand) => (place === 'calendar' ? ec.calendar.openCalendarSurface(crypto.randomUUID(), entityCommand)
  : ec.deepLink.executeDeepLinkFromUrl(`https://teams.microsoft.com/l/${place === 'chat' ? 'chat/0/0?users=' : 'meeting/new'}`, undefined, entityCommand)), place));
// A meeting by its link's path: Teams asks for a window with its join screen in ~1 s, its page and the open chat as they were (tried
// 2026-12-31 with /l/meetup-join/… and /meet/…)
export const openMeeting = (path: string) => command((ec, path, entityCommand) => ec.deepLink.executeDeepLinkFromUrl(`https://teams.microsoft.com${path}`, undefined, entityCommand), path);
// The chat in the user's sight and where in it: the message at the top of the view and how far down it sat (no spot at the
// newest messages, where Teams opens a chat itself). None under Soroka's "select a chat" (teamsUi.pickHint).
export type LeftOff = { id: string; spot?: { mid: string; at: number } };
// The last one found stands in for a while (leftBefore): a call takes the page to its stage before the call window asks.
// Under the cover there is none to stand in; while Soroka works in a chat of its own (keepLeft: teamsWindow.ts inChat) the user's
// stays, however long the work takes.
let lastLeft: { left: LeftOff; at: number } | undefined, kept = 0;
export const leftBefore = (now: number) => (lastLeft && (kept || now - lastLeft.at < 120_000) ? lastLeft.left : undefined);
export async function keepLeft<T>(fn: () => Promise<T>): Promise<T> {
  kept++;
  try { return await fn(); } finally { kept--; }
}
// 'covered' is said in so many words: a page's undefined may come back as null
export const leftOff = (): Promise<LeftOff | undefined> => run(h => {
  if (document.documentElement.hasAttribute('data-soroka-pick')) return 'covered';
  const id = document.querySelector(h)?.id.replace('chat-header-', '');
  if (!id) return undefined;
  const v = document.querySelector('[data-tid="message-pane-list-viewport"]');
  if (!v || v.scrollHeight - v.scrollTop - v.clientHeight < 50) return { id };
  const top = v.getBoundingClientRect().top;
  const m = [...v.querySelectorAll<HTMLElement>('[data-tid="chat-pane-message"][data-mid]')].find(e => e.getBoundingClientRect().top >= top);
  return { id, spot: m && { mid: m.dataset.mid, at: Math.round(m.getBoundingClientRect().top - top) } };
}, HEADER).then((l: LeftOff | 'covered' | null | undefined) => {
  if (l === 'covered') { if (!kept) lastLeft = undefined; return undefined; }
  if (l && !kept) lastLeft = { left: l, at: Date.now() };
  return l ?? undefined;
});
// Back there: Teams opens a chat at its newest messages and loads older ones as the view nears the top, so it goes up
// until the message is there (a few loads), then puts it where it was. stop: the user went on (a click or key of theirs),
// then theirs stays and it says false. Put there, Teams may still move it (2026-12-18, recorded: pictures below loaded after
// the move, the user's top message went under the edge), so it is looked at again 0.3 s on, until it holds; moved: how far each
// such later move was put back, for the log.
export async function backTo(c: LeftOff, stop: () => boolean, moved?: (px: number) => void): Promise<boolean> {
  try { await openChat({ id: c.id, title: c.id }, stop); } catch (e) { if (stop()) return false; throw e; }
  for (let i = 0, put = false; c.spot && i < 8; i++) {
    if (stop()) return false;
    const r = await run(({ mid, at, id, h }) => {
      if (document.querySelector(h)?.id !== `chat-header-${id}`) return 'away';
      const v = document.querySelector('[data-tid="message-pane-list-viewport"]');
      if (!v) return '';
      const m = v.querySelector(`[data-mid="${CSS.escape(mid)}"]`);
      if (!m) { v.scrollTop = 0; return ''; }
      const off = Math.round(m.getBoundingClientRect().top - v.getBoundingClientRect().top - at);
      v.scrollTop += off;
      return off;
    }, { ...c.spot, id: c.id, h: HEADER });
    if (r === 'away') return false;
    if (typeof r === 'number') {
      if (put && Math.abs(r) <= 4) return true;
      if (put) moved?.(r);
      put = true;
    }
    await sleep(put ? 300 : 700);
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
    // "Reply with quote" draws each quoted message as a card inside the content: their authors and texts are not this message's
    const cards = [...content.querySelectorAll<HTMLElement>('[data-tid="quoted-reply-card"]')];
    const boxes = cards.map(card => card.closest<HTMLElement>('[data-track-module-name="messageQuotedReply"]') ?? card);
    const flat = (s: string) => s.replace(/\s+/g, ' ').trim();
    const quoted = cards.map(card => ({ who: flat((card.querySelector('[data-tid="quoted-reply-timestamp"]')?.previousElementSibling as HTMLElement | null)?.innerText ?? ''),
      text: flat((card.querySelector('[data-tid="quoted-reply-preview-content"]') as HTMLElement | null)?.innerText ?? '') }));
    const quote = quoted.length ? { replyTo: quoted[0]!.who, quote: quoted[0]!.text, ...(quoted.length > 1 ? { quotes: quoted.slice(1) } : {}) } : {};
    // pictures pasted in a chat: AMSImage, a blob: src (seen live 2026-11-13); emoji are pictures too and stay out
    const images = [...content.querySelectorAll('img')].filter(i => i.src && !boxes.some(b => b.contains(i)) && !/\/emoticons\//.test(i.src) && !/Emoji/i.test(i.getAttribute('itemtype') || ''))
      .map(i => i.src);
    return { id: mid, author, mine: m.className.includes('ChatMyMessage'), text: flat(boxes.reduce((s, b) => s.replace(b.innerText, () => ''), content.innerText)), ...quote,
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

// Pictures by their address in Teams' local data (asm.skype.com: 401 for the page without Teams' token, seen 2026-12-13) as
// the page shows them: the on-screen copy of the same object (its blob:, the object in data-orig-src); one not on screen
// keeps its address. onScreen runs in the page (screenSrcs), exported bare for its test.
export const onScreen = (srcs: string[]) => {
  const object = (s: string | null) => /\/objects\/([^/]+)\/views\//.exec(s ?? '')?.[1];
  const shown = [...document.querySelectorAll('img')].filter(i => i.src.startsWith('blob:') && object(i.getAttribute('data-orig-src')));
  return srcs.map(s => shown.find(i => object(i.getAttribute('data-orig-src')) === object(s))?.src ?? s);
};
export const screenSrcs = (srcs: string[]): Promise<string[]> => run(onScreen, srcs);
// A channel post's pictures as data (agentuse): through their on-screen copies. One of Teams' not on screen (a reply behind
// «N replies») is looked for in the post's thread: opened (open: null when there is none to open), up to 5 s for it, read
// while the thread is open (its blob: copies may go with the view), then closed. Another site's picture is fetched as it is.
export async function postPictures(srcs: string[], open: () => Promise<(() => Promise<void>) | null>,
  { screen = screenSrcs, data = imageData, wait = (ms: number) => new Promise(r => setTimeout(r, ms)) } = {}) {
  let shown = await screen(srcs);
  const missing = () => shown.some((s, i) => s === srcs[i] && /\/objects\/[^/]+\/views\//.test(s));
  if (!missing()) return data(shown);
  const close = await open();
  if (!close) return data(shown);
  try {
    for (let i = 0; i < 10 && missing(); i++) { await wait(500); shown = await screen(srcs); }
    return await data(shown);
  } finally { await close(); }
}

// Up to n latest messages, newer than `since` (epoch ms) or, with afterMine, after the user's own last message:
// Teams keeps only a window of them in the page, so scroll up and collect until enough, no more, or stopped.
// veil: a text shown over the page while it reads; the veil also takes the clicks, since a click on another chat
// would mix that chat into the history.
type HistoryOptions = { since?: number; afterMine?: boolean; signal?: AbortSignal; veil?: string };
let veiling: { page: WebContents; key: string } | null = null; // the veil on screen: a call's buttons take it away (teamsCalls.ringClick, through dropVeil)
export async function dropVeil() { if (veiling) { await veiling.page.removeInsertedCSS(veiling.key).catch(() => {}); veiling = null; } }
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


