// Soroka's own look inside Teams' page: its buttons over the compose box and in Teams' header, the guide's bubbles, the "nothing open" cover.
import { run, bind, BOX } from './teams';
import type { NetView } from './shared/windows';

// ---------- Soroka's own buttons in the Teams page ----------
// Above the compose box of an open chat: "Suggest a reply", "Improve my text", "Chat summary" — a click runs the same as the
// hotkey, nothing is sent. Teams re-renders its page at will: an observer puts the row back, always one.
// The row goes in Teams' compose footer, right before the card that holds the box (seen live 2026-11-23: the footer's
// children are a gutter for "typing…", the box's card, a 16 px line under it). A chat, not a channel: its header
// [id^="chat-header-"] is there. The colours are Teams' own Fluent tokens, so they follow Teams' theme, not Windows'.
// And one title bar: Teams' own header ([data-tid="title-bar"], 48 px, seen live 2026-11-23: a flex row; "···" and the avatar
// in its titlebar-end-slot) moves the window, Soroka's ▤ and ⚙ stand before its "···", Soroka's icon at its left end,
// and Windows' — ☐ ✕ are drawn over its right end (a padding keeps Teams' own buttons clear of them).
// closeSettings: a press in the header but on ⚙ while the settings are open (they sit under the header, src/panel.ts)
export type UiAct = 'suggest' | 'improve' | 'summary' | 'drafts' | 'mail' | 'settings' | 'closeSettings' | 'call';
const UI_ACTS: string[] = ['suggest', 'improve', 'summary', 'drafts', 'mail', 'settings', 'closeSettings', 'call'] satisfies UiAct[];
// labels: "✨ Suggest reply" — the first word is the icon; ai: the AI ones are shown; running: a spinner, clicks wait
export type Chips = { suggest: string; improve: string; summary: string; tips: Record<'suggest' | 'improve' | 'summary', string>; empty: string; ai: boolean; running: UiAct[] };
// badge: the mark on ▤ (src/badge.ts); mail: ✉'s unread letters, its list open (src/notices.ts), null with no mail connected; busy: what Soroka does now (a spinner, the text in ▤'s tooltip); panel, settings: open;
// controls: the width Windows' buttons take over the window's right end, window: the window's width, in px
// call: a call going on in its own window, the user's join (its pill ticks from it), its words and tip; null: none
export type BarUi = { badge: { red: number; dot: boolean }; mail: { unread: number; open: boolean } | null; busy: string; net: NetView; panel: boolean; settings: boolean; controls: number; window: number; zoom: number; tips: { drafts: string; mail: string; settings: string };
  call: { since: number; label: string; tip: string; share?: 'on' | 'paused' } | null }; // share: the user shares a screen, a red pill
// post: the label and tip of «↗ Агент» under a channel's recent posts; null (AI off, no agent): none
export type PageUi = { chips: Chips; bar: BarUi; post: { label: string; tip: string } | null };
// A channel post handed to the agent from its «↗ Агент»: the channel, the post's id, the replies Teams counts under it (0: all
// shown). Any script of the page can call the binding: only these exact shapes go on.
export type PostRef = { conv: string; mid: string; total: number };
export function postRef(payload: string): PostRef | null {
  try {
    const x = JSON.parse(payload);
    return typeof x?.conv === 'string' && /^19:[\w.-]{1,200}@thread\.(tacv2|skype)$/.test(x.conv) && typeof x.mid === 'string' && /^\d{1,20}$/.test(x.mid)
      && Number.isInteger(x.total) && x.total >= 0 && x.total <= 10_000 ? { conv: x.conv, mid: x.mid, total: x.total } : null;
  } catch { return null; }
}
// Teams' header as found: its height and colours (#rrggbb) for the window's caption buttons
export type Bar = { height: number; bg: string; fg: string };
// A user style sheet (insertCSS) loses to Teams' own rules unless !important: every rule here is. Its colours do not turn
// a button's native look off as an author's would (seen live): appearance: none does.
export const UI_CSS = `
/* Teams' own toasts in its page (messages, mentions, calls, meetings) stay out of sight: Soroka's cards stand for them, with
   the Windows sound (toast.ts ding); Teams' came first, then Soroka's (2026-12-08). Still read (teams.ts watchToasts,
   teamsCalls.ts watchRings) and shown for the moment Soroka presses a call's button in one (ringClick). Transparent and
   out of the mouse's way too. Its backplate as well: around the toast, it draws a call's caller photo as its background
   (Teams' notifications-app: backgroundImage mainImageSrc), which stood over Soroka's card (2026-12-10, seen 2026-12-11) */
html:not([data-tb-press]) [data-testid="notification-wrapper"], html:not([data-tb-press]) [data-testid="notification-wrapper-backplate"] { visibility: hidden !important; opacity: 0 !important; pointer-events: none !important; }
[data-tb-chips] { display: flex !important; align-items: center !important; gap: 6px !important; padding: 0 0 6px 2px !important; }
[data-tb-chips] > img { width: 16px !important; height: 16px !important; margin-right: 2px !important; }
/* Teams moves its "typing…" holder 26 px down out of its gutter, onto the box's top edge; over the row, it took the
   chips' clicks (seen live 2026-12-07): it is still drawn, the clicks go through to the chips */
[data-tid="chat-pane-gutter-box"]:has(+ [data-tb-chips]) > :first-child,
[data-tid="chat-pane-gutter-box"]:has(+ [data-tb-chips]) > :first-child * { pointer-events: none !important; }
.tb-chip, .tb-post { appearance: none !important; display: inline-flex !important; align-items: center !important; gap: 6px !important; height: 28px !important; padding: 0 12px !important; margin: 0 !important;
  border-radius: 14px !important; box-sizing: border-box !important; cursor: pointer !important; border: 1px solid var(--colorBrandStroke2, #c5cbfa) !important;
  background: transparent !important; color: var(--colorBrandForeground1, #5b5fc7) !important; font: inherit !important; font-size: 12px !important; white-space: nowrap !important; }
.tb-chip:hover, .tb-post:hover { background: var(--colorBrandBackground2, #ebf3fc) !important; }
/* «↗ Агент» in a channel post's reactions row (a flex row), after Teams' smiley: the chips' look, the reactions' height */
.tb-post { height: 26px !important; padding: 0 10px !important; margin: 0 0 0 6px !important; border-radius: 13px !important; }
.tb-chip[aria-disabled="true"] { opacity: .45 !important; cursor: default !important; background: transparent !important; }
.tb-spin { width: 10px !important; height: 10px !important; border-radius: 50% !important; box-sizing: border-box !important;
  border: 2px solid color-mix(in srgb, currentColor 25%, transparent) !important; border-top-color: currentColor !important; animation: tb-spin .8s linear infinite !important; }
@keyframes tb-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .tb-spin { animation-duration: 3s !important; } }
[data-tb-bar], [data-tb-bar] * { app-region: drag !important; }
/* Teams' loading screen and the title bar it has before it loads mark themselves drag areas, the screen over the whole page
   (for its desktop app's frame; seen 2026-12-02). The area outlived them: on Microsoft's sign-in page that followed, every
   click moved the window and none reached the page */
#loading-screen, #loading-screen *, #pre-core-title-bar, #pre-core-title-bar * { app-region: no-drag !important; }
/* fading, over a page ready for work (teams.ts ready): a click goes to the page */
#loading-screen[aria-hidden="true"] { pointer-events: none !important; }
[data-tb-bar] :is(button, a, input, textarea, select, [role="button"], [role="search"], [role="combobox"], [role="menuitem"], [role="tab"], [contenteditable="true"]),
[data-tb-bar] :is(button, a, input, textarea, select, [role="button"], [role="search"], [role="combobox"], [role="menuitem"], [role="tab"], [contenteditable="true"]) * { app-region: no-drag !important; }
/* clear of Windows' buttons where the page reaches under them: computed from the page's own width (100vw) in the frame it
   changes, as the panel slides in and the page narrows (a padding sent on each change came ~110 ms late: the header jumped) */
[data-tb-bar] { padding-right: calc(max(0px, var(--tb-controls, 0px) - max(0px, var(--tb-window, 100vw) - 100vw)) + 8px) !important; box-sizing: border-box !important; }
[data-tb-logo] { width: 18px !important; height: 18px !important; margin: 0 4px 0 14px !important; align-self: center !important; flex: none !important; }
[data-tb-group] { display: flex !important; align-items: center !important; gap: 2px !important; padding: 0 4px !important; height: 32px !important; margin-right: 4px !important;
  border-radius: 6px !important; background: var(--colorBrandBackground2, #e2e3f7) !important; }
.tb-btn { appearance: none !important; position: relative !important; width: 32px !important; height: 28px !important; padding: 0 !important; margin: 0 !important; border: 0 !important;
  border-radius: 4px !important; display: flex !important; align-items: center !important; justify-content: center !important; cursor: pointer !important; font: inherit !important;
  font-size: 15px !important; background: transparent !important; color: var(--colorBrandForeground1, #4f52b2) !important; }
.tb-btn:hover, .tb-btn[aria-pressed="true"] { background: var(--colorBrandBackground2Hover, rgba(0,0,0,.07)) !important; }
.tb-btn svg { width: 17px !important; height: 17px !important; flex: none !important; fill: none !important; stroke: currentColor !important; stroke-width: 1.8 !important; stroke-linecap: round !important;
  stroke-linejoin: round !important; }
.tb-btn .tb-badge { position: absolute !important; top: 0 !important; right: -3px !important; background: #c4314b !important; color: #fff !important; border-radius: 9px !important;
  font-size: 10px !important; font-weight: 600 !important; line-height: 14px !important; padding: 0 5px !important; }
.tb-btn .tb-dot { position: absolute !important; top: 3px !important; right: 3px !important; width: 8px !important; height: 8px !important; border-radius: 50% !important;
  background: var(--colorBrandForeground1, #5b5fc7) !important; }
/* no network, or connecting again (titleBar.ts netView): a pill on the header before Soroka's ▤ ⚙; not a drag area, so its tip shows */
.tb-net { display: inline-flex !important; align-items: center !important; gap: 6px !important; height: 24px !important; padding: 0 10px !important; margin-right: 8px !important;
  border-radius: 12px !important; app-region: no-drag !important; box-sizing: border-box !important; font-size: 12px !important; white-space: nowrap !important; cursor: default !important;
  background: color-mix(in srgb, var(--colorNeutralForeground1, #242424) 12%, transparent) !important; color: var(--colorNeutralForeground1, #242424) !important; }
.tb-net.tb-back { background: var(--colorBrandBackground2Hover, #dce0fa) !important; color: var(--colorBrandForeground1, #4f52b2) !important; }
[data-tb-bar] .tb-net * { app-region: no-drag !important; }
.tb-net svg { width: 14px !important; height: 14px !important; flex: none !important; fill: none !important; stroke: currentColor !important; stroke-width: 1.4 !important; stroke-linecap: round !important; }
/* a call going on in its own window (titleBar.ts callOn): a green pill before the rest, «on air» (picture Б, 2026-12-18), a button */
.tb-call { appearance: none !important; display: inline-flex !important; align-items: center !important; gap: 6px !important; height: 24px !important; padding: 0 10px !important;
  margin: 0 8px 0 0 !important; border: 0 !important; border-radius: 12px !important; box-sizing: border-box !important; font: inherit !important; font-size: 12px !important;
  white-space: nowrap !important; cursor: pointer !important; color: #107c10 !important; background: color-mix(in srgb, #107c10 12%, transparent) !important; }
[data-tb-dark] .tb-call { color: #8fd88a !important; background: color-mix(in srgb, #6ccb5f 16%, transparent) !important; }
.tb-call.tb-share { color: #fff !important; background: #c4314b !important; } /* the user shares a screen (ownShare.ts); amber while paused */
.tb-call.tb-share.tb-paused { color: #2a1e00 !important; background: #ffb900 !important; }
.tb-call svg { width: 14px !important; height: 14px !important; flex: none !important; fill: none !important; stroke: currentColor !important; stroke-width: 1.4 !important;
  stroke-linecap: round !important; stroke-linejoin: round !important; }
.tb-call .tb-live { width: 6px !important; height: 6px !important; border-radius: 50% !important; flex: none !important; background: currentColor !important; }
.tb-btn .tb-spin { position: absolute !important; top: 2px !important; right: 2px !important; width: 9px !important; height: 9px !important; }
[data-tb-bubble] { position: fixed !important; z-index: 2147483647 !important; width: 340px !important; max-width: calc(100vw - 16px) !important; box-sizing: border-box !important;
  padding: 14px 16px 12px !important; border-radius: 10px !important; border: 1px solid var(--colorNeutralStroke1, #e0e0e0) !important; app-region: no-drag !important;
  background: var(--colorNeutralBackground1, #fff) !important; color: var(--colorNeutralForeground1, #242424) !important; box-shadow: 0 8px 28px rgba(0,0,0,.18) !important;
  font: 13px/1.45 "Segoe UI", system-ui, sans-serif !important; display: flex !important; flex-direction: column !important; gap: 6px !important;
  pointer-events: none !important; } /* Teams under it keeps its clicks; only the bubble's buttons take theirs */
.tb-b-row button { pointer-events: auto !important; }
[data-tb-bubble]::after { content: "" !important; position: absolute !important; left: calc(var(--tb-arrow, 24px) - 7px) !important; width: 12px !important; height: 12px !important;
  background: inherit !important; border: inherit !important; transform: rotate(45deg) !important; }
[data-tb-bubble][data-tb-side="up"]::after { bottom: -7px !important; border-top-color: transparent !important; border-left-color: transparent !important; }
[data-tb-bubble][data-tb-side="down"]::after { top: -7px !important; border-bottom-color: transparent !important; border-right-color: transparent !important; }
.tb-b-head { font-size: 12px !important; color: var(--colorNeutralForeground3, #616161) !important; }
.tb-b-title { font-size: 15px !important; font-weight: 600 !important; }
.tb-b-text { color: var(--colorNeutralForeground2, #424242) !important; }
.tb-b-row { display: flex !important; align-items: center !important; justify-content: flex-end !important; gap: 8px !important; margin-top: 4px !important; }
.tb-b-row button { appearance: none !important; margin: 0 !important; font: inherit !important; font-size: 13px !important; border-radius: 6px !important; padding: 6px 14px !important; cursor: pointer !important; }
.tb-b-plain { border: 0 !important; background: transparent !important; color: var(--colorNeutralForeground3, #616161) !important; margin-right: auto !important; }
.tb-b-second { border: 1px solid var(--colorNeutralStroke1, #e0e0e0) !important; background: transparent !important; color: var(--colorNeutralForeground1, #242424) !important; }
.tb-b-second:disabled { border-style: dashed !important; color: var(--colorNeutralForeground3, #616161) !important; cursor: default !important; }
.tb-b-main { border: 0 !important; background: var(--colorBrandBackground, #5b5fc7) !important; color: var(--colorNeutralForegroundOnBrand, #fff) !important; font-weight: 600 !important; }`;
const ACT = 'tbAct', BAR = 'tbBar', POST = 'tbPost';
export async function watchUi(icon: string, onAct: (act: UiAct) => void, onBar: (bar: Bar | null) => void, onPost: (ref: PostRef) => void) {
  await bind(ACT, payload => { if (UI_ACTS.includes(payload)) onAct(payload as UiAct); });
  await bind(POST, payload => { const ref = postRef(payload); if (ref) onPost(ref); });
  await bind(BAR, payload => {
    if (!payload) return onBar(null);
    const b = JSON.parse(payload), color = (c: unknown) => (/^#[0-9a-f]{6}$/.test(String(c)) ? String(c) : '#ebebeb');
    onBar({ height: Math.min(128, Math.max(24, Math.round(Number(b.height)) || 48)), bg: color(b.bg), fg: color(b.fg) });
  });
  await run(([name, barName, box, icon, postName]) => {
    const w = window as any;
    w.__tbUiWatch?.disconnect();
    clearTimeout(w.__tbBarLost);
    w.__tbBarSent = undefined; // a new watcher: the app hears where things are again
    // the settings open under the header: a press anywhere in it but on ▤ ✉ ⚙ (which see to them themselves) closes them first, or
    // Teams' search and menus would open under them; once a page. Not Soroka's own press (teams.ts click, marked right before
    // it: the theme and language it sets through Teams' "···" go on unseen under the settings); a mark never pressed expires
    if (!w.__tbHeadPress) {
      w.__tbHeadPress = true;
      document.addEventListener('pointerdown', e => {
        const el = e.target as Element | null, own = Date.now() - (w.__tbOwnPress ?? 0) < 5000;
        w.__tbOwnPress = 0;
        if (!own && w.__tbUi?.bar.settings && el?.closest?.('[data-tb-bar]') && !el.closest('[data-tb-act]')) w[name]?.('closeSettings');
      }, true);
    }
    // a header back within its second cancels the loss: the next one counts its own second
    const tell = (geo: string) => { clearTimeout(w.__tbBarLost); w.__tbBarLost = 0; if (geo !== w.__tbBarSent) { w.__tbBarSent = geo; w[barName]?.(geo); } };
    const hex = (c: string) => '#' + (c.match(/[\d.]+/g) ?? []).slice(0, 3).map(n => Math.round(Number(n)).toString(16).padStart(2, '0')).join('');
    // the header's own background, or the first one behind it that is not transparent
    const bgOf = (e: Element | null) => {
      for (; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor, a = c.match(/[\d.]+/g) ?? []; if (a.length && (a.length < 4 || Number(a[3]) > 0)) return c; }
      return 'rgb(235, 235, 235)';
    };
    const bar = () => {
      const ui = w.__tbUi, head = document.querySelector('[data-tid="title-bar"]'), more = head?.querySelector('#more-options-header')?.parentElement;
      // the icon in Teams' start slot (its menu button): one more item in the header itself would shift its space-between layout
      const start = head?.querySelector('[data-tid="titlebar-start-slot"]') ?? head;
      const ok = !!ui && !!head && !!more;
      for (const e of document.querySelectorAll('[data-tb-bar]')) if (!ok || e !== head) e.removeAttribute('data-tb-bar');
      for (const e of document.querySelectorAll('[data-tb-logo]')) if (!ok || e.parentElement !== start) e.remove();
      for (const e of document.querySelectorAll('[data-tb-group]')) if (!ok || e.nextElementSibling !== more) e.remove();
      for (const e of document.querySelectorAll('[data-tb-net]')) if (!ok || !e.nextElementSibling?.hasAttribute('data-tb-group')) e.remove();
      for (const e of document.querySelectorAll('[data-tb-call]')) if (!ok || !e.nextElementSibling?.matches('[data-tb-net], [data-tb-group]')) e.remove();
      if (!ok) { // gone for a second, not for a frame of Teams' re-render: then Soroka's own strip comes back
        if (w.__tbBarSent && !w.__tbBarLost) w.__tbBarLost = window.setTimeout(() => { w.__tbBarLost = 0; if (!document.querySelector('[data-tb-bar]')) tell(''); }, 1000);
        return;
      }
      head!.setAttribute('data-tb-bar', '');
      document.documentElement.style.setProperty('--tb-controls', `${ui.bar.controls / ui.bar.zoom}px`);
      document.documentElement.style.setProperty('--tb-window', `${ui.bar.window / ui.bar.zoom}px`);
      if (!start!.querySelector(':scope > [data-tb-logo]')) {
        const logo = document.createElement('img');
        logo.src = icon; logo.alt = ''; logo.setAttribute('data-tb-logo', '');
        start!.prepend(logo);
      }
      let group = more!.previousElementSibling as HTMLElement | null;
      if (!group?.hasAttribute('data-tb-group')) {
        group = document.createElement('span');
        group.setAttribute('data-tb-group', '');
        group.addEventListener('mousedown', e => e.preventDefault()); // the caret stays where the user types, as with the strip's ▤
        group.addEventListener('click', e => { const b = (e.target as Element).closest('button'); if (b) w[name]?.(b.dataset.tbAct); });
        more!.before(group);
      }
      const b = ui.bar, key = JSON.stringify(b);
      if ((group as any).__tbKey !== key) {
        (group as any).__tbKey = key;
        const button = (act: string, glyph: string | Element, tip: string, pressed: boolean, ...marks: Element[]) => {
          const e = document.createElement('button');
          e.type = 'button'; e.className = 'tb-btn'; e.dataset.tbAct = act; e.title = tip;
          e.setAttribute('aria-label', tip); e.setAttribute('aria-pressed', String(pressed));
          e.append(glyph, ...marks);
          return e;
        };
        // red wins; then the spinner while Soroka works; then the dot of a result asked for
        const mark = document.createElement('span');
        if (b.badge.red) { mark.className = 'tb-badge'; mark.textContent = b.badge.red > 9 ? '9+' : String(b.badge.red); }
        else mark.className = b.busy ? 'tb-spin' : 'tb-dot';
        const ns = 'http://www.w3.org/2000/svg', letter = document.createElementNS(ns, 'svg'), came = document.createElement('span');
        letter.setAttribute('viewBox', '0 0 24 24'); letter.setAttribute('aria-hidden', 'true');
        for (const d of ['M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z', 'M3.5 6.5 12 13l8.5-6.5']) { const path = document.createElementNS(ns, 'path'); path.setAttribute('d', d); letter.append(path); }
        came.className = 'tb-badge'; came.textContent = (b.mail?.unread ?? 0) > 99 ? '99+' : String(b.mail?.unread);
        group.replaceChildren(button('drafts', '▤', b.busy || b.tips.drafts, b.panel, ...(b.badge.red || b.busy || b.badge.dot ? [mark] : [])),
          ...(b.mail ? [button('mail', letter, b.tips.mail, b.mail.open, ...(b.mail.unread ? [came] : []))] : []),
          button('settings', '⚙', b.tips.settings, b.settings));
      }
      // no network: Wi-Fi struck through and its minutes; connecting again: a spinner (titleBar.ts netView). On the header itself,
      // before Soroka's ▤ ⚙, not among them (seen inside their group 2026-12-08: it read as one of them)
      let pill = group.previousElementSibling as HTMLElement | null;
      if (!pill?.hasAttribute('data-tb-net')) pill = null;
      const net = ui.bar.net, netKey = JSON.stringify(net);
      if (!net) pill?.remove();
      else if ((pill as any)?.__tbKey !== netKey) {
        const p = document.createElement('span'), ns = 'http://www.w3.org/2000/svg';
        p.setAttribute('data-tb-net', ''); (p as any).__tbKey = netKey;
        p.className = net.back ? 'tb-net tb-back' : 'tb-net'; p.title = net.tip;
        if (net.back) { const s = document.createElement('span'); s.className = 'tb-spin'; p.append(s); }
        else {
          const svg = document.createElementNS(ns, 'svg'), path = document.createElementNS(ns, 'path');
          svg.setAttribute('viewBox', '0 0 16 16'); svg.setAttribute('aria-hidden', 'true');
          path.setAttribute('d', 'M1.5 6.2a9.5 9.5 0 0 1 13 0M3.8 8.6a6.3 6.3 0 0 1 8.4 0M6 11a3 3 0 0 1 4 0M2 2l12 12');
          svg.append(path); p.append(svg);
        }
        p.append(net.text);
        if (pill) pill.replaceWith(p); else group.before(p);
      }
      // a call going on in its own window (titleBar.ts callOn; 2026-12-18): a green pill before them all, its time from the
      // user's join ticking here each second; a click shows the call window
      const call = ui.bar.call, callKey = JSON.stringify(call), cp = document.querySelector('[data-tb-call]') as HTMLElement | null;
      if (!call) { cp?.remove(); clearInterval(w.__tbCallTick); }
      else if ((cp as any)?.__tbKey !== callKey) {
        const p = document.createElement('button'), ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg'), live = document.createElement('span'), time = document.createElement('span');
        p.type = 'button'; p.className = call.share ? `tb-call tb-share tb-${call.share}` : 'tb-call'; p.setAttribute('data-tb-call', ''); (p as any).__tbKey = callKey; p.title = call.tip; p.setAttribute('aria-label', call.tip);
        svg.setAttribute('viewBox', '0 0 16 16'); svg.setAttribute('aria-hidden', 'true');
        for (const d of ['M2.5 10V8a5.5 5.5 0 0 1 11 0v2', 'M2.5 9.5h2v4h-1a1 1 0 0 1-1-1zM13.5 9.5h-2v4h1a1 1 0 0 0 1-1z']) { const path = document.createElementNS(ns, 'path'); path.setAttribute('d', d); svg.append(path); }
        live.className = 'tb-live';
        p.append(svg, live, time);
        p.addEventListener('mousedown', e => e.preventDefault()); // the caret stays where the user types
        p.addEventListener('click', () => w[name]?.('call'));
        const two = (x: number) => String(x).padStart(2, '0'), tick = () => {
          const s = Math.max(0, Math.floor((Date.now() - call.since) / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
          time.textContent = call.label + ' · ' + (h ? h + ':' + two(m) + ':' + two(s % 60) : m + ':' + two(s % 60));
        };
        tick(); clearInterval(w.__tbCallTick); w.__tbCallTick = window.setInterval(tick, 1000);
        if (cp) cp.replaceWith(p); else (group.previousElementSibling?.hasAttribute('data-tb-net') ? group.previousElementSibling! : group).before(p);
      }
      const bg = bgOf(head!), [r, g, bl] = (bg.match(/[\d.]+/g) ?? []).map(Number);
      head!.toggleAttribute('data-tb-dark', r + g + bl < 384); // the pill's colours for Teams' dark or light header
      tell(JSON.stringify({ height: Math.round(head!.getBoundingClientRect().height * ui.bar.zoom), bg: hex(bg), fg: r + g + bl < 384 ? '#ffffff' : '#242424' }));
    };
    // «↗ Агент» under each channel post (2026-12-13): in its reactions row, after Teams' smiley. Only a recent one: its latest
    // activity, the post or the newest reply shown under it, 7 days old at most (a message's id is its time in ms). The
    // channel is in the id of the post's replies block (response-surface-<channel>); the replies' count is the only number
    // in the text of its "open the replies" button (response-summary-<post>), wherever Teams' language puts it ("…: 8",
    // "8 replies…"), the button absent when all are shown. And on the post of its thread view, its "open the replies" or the
    // post opened from Activity (seen live 2026-12-21): the first message there, with the post's avatar (the first may be a
    // reply once Teams scrolls the post out), its id inside it, the channel on the reply box's send button
    // (data-track-thread-id), all replies shown. Read at the click: Teams may reuse a post's elements for another.
    // A button out of a post (Teams turned it into a deleted one) or with AI off does not stay.
    const CHANNEL_POST = '[data-tid="channel-pane-message"][data-mid]', PANE = '[data-tid="channel-replies-pane-message"]';
    const refOf = (post: Element) => (post.matches(PANE)
      ? { conv: document.querySelector('[data-tid="sendMessageCommands-send"]')?.getAttribute('data-track-thread-id')?.match(/19:[\w.-]+@thread\.(tacv2|skype)/)?.[0] ?? '',
        mid: post.querySelector('[data-mid]')?.getAttribute('data-mid') ?? '' }
      : { conv: (post.querySelector('[data-tid="response-surface"]')?.id ?? '').replace(/^response-surface-/, ''), mid: post.getAttribute('data-mid') ?? '' });
    const posts = () => {
      const p = w.__tbUi?.post, key = p ? p.label + '\n' + p.tip : '';
      const first = document.querySelector('[data-tid="close-l2-view-button"]') && document.querySelector(PANE);
      const list = [...document.querySelectorAll(CHANNEL_POST), ...(first?.querySelector('[data-tid="post-message-header-avatar"]') ? [first] : [])];
      for (const e of document.querySelectorAll('[data-tb-post]')) if (!p || !list.some(x => x.contains(e))) e.remove();
      for (const post of list) {
        const row = post.querySelector('[data-tid="channel-message-reaction-summary"]'), { conv, mid } = refOf(post);
        const around = post === first ? post.closest('[data-tid="channel-replies-viewport"]') ?? post : post.closest('li') ?? post;
        const last = Math.max(Number(mid) || 0, ...[...around.querySelectorAll('[id^="timestamp-"]')].map(e => Number(e.id.slice(10)) || 0));
        const want = !!p && !!row && !!conv && Date.now() - last < 7 * 86_400_000;
        let b = row?.querySelector(':scope > [data-tb-post]') as HTMLElement | null;
        for (const e of post.querySelectorAll('[data-tb-post]')) if (e !== b || !want || (e as any).__tbKey !== key) { e.remove(); if (e === b) b = null; }
        if (!want || b) continue;
        const nb = document.createElement('button');
        nb.type = 'button'; nb.className = 'tb-post'; nb.setAttribute('data-tb-post', ''); (nb as any).__tbKey = key;
        nb.title = p.tip; nb.setAttribute('aria-label', p.tip); nb.textContent = p.label;
        nb.addEventListener('click', e => {
          e.stopPropagation();
          const at = (e.currentTarget as Element).closest(`${CHANNEL_POST}, ${PANE}`);
          if (!at) return;
          const { conv, mid } = refOf(at), nums = at.matches(PANE) ? [] : (document.getElementById(`response-summary-${mid}`)?.textContent ?? '').match(/\d+/g) ?? [];
          const total = nums.length === 1 ? Number(nums[0]) : 0; // two numbers (a name with digits): unknown, as none
          w[postName]?.(JSON.stringify({ conv, mid, total }));
        });
        row!.append(nb);
      }
    };
    const render = () => {
      bar();
      posts();
      const ui = w.__tbUi, input = document.querySelector(box) as HTMLElement | null;
      const card = input?.closest('[data-tid="chat-pane-compose-message-footer"] > *');
      const here = !!ui && !!card && !!document.querySelector('[id^="chat-header-"]');
      for (const r of document.querySelectorAll('[data-tb-chips]')) if (!here || r.nextElementSibling !== card) r.remove();
      if (!here) return;
      let row = card!.previousElementSibling as HTMLElement | null;
      if (!row?.hasAttribute('data-tb-chips')) {
        row = document.createElement('div');
        row.setAttribute('data-tb-chips', '');
        row.addEventListener('mousedown', e => e.preventDefault()); // the caret stays in the box
        row.addEventListener('click', e => {
          const b = (e.target as Element).closest('button');
          if (b && !b.getAttribute('aria-disabled') && !b.querySelector('.tb-spin')) w[name]?.(b.dataset.tbAct);
        });
        card!.before(row);
      }
      // the box's text without a quoted message's card, as teamsSend.boxText reads it
      const empty = !(input!.innerText ?? '').replace((input!.querySelector('card') as HTMLElement | null)?.innerText || '\0', '').trim();
      const c = ui.chips, key = JSON.stringify([c, empty]);
      if ((row as any).__tbKey === key) return; // the observer sees the row's own changes too
      (row as any).__tbKey = key;
      const chip = (act: string, label: string, tip: string, off = false) => {
        const b = document.createElement('button');
        b.type = 'button'; // never a submit of Teams' form
        b.className = 'tb-chip'; b.dataset.tbAct = act; b.title = tip;
        if (off) b.setAttribute('aria-disabled', 'true');
        const [mark, ...words] = label.split(' '), ic = document.createElement('span');
        if (c.running.includes(act)) ic.className = 'tb-spin'; else ic.textContent = mark;
        b.append(ic, words.join(' '));
        return b;
      };
      const logo = document.createElement('img');
      logo.src = icon; logo.alt = '';
      row.replaceChildren(logo, ...(c.ai ? [chip('suggest', c.suggest, c.tips.suggest), chip('improve', c.improve, empty ? c.empty : c.tips.improve, empty)] : []),
        chip('summary', c.summary, c.tips.summary));
    };
    w.__tbRender = render;
    let timer = 0;
    w.__tbUiWatch = new MutationObserver(() => { // Teams changes the page constantly: at most three times a second
      if (!timer) timer = window.setTimeout(() => { timer = 0; render(); }, 300);
    });
    // class and style: a change of Teams' theme recolours its header
    w.__tbUiWatch.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'style'] });
    render();
  }, [ACT, BAR, BOX, icon, POST]);
}
// The app's state for its buttons in the page: what they say, which are on, what runs
export const showUi = (ui: PageUi): Promise<void> => run(ui => { (window as any).__tbUi = ui; (window as any).__tbRender?.(); }, ui);
// A channel post's thread opened as its "open the replies" button does: Teams then loads the replies, in a view of its own
// (seen 2026-12-13); false: no such button. Closed again by that view's own button: back to the channel.
export const openPostThread = (mid: string): Promise<boolean> => run(mid => {
  const b = document.getElementById(`response-summary-${mid}`);
  b?.click();
  return !!b;
}, mid);
export const closePostThread = (): Promise<void> => run(() => { (document.querySelector('[data-tid="close-l2-view-button"]') as HTMLElement | null)?.click(); });
// The page leaves for a call window (calls.ts popOutCall): its watcher stops and Soroka's buttons go with it — that page's
// header is hidden there, and its reports would move the main window's new page.
export const stopUi = (): Promise<void> => run(() => {
  const w = window as any;
  w.__tbUiWatch?.disconnect(); clearTimeout(w.__tbBarLost); w.__tbRender = null; w.__tbUi = null;
  document.querySelectorAll('[data-tb-chips], [data-tb-group], [data-tb-logo], [data-tb-post]').forEach(e => e.remove());
  document.querySelectorAll('[data-tb-bar]').forEach(e => e.removeAttribute('data-tb-bar'));
});

// ---------- the first-run guide's pointers (src/guide.ts) ----------
// One bubble beside the first visible match of anchor — one of Soroka's own elements, never Teams' markup: above it in the
// page's lower half (the buttons over the compose box), below it in the upper (▤ ⚙ in the header). Only the bubble takes
// clicks, and it leaves the caret where it is. It follows its anchor as Teams re-renders (by selector: the row is rebuilt for
// another chat), and goes, reporting close, when the anchor is gone for a second. false: no such element, nothing drawn.
// sample: the button that shows the example card; once clicked it turns into the disabled sampleShown note (where the card went)
export type Bubble = { anchor: string; head: string; title: string; text: string; next: string; close: string; sample?: string; sampleShown?: string };
export type GuideAct = 'next' | 'close' | 'sample';
const GUIDE = 'tbGuide';
export const watchGuide = (onAct: (act: GuideAct) => void) =>
  bind(GUIDE, payload => { if (payload === 'next' || payload === 'close' || payload === 'sample') onAct(payload); });
export const guideBubble = (b: Bubble | null): Promise<boolean> => run(([b, name]) => {
  const w = window as any;
  clearInterval(w.__tbBubble);
  document.querySelectorAll('[data-tb-bubble]').forEach(e => e.remove());
  if (!b) return true;
  const find = () => [...document.querySelectorAll(b.anchor)].find(e => e.getClientRects().length);
  const anchor = find();
  if (!anchor) return false;
  const el = (tag: string, cls: string, text = '', act = '') => {
    const e = document.createElement(tag);
    e.className = cls; e.textContent = text;
    if (act) { (e as HTMLButtonElement).type = 'button'; e.dataset.tbGuide = act; }
    return e;
  };
  const box = el('div', '');
  box.setAttribute('data-tb-bubble', ''); box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', b.title);
  // Teams' theme tokens live on its own provider element, not on body where the bubble goes: taken from the anchor
  const theme = getComputedStyle(anchor);
  for (const v of ['--colorNeutralBackground1', '--colorNeutralForeground1', '--colorNeutralForeground2', '--colorNeutralForeground3', '--colorNeutralStroke1',
    '--colorBrandBackground', '--colorNeutralForegroundOnBrand']) { const x = theme.getPropertyValue(v); if (x) box.style.setProperty(v, x); }
  const row = el('div', 'tb-b-row');
  row.append(el('button', 'tb-b-plain', b.close, 'close'), ...(b.sample ? [el('button', 'tb-b-second', b.sample, 'sample')] : []), el('button', 'tb-b-main', b.next, 'next'));
  box.append(el('div', 'tb-b-head', b.head), el('div', 'tb-b-title', b.title), el('div', 'tb-b-text', b.text), row);
  const done = (act: string) => { clearInterval(w.__tbBubble); box.remove(); w[name]?.(act); };
  box.addEventListener('mousedown', e => e.preventDefault()); // the caret stays in the box
  box.addEventListener('click', e => {
    const btn = (e.target as Element).closest('button') as HTMLButtonElement | null, act = btn?.dataset.tbGuide;
    if (act === 'sample') { btn!.disabled = true; if (b.sampleShown) btn!.textContent = b.sampleShown; w[name]?.(act); } else if (act) done(act);
  });
  document.body.append(box);
  let lost = 0;
  const place = () => {
    const a = find();
    if (!a) { if (++lost > 4) done('close'); return; }
    lost = 0;
    const r = a.getBoundingClientRect(), bw = box.offsetWidth, bh = box.offsetHeight, up = r.top + r.height / 2 > innerHeight / 2;
    const left = Math.min(Math.max(8, up ? r.left : r.right - bw), innerWidth - bw - 8);
    box.style.setProperty('left', `${left}px`, 'important');
    box.style.setProperty('top', `${up ? r.top - bh - 12 : r.bottom + 12}px`, 'important');
    box.style.setProperty('--tb-arrow', `${Math.min(Math.max(18, r.left + r.width / 2 - left), bw - 18)}px`);
    box.dataset.tbSide = up ? 'up' : 'down';
  };
  place();
  w.__tbBubble = setInterval(place, 250);
  return true;
}, [b, GUIDE]);

// Soroka's own "nothing open" (a picture, a title, a line) over the self-chat opened at launch, as Teams shows on
// start; the self-chat's mark in the list goes too: its background, its brighter text and its "⋯", in the colour of a chat
// at rest. Empty texts: a blank cover. The first click on something to pick (a chat, a button, search; the user's, or
// Soroka's own in the list) or a key other than a lone Alt, Ctrl, Shift or Win takes it away — a click on its picture or a
// blank spot does not (Teams gave it to the page's frame); null, a chat opened for the user.
export const pickHint = (hint: { picture: string; title: string; line: string } | null) => run(hint => {
  const root = document.documentElement;
  if (!hint) return root.removeAttribute('data-soroka-pick');
  let s = document.getElementById('soroka-pick');
  if (!s) {
    s = document.head.appendChild(document.createElement('style'));
    s.id = 'soroka-pick';
    const picked = (e: Event) => (e.type === 'keydown' ? !['Alt', 'Control', 'Shift', 'Meta'].includes((e as KeyboardEvent).key)
      : !!(e.target as Element).closest?.('button, a, input, textarea, [role="treeitem"], [role="tab"], [role="menuitem"], [role="option"], [role="button"], [contenteditable="true"]'));
    const off = (e: Event) => { if (picked(e)) root.removeAttribute('data-soroka-pick'); };
    addEventListener('pointerdown', off, true);
    addEventListener('keydown', off, true);
  }
  const rest = [...document.querySelectorAll('[role="treeitem"][data-item-type="chat"][tabindex="-1"]')]
    .find(e => !(e.getAttribute('aria-labelledby') || '').includes('chat_list_unread_text'))?.querySelector('[id^="title-chat-list-item_"]');
  const on = 'html[data-soroka-pick] [data-tid="app-layout-area--main"]', head = 'html[data-soroka-pick] [data-tid="app-layout-area--header"]', item = 'html[data-soroka-pick] [role="treeitem"][data-item-type="chat"][tabindex="0"]';
  // each part in them too: Teams' style makes a file's card visible by itself, and it showed through (2026-12-29)
  s.textContent = `${head},${on},${head} *,${on} *{visibility:hidden!important}
    ${on}::before{visibility:visible;content:${hint.picture ? `url(${hint.picture}) "\\A" ` : ''}${JSON.stringify(hint.title)};white-space:pre-line;position:absolute;left:0;right:0;top:calc(50% - 130px);text-align:center;font-size:16px;font-weight:600;line-height:1.6}
    ${on}::after{visibility:visible;content:${JSON.stringify(hint.line)};position:absolute;left:0;right:0;top:calc(50% + 72px);text-align:center;font-size:14px;opacity:.75}
    ${item} .fui-TreeItemLayout{background:transparent!important}
    ${item} .fui-TreeItemLayout *{color:${rest ? getComputedStyle(rest).color : 'inherit'}!important}
    ${item} button{visibility:hidden}`;
  root.setAttribute('data-soroka-pick', '');
}, hint);
