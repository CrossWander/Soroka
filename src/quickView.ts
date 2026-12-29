// The quick view of the chats (web/quick) over the main window's Teams while it loads during a call (2026-12-18: «у нас и
// так все что было есть на момент запуска созвона, почему нельзя по этому восстановить»): the chats and a chat's latest
// messages from Teams' saved data, read in the call's page, up in a second or so instead of Teams' ~10. Read-only. Teams
// opens the chat it shows once loaded (teamsWindow openWhenLoaded); it goes then (comeBack), when the window is hidden, when
// the call's page comes back as the chats page, or for a sign-in page. The log has counts and ms, never a title or a text.
import { WebContentsView, systemPreferences } from 'electron';
import { built, log, errorText, handle, preload } from './base';
import * as store from './store';
import { toQuickChats, toQuickMsgs, pickOpen } from './quickData';
import { teamsWin, teamsPage, teamsView, openWhenLoaded } from './teamsWindow';
import { zoom } from './zoom';
import { layout, panelBg, panelTab } from './panel';
import { hotkey, pushStrip, quickGone } from './titleBar';
import type { QuickHead, QuickLook } from './shared/quick';

// How the user's own Teams looks, taken 10 s after each of its loads (pageLoad.ts), when it is idle: its left rail as a picture
// (their apps, their order, their width), the chat list's width, and the fonts, sizes and colours of its rows, messages and
// compose box, read off its page (2026-12-18: «слева же панель меняется от настроек», «разве не можешь читать шрифты тимса»).
// No chat text is read; in memory only. A load that cannot read a part keeps what an earlier one read.
let look: QuickLook | undefined;
const READ = `(() => {
  const css = e => (e ? getComputedStyle(e) : null), solid = c => (c && c !== 'transparent' && !/^rgba\\(.*, 0\\)$/.test(c) ? c : '');
  const fill = e => { for (let x = e; x && x !== document.documentElement; x = x.parentElement) { const b = solid(getComputedStyle(x).backgroundColor); if (b) return { el: x, bg: b }; } return null; };
  const v = {}, put = (k, val) => { if (val) v[k] = String(val).trim(); };
  const nav = document.querySelector('[data-tid="app-layout-area--nav"]'), bar = document.querySelector('[data-tid="title-bar"]'), tree = document.querySelector('[role="tree"]');
  const tok = css(document.querySelector('.fui-FluentProvider') || document.body), t = n => tok.getPropertyValue(n);
  put('--font', t('--fontFamilyBase')); put('--fg', t('--colorNeutralForeground1')); put('--muted', t('--colorNeutralForeground3'));
  put('--rail', fill(nav)?.bg); put('--list', fill(tree)?.bg); put('--chat', fill(document.querySelector('[data-tid="message-pane-list-viewport"]'))?.bg);
  // the bubbles, another's and the user's (Fluent's ChatMyMessage), read where they are painted (2026-12-18, recorded: read off
  // the text's own boxes they came with no padding or corners, the user's in the chat's colour): the box in a colour not the
  // chat's under a point just left of the text's first line, else the outermost such round the text. From the plainest one (a
  // quote would be its first line): the padding as the text sits in it, its corners, the text's font; from any, the width
  // each side's bubbles wrap at: a max-width up from a text (on the text inside one: the bubble's padding on top). bubbles:
  // what was found, for the log, no text in it.
  const chatBg = v['--chat'] ?? '', msgs = [...document.querySelectorAll('[data-tid="chat-pane-message"][data-mid]')];
  const bubble = m => {
    const text = m.querySelector('[id^="content-"]'), rg = document.createRange();
    if (!text) return null;
    rg.selectNodeContents(text);
    const ls = [...rg.getClientRects()].filter(q => q.width > 0), own = e => m.contains(e) && !!solid(css(e).backgroundColor) && css(e).backgroundColor !== chatBg;
    if (!ls.length) return null;
    let el = document.elementsFromPoint(ls[0].left - 3, ls[0].top + ls[0].height / 2).find(own), how = 'point';
    if (!el) { how = 'walk'; for (let x = text; x && m.contains(x); x = x.parentElement) if (own(x)) el = x; }
    if (!el) return null;
    // the text's content box: its lines (Chromium sets a line's rect at the line's top, not amid its leading)
    const b = el.getBoundingClientRect(), s = css(el), t = text.getBoundingClientRect(), ts = css(text), in_ = n => (parseFloat(ts['padding' + n]) || 0) + (parseFloat(ts['border' + n + 'Width']) || 0);
    // its max-width: px, % or Teams' own calc(100% - 140px) (live log 2026-12-18) of the box it sits in, as a border box; pct: the
    // % in it, the part that grows with the page
    let max = 0, pct = 0;
    for (let x = text; x && m.contains(x) && !max; x = x.parentElement) {
      const xs = css(x), k = xs.maxWidth.match(/^(?:calc\\()?(?:([\\d.]+)%)?\\s*([+-])?\\s*(?:([\\d.]+)px)?\\)?$/), r = x.getBoundingClientRect();
      if (!k || !(k[1] || k[3])) continue;
      const p = x.parentElement, ps = css(p), sum = (s, a, b) => (parseFloat(s[a]) || 0) + (parseFloat(s[b]) || 0);
      const px = (k[1] ? (p.clientWidth - sum(ps, 'paddingLeft', 'paddingRight')) * k[1] / 100 : 0) + (k[3] ? (k[2] === '-' ? -k[3] : +k[3]) : 0)
        + (xs.boxSizing === 'border-box' ? 0 : sum(xs, 'paddingLeft', 'paddingRight') + sum(xs, 'borderLeftWidth', 'borderRightWidth'));
      max = x !== el && el.contains(x) ? px + b.width - r.width : px - (b.left - r.left);
      pct = +(k[1] ?? 0);
    }
    return { how, m, el, text, bg: s.backgroundColor, radius: s.borderTopLeftRadius, max, pct, mine: m.className.includes('ChatMyMessage'),
      kids: text.querySelectorAll('*').length, pad: [t.top + in_('Top') - b.top, t.left + in_('Left') - b.left, b.bottom - t.bottom + in_('Bottom')].map(n => Math.max(0, Math.round(n))) };
  };
  const plainest = list => list.filter(Boolean).sort((a, b) => a.kids - b.kids)[0];
  const theirs = plainest(msgs.filter(m => !m.className.includes('ChatMyMessage')).map(bubble)), mine = plainest(msgs.filter(m => m.className.includes('ChatMyMessage')).map(bubble));
  const all = msgs.map(bubble).filter(Boolean), bub = theirs ?? mine;
  if (theirs) put('--bub', theirs.bg);
  if (mine) put('--mine', mine.bg);
  if (bub) {
    const f = css(bub.text);
    put('--msg-size', f.fontSize); put('--msg-weight', f.fontWeight); put('--msg-line', f.lineHeight); put('--msg-fg', f.color);
    if (bub.pad[1] > 0) put('--bub-pad', bub.pad.join('px ') + 'px');
    if (parseFloat(bub.radius) > 0) put('--bub-radius', bub.radius);
  }
  // the width each side's bubbles wrap at, by the first with a max-width: a % of it as much of the view's width, so it is as wide off
  // the page as Teams' at any width; none found, the view's own (2026-12-18 log: «wrap at 768» was the widest text that wrapped)
  const capped = mine => all.find(b => b.mine === mine && b.max >= 120);
  const cap = b => (!b ? '' : b.pct ? 'calc(' + b.pct + 'vw - ' + Math.round(b.pct / 100 * innerWidth - b.max) + 'px)' : Math.round(b.max) + 'px');
  const capT = cap(capped(false)), capM = cap(capped(true));
  put('--bub-max', capT || capM); put('--mine-max', capM || capT);
  const said = b => (b ? b.how + ' ' + b.el.tagName.toLowerCase() + [...b.el.classList].filter(c => c.startsWith('fui-')).map(c => '.' + c).join('') + ' ' + b.bg
    + ', padding ' + b.pad.join('/') + ', corners ' + b.radius + (b.max ? ', max-width ' + Math.round(b.max) : '') : 'none');
  const bubbles = 'theirs ' + said(theirs) + '; mine ' + said(mine) + '; wrap theirs ' + (capT || 'not found') + ', mine ' + (capM || 'not found') + '; ' + msgs.length + ' messages';
  // for the log (2026-12-18: «wrap at 768»): from a text up to its message each box, its width and its max-width where it has one,
  // a box inside the text with one first; of the bubble each side's width came from, else its plainest. No text in it.
  const named = e => e.tagName.toLowerCase() + (e.id ? '#' + e.id.split('-')[0] : '') + [...e.classList].filter(c => c.startsWith('fui-')).map(c => '.' + c).join('')
    + (e.dataset.tid ? '[' + e.dataset.tid + ']' : '');
  const chain = b => {
    if (!b) return 'none';
    const out = [], inner = [...b.text.querySelectorAll('*')].find(x => css(x).maxWidth !== 'none');
    if (inner) out.push('inside ' + named(inner) + ' max ' + css(inner).maxWidth);
    for (let x = b.text; x && b.m.contains(x); x = x.parentElement) out.push(named(x) + (css(x).maxWidth !== 'none' ? ' max ' + css(x).maxWidth : '') + ' ' + Math.round(x.getBoundingClientRect().width));
    return out.join(' < ');
  };
  const widths = 'theirs ' + chain(capped(false) ?? theirs) + '; mine ' + chain(capped(true) ?? mine);
  const author = css(document.querySelector('[data-tid="message-author-name"]'));
  if (author) { put('--label-size', author.fontSize); put('--label-fg', author.color); }
  // the chat list: a title of a row not open, and the open row's background
  const rows = [...document.querySelectorAll('[role="treeitem"][data-item-type="chat"]')], open = rows.find(r => r.getAttribute('aria-selected') === 'true');
  const title = css(rows.find(r => r !== open)?.querySelector('[id^="title-chat-list-item_"]'));
  if (title) { put('--row-size', title.fontSize); put('--row-fg', title.color); }
  if (open) put('--sel', fill(open.querySelector('[id^="title-chat-list-item_"]') || open)?.bg);
  // the compose box: the first box with a background around its editor
  const box = document.querySelector('[id^="new-message-"]'), cb = box && fill(box);
  if (cb) { const s = css(cb.el); put('--compose', cb.bg); put('--compose-line', s.borderTopWidth !== '0px' ? s.borderTopColor : ''); put('--compose-radius', s.borderTopLeftRadius); }
  // Teams' header with Soroka's ▤ ⚙ in it (teamsUi): where it is and its colours, where the group sits and its colours. Not
  // with Soroka's call or network pill in it: the strip draws its own live one over the picture (2026-12-23, screenshot: two
  // «Дзвінок триває» one over the other); the one taken before stays
  const hex = c => '#' + (c.match(/[\\d.]+/g) ?? []).slice(0, 3).map(n => Math.round(Number(n)).toString(16).padStart(2, '0')).join('');
  const grp = bar?.querySelector('[data-tb-group]'), hr = bar?.getBoundingClientRect(), gr = grp?.getBoundingClientRect(), hb = bar && fill(bar);
  const head = hr?.width && gr?.width && hb && !bar.querySelector('[data-tb-call], [data-tb-net]') ? { left: Math.round(hr.left), top: Math.round(hr.top), width: Math.round(hr.width), height: Math.round(hr.height),
    bg: hex(hb.bg), fg: hex(getComputedStyle(bar).color), group: { x: Math.round(gr.left - hr.left), w: Math.round(gr.width) },
    brand: getComputedStyle(grp).backgroundColor, brandFg: getComputedStyle(grp.querySelector('button') ?? grp).color } : null;
  const r = nav?.getBoundingClientRect(), h = bar?.getBoundingClientRect();
  // the list's pane: the outermost box of the tree that starts at the rail's edge
  let pane = tree; while (pane?.parentElement && Math.round(pane.parentElement.getBoundingClientRect().left) >= Math.round(r?.right ?? 0) && pane.parentElement.getBoundingClientRect().width < innerWidth / 2) pane = pane.parentElement;
  return r && h?.height ? { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(Math.max(r.top, h.bottom)), bottom: Math.round(r.bottom),
    list: pane ? Math.round(pane.getBoundingClientRect().width) : 0, vars: v, head, bubbles, widths } : null;
})()`;
export async function keepLook() {
  try {
    type Head = Omit<QuickHead, 'pic'> & { left: number; top: number };
    const m = await teamsPage.executeJavaScript(READ) as { left: number; right: number; top: number; bottom: number; list: number; vars: Record<string, string>; head?: Head | null; bubbles?: string; widths?: string } | null;
    if (!m) return log('quick view: no rail in Teams to take its look from');
    // stayHidden: the page is not shown for it (a page shown reads its open chat). z: the page tells CSS px, its picture and the title bar go by the window's (zoom.ts)
    const z = teamsPage.getZoomFactor(), px = <T extends Record<string, number>>(r: T) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, Math.round(v * z)])) as T;
    const width = m.right - m.left, shot = width ? await teamsPage.capturePage(px({ x: m.left, y: m.top, width, height: m.bottom - m.top }), { stayHidden: true }) : null; // none: folded in Teams
    const list = m.list >= 220 && m.list <= 640 ? m.list : 0;
    // Teams' header: its colours hex for Windows' buttons, the group's plain CSS colours, a header's height as Teams' bar's (teamsUi)
    const h = m.head, css = (c: unknown) => /^[\w\s#(),.%-]*$/.test(String(c)), ok = !!h && /^#[0-9a-f]{6}$/.test(h.bg) && /^#[0-9a-f]{6}$/.test(h.fg)
      && css(h.brand) && css(h.brandFg) && h.height >= 24 && h.height <= 64;
    const hs = ok ? await teamsPage.capturePage(px({ x: h.left, y: h.top, width: h.width, height: h.height }), { stayHidden: true }) : null;
    const head = h && hs && !hs.isEmpty() ? { pic: hs.toDataURL(), ...px({ width: h.width, height: h.height }), bg: h.bg, fg: h.fg, group: px(h.group), brand: h.brand, brandFg: h.brandFg } : look?.head;
    look = { rail: !shot ? '' : shot.isEmpty() ? look?.rail ?? '' : shot.toDataURL(), width, list: list || look?.list || 0, vars: { ...look?.vars, ...m.vars }, ...(head ? { head } : {}) };
    log(`quick view: Teams' look kept: rail ${!shot ? 'folded' : shot.isEmpty() ? 'not drawn' : `${width} px`}, list ${list || 'not measured'}, ${Object.keys(m.vars).length} styles, header ${hs && !hs.isEmpty() ? 'taken' : 'not taken'}`);
    if (m.bubbles) log(`quick view: Teams' bubbles: ${m.bubbles}`);
    if (m.widths) log(`quick view: Teams' bubble widths: ${m.widths}`);
  } catch (e) { log('quick view: Teams\' look:', errorText(e)); }
}

let view: WebContentsView | null = null, fading: WebContentsView | null = null, target = '', cameAt = 0, chats = 0, told = false;
export const quickUp = () => !!view;
// Teams' header the title bar draws while the view is up (2026-12-18, «почему шапка не повторяет»): taken at Teams' page width
// as it is now, the panel closed, else Soroka's strip. Kept till Teams' page is up under the view (closeQuick), then Teams'
// own header is there in its place. ponytail: a resize while the view is up leaves the picture at its width.
let head: QuickHead | null = null;
export const quickHead = () => head;
// Where the user stopped in a chat's messages in the view (web/quick: quick:spot): the first message in sight and how far
// down it sits, for Teams to open the chat there (teamsWindow handOver; 2026-12-18, recorded: scrolled up in the view, Teams
// opened the chat at its newest). None at the newest.
let spot: { chat: string; at: { mid: string; at: number } } | null = null;
export const quickSpot = (chat: string) => (spot?.chat === chat ? spot.at : undefined);
export const quickPage = () => view?.webContents; // the keyboard's place while it is up (teamsWindow showTeams)
// target: the chat Teams is about to open (a card's, the one before the call), '' for the newest. A card clicked while it is
// up: its chat in the view too (web/quick: the one shown changes nothing)
export function openQuick(chat: string) {
  if (view) { if (chat) { target = chat; view.webContents.send('quick:open', chat); } return; }
  target = chat; cameAt = Date.now(); chats = 0; told = false; spot = null;
  head = look?.head && !panelTab && look.head.width === teamsView.getBounds().width ? look.head : null;
  const v = view = new WebContentsView({ webPreferences: { preload } });
  v.setBackgroundColor(panelBg());
  v.webContents.once('did-navigate', () => v.webContents.setZoomFactor(zoom()));
  void v.webContents.loadFile(built('quick'));
  v.webContents.on('before-input-event', hotkey);
  teamsWin.contentView.addChildView(v, 1); // over Teams, under the panel and the settings
  layout();
  pushStrip(); // its chip and the call's time
}
export function closeQuick(why: string) {
  const v = view;
  if (!v) return;
  view = null; fading = v;
  log(`quick view: gone (${why}), ${Date.now() - cameAt} ms after it came`);
  if (teamsWin.isFocused()) teamsPage.focus(); // the keyboard to the loaded Teams, not a page going away
  const fade = teamsWin.isVisible() && !systemPreferences.getAnimationSettings().prefersReducedMotion ? 260 : 0;
  // Teams' page up under it first (titleBar quickGone), then the view clear and its page blurred out into it in 250 ms
  // (web/quick/App.vue <style>; 2026-12-18 «делай с размытием»): opaque, it faded into an empty window, and Teams came in one jump after
  quickGone(() => {
    head = null;
    if (v.webContents.isDestroyed()) return;
    v.setBackgroundColor('#00000000');
    v.webContents.send('quick:going', null);
    setTimeout(() => {
      if (fading === v) fading = null;
      if (!teamsWin.isDestroyed()) teamsWin.contentView.removeChildView(v);
      if (!v.webContents.isDestroyed()) v.webContents.close(); // the app quit meanwhile
    }, fade);
  });
}
// where Teams is (panel.ts layout): the view covers it, going out too (Teams' header may rise meanwhile)
export const placeQuick = (r: Electron.Rectangle) => (view ?? fading)?.setBounds(r);

// Only the view still up sets Teams' chat: an answer after it went, or a click while it fades, would come back at the window's
// next focus (comeBack) and pull the user off the chat they are in
const live = (e: Electron.IpcMainInvokeEvent) => !!view && e.sender === view.webContents;
handle('quick:get', async e => {
  const all = await store.chats();
  if (!all) return null;
  const list = toQuickChats(all), open = pickOpen(list, target), c = list.find(x => x.id === open);
  chats = list.length;
  // Teams opens what the view shows, clicked or not; a chat asked for and not among the saved: Teams' own still (a card's, the left one)
  if (c && live(e) && (!target || c.id === target)) openWhenLoaded(c.id);
  return { chats: list, open, ...(look ? { look } : {}), band: head ? 0 : 16 };
});
handle('quick:messages', async (_e, id) => {
  const got = await store.latest(id, 50);
  if (!got) return null;
  const msgs = toQuickMsgs(got);
  if (!told) { told = true; log(`quick view: ${chats} chats, ${msgs.length} messages, ${Date.now() - cameAt} ms`); }
  return msgs;
});
handle('quick:pick', (e, id) => { if (live(e)) openWhenLoaded(id); });
handle('quick:spot', (e, chat, at) => {
  if (!live(e)) return;
  const ok = typeof chat === 'string' && typeof at?.mid === 'string' && at.mid.length < 200 && Number.isFinite(at.at);
  spot = ok ? { chat, at: { mid: at.mid, at: Math.round(at.at) } } : null;
});
