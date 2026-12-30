// electron test/ui/strip.mts [page.html]: the strip over Teams against a stand-in of the app (lib.mts), the built page by
// default. What it shows is the app's answer to strip:get, and every `strip` event replaces it. navigator.windowControlsOverlay
// is not there offscreen, so the measuring of Windows' buttons (strip:controls) is left to the live check.
import { createRequire } from 'module';
import path from 'path';
import { BrowserWindow, ipcMain, session } from 'electron';
import { run, lit } from './lib.mts';
// the built src/teams.ts and src/teamsUi.ts, as far as teamsBar drives them (dist has no types)
type Teams = { attach(contents: { getURL(): string; executeJavaScript(code: string): Promise<unknown>; debugger: object }): void };
type TeamsUi = { UI_CSS: string; watchUi(icon: string, ...on: (() => void)[]): Promise<void>; showUi(ui: { chips: object; bar: object; post: { label: string; tip: string } | null }): Promise<void>;
  pickHint(hint: { picture: string; title: string; line: string } | null): Promise<void> };
type Page = { isDestroyed(): boolean; executeJavaScript(code: string): Promise<unknown> };
type TeamsCalls = { othersPlaque(page: Page, p: object | null): Promise<void>; hideShare(page: Page, hide: boolean): Promise<string>; callIn(page: Page): Promise<{ share: boolean }> };
const require = createRequire(import.meta.url);
// The stage of a call as Teams' code builds it (2026-12-23, its parts seen in a live call's log): a tile a stream, a shared
// screen's marked ScreenSharing, a camera's Video, its data-tid the person's name; the zoom buttons come with a shared screen
const tile = (type: string, kind: string) => `<div data-cid="calling-participant-stream" data-tid="Олена Приклад" data-stream-type="${type}">
  <div data-tid="video-stream"><div data-tid="calling-stream" data-type="${kind}"><video id="${kind}" style="width: 200px; height: 100px"></video></div></div></div>`;
const STAGE = (share: boolean) => `<div data-tid="stage-layout"><div data-tid="Stage-wrapper"><div data-tid="only-videos-wrapper"><div>${share ? tile('ScreenSharing', 'screen-sharing') : ''}${tile('Video', 'video')}</div></div>
  ${share ? '<div data-tid="screen-share-zoom-controls">+ −</div>' : ''}</div></div><button id="hangup-button">Вийти</button>`;
// A tile's stream as Teams keeps it (its code, 2026-12-24): a controller in a state hook of a component over the tile, which
// starts or stops the stream by its own shouldStartStream at every updateVideoStreams; one of a tile gone is not mounted
const STREAMS = `window.streams = []; window.stream = tile => {
  class Stream { isMounted = true; on = true; turns = 0; props = { streamType: tile.dataset.streamType }; shouldStartStream() { return true; }
    updateVideoStreams() { const on = this.shouldStartStream('main'); if (on !== this.on) this.turns++; this.on = on; } }
  const c = new Stream(); streams.push(c);
  tile.__reactFiber$x = { memoizedState: null, return: { memoizedState: { memoizedState: 1, next: { memoizedState: c, next: null } }, return: null } };
}; document.querySelectorAll('[data-cid="calling-participant-stream"]').forEach(stream); 0`;
// Teams' header as far as Soroka's buttons go (src/teamsUi.ts watchUi): its start slot, Teams' «···» in a box of its own
const HEADER = `<div data-tid="title-bar" style="display: flex; align-items: center; height: 48px; background: #0a0a0a; color: #fff">
  <div data-tid="titlebar-start-slot"></div><span style="flex: 1"></span><div><button id="more-options-header">···</button></div></div>`;

const STATE = { badge: { red: 0, dot: false }, mail: { unread: 0, open: false }, busy: '', note: '', active: true, panel: false, settings: false, covered: false };
const of = (over: object) => ({ ...STATE, ...over });

run('dist/ui/strip/index.html', `!!document.querySelector('#drafts[aria-pressed]')`, ({ T, sleep, js, load, click, called, emit, check }) => {
const state = (over: object) => load(undefined, { answers: { 'strip:get': of(over) } });
const badge = () => js(`(b => b && [b.textContent, b.className])(document.querySelector('#drafts .badge'))`);
const pressed = () => js(`['drafts', 'settings'].map(id => document.getElementById(id).getAttribute('aria-pressed'))`);
const status = () => js(`(s => [s.textContent, s.title, s.classList.contains('busy'), getComputedStyle(s, '::before').content])(document.getElementById('status'))`);
const covers = async () => (await called('strip:covered')).length;
const opacity = () => js(`['name', 'logo', 'status', 'drafts', 'settings'].map(id => getComputedStyle(document.getElementById(id)).opacity)`);

return {
  async quick() { // the quick view of the chats up during a call (src/quickView.ts): its chip after the name, no note about Teams
    // over it (the view says Teams is loading under its chat's header)
    await state({ quick: true, note: T('teams.starting') });
    const chip = await js(`(c => c && c.checkVisibility() && c.textContent.trim())(document.getElementById('quick'))`), line = (await status())[0];
    await state({ note: T('teams.starting') });
    const gone = await js(`!document.getElementById('quick')`), plain = (await status())[0];
    check('quick: the view\'s chip, no note over it; none without the view, the note back',
      chip === T('quick.chip') && line === '' && gone && plain === T('teams.starting'), JSON.stringify({ chip, line, gone, plain }));
  },
  async call() { // 2026-12-18, «звонок триває нужно в пилюлю»: a call going on in its own window, a green pill before ▤ ⚙ with its time
    // from the user's join, ticking; a click shows the call window; none after the call
    await state({ call: Date.now() - 125_000 });
    const read = () => js(`(c => c && c.checkVisibility() && [c.textContent.replace(/\\+/g, ' ').trim(), c.title, getComputedStyle(c).color,
      c.compareDocumentPosition(document.getElementById('drafts')) & Node.DOCUMENT_POSITION_FOLLOWING])(document.getElementById('call'))`);
    const first = await read();
    await sleep(1100);
    const later = await read();
    await js(`document.getElementById('call').click()`);
    const acts = (await called('strip:act')).map(a => a[0]);
    await state({ call: Date.now() - 125_000, share: { since: Date.now() - 32_000, paused: false } }); const shares = await read();
    await state({ call: Date.now() - 125_000, share: { since: Date.now() - 32_000, paused: true } }); const stands = await read();
    await state({});
    const gone = await js(`!document.getElementById('call')`);
    check('call: red with the share\'s own time while the user shares a screen, amber on a pause', shares?.[0] === `${T('sharing.pill')} · 0:32` && stands?.[0] === `${T('sharing.pillPaused')} · 0:32` && shares[2] !== stands[2], JSON.stringify({ shares, stands }));
    const [r, g, b] = (first?.[2]?.match(/\d+/g) ?? []).map(Number);
    check('call: a green pill before ▤ ⚙, the call\'s time from the join ticking, its tip; a click shows the call window; none after',
      !!first && first[0] === `${T('call.pill')} · 2:05` && later?.[0] === `${T('call.pill')} · 2:06` && first[1] === T('call.pillTip') && g > r && g > b && first[3] > 0
      && acts.includes('call') && gone, JSON.stringify({ first, later, acts, gone }));
  },
  async teamsBar() { // the same pill in Teams' header (src/teamsUi.ts), before «no network» and Soroka's ▤ ⚙; ticking in the page,
    // a click tells the app 'call'; gone after the call
    const dist = path.join(import.meta.dirname, '..', '..', 'dist'), teams = require(path.join(dist, 'teams.js')) as Teams, ui = require(path.join(dist, 'teamsUi.js')) as TeamsUi;
    await load();
    await js(`(() => { document.open(); document.write(${lit(HEADER)}); document.close(); window.tbAct = a => (window.__acts ??= []).push(a); })()`);
    teams.attach({ getURL: () => 'https://teams.cloud.microsoft/', executeJavaScript: code => js(code), debugger: { isAttached: () => true, on() {}, sendCommand: async () => ({}) } });
    await ui.watchUi('', () => {}, () => {}, () => {});
    const bar = { badge: { red: 0, dot: false }, mail: { unread: 0, open: false }, busy: '', net: null, panel: false, settings: false, controls: 138, window: 1000, zoom: 1, tips: { drafts: 'd', mail: 'm', settings: 's' } };
    const show = (over: object) => ui.showUi({ chips: {}, bar: { ...bar, ...over }, post: null });
    const read = () => js(`(c => c && [c.textContent.replace(/\\+/g, ' ').trim(), c.title,
      [...c.parentElement.children].map(e => [...e.attributes].map(a => a.name).find(n => n.startsWith('data-tb')) ?? '').filter(Boolean).join(' ')])(document.querySelector('[data-tb-call]'))`);
    // Teams zoomed (src/zoom.ts): the header's height told as it is on the screen, the room for Windows' buttons in the page's own px
    const told = () => js(`[JSON.parse(window.__tbBarSent).height, document.querySelector('[data-tb-bar]').getBoundingClientRect().height, ...['--tb-controls', '--tb-window'].map(n => document.documentElement.style.getPropertyValue(n))]`);
    await show({}); const plain = await told();
    await show({ zoom: 1.5 }); const zoomed = await told();
    check("teamsBar: Teams at 150%: the header's height as on the screen, the buttons' room in the page's px",
      plain[0] === Math.round(plain[1]) && plain[2] === '138px' && plain[3] === '1000px' && zoomed[0] === Math.round(plain[1] * 1.5) && zoomed[2] === '92px' && /^666\.6/.test(zoomed[3]), JSON.stringify({ plain, zoomed }));
    const call = { since: Date.now() - 125_000, label: T('call.pill'), tip: T('call.pillTip') };
    await show({ call });
    const first = await read();
    await sleep(1100);
    const later = await read();
    await js(`document.querySelector('[data-tb-call]').click()`);
    const acts = await js('window.__acts ?? []');
    await show({ call, net: { text: 'Немає мережі', tip: 'мережа', back: false } });
    const order = (await read())?.[2];
    await js(`document.head.append(Object.assign(document.createElement('style'), { textContent: ${lit(ui.UI_CSS)} }))`); // as the app puts it in (teamsWindow.ts)
    const colour = () => js(`(c => getComputedStyle(c).backgroundColor)(document.querySelector('[data-tb-call]'))`), red = (await show({ call: { ...call, share: 'on' } }), await colour()), amber = (await show({ call: { ...call, share: 'paused' } }), await colour());
    check('teamsBar: the pill red while the user shares a screen, amber on a pause', red === 'rgb(196, 49, 75)' && amber === 'rgb(255, 185, 0)', JSON.stringify({ red, amber }));
    await show({ call: null });
    const gone = await js(`!document.querySelector('[data-tb-call]')`);
    // ✉ between ▤ and ⚙ (2026-12-23): drawn, its tip, its unread in red, pressed while the list is up; a click tells 'mail'; no mail connected: none
    const buttons = () => js(`[...document.querySelectorAll('[data-tb-group] button')].map(b => [b.dataset.tbAct, b.title, b.getAttribute('aria-label'), b.getAttribute('aria-pressed'), b.querySelector('.tb-badge')?.textContent ?? '', b.querySelectorAll('svg path').length])`); // its size comes with Teams' page styles (UI_CSS), not here
    await js(`document.querySelector('[data-tb-act="mail"]')?.click(); 0`);
    const quiet = [await buttons(), await js('window.__acts')];
    // the settings open: a press in the header closes them, but on ▤ ✉ ⚙, whose actions see to them (titleBar.ts panelButton)
    await show({ settings: true });
    await js(`window.__acts = []; for (const e of [...document.querySelectorAll('[data-tb-act="drafts"], [data-tb-act="mail"], [data-tb-act="settings"]'), document.querySelector('[data-tb-bar]')]) e.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); 0`);
    const pressedAway = await js('window.__acts');
    check('teamsBar: with the settings open a press in the header but on ▤ ✉ ⚙ closes them', JSON.stringify(pressedAway) === '["closeSettings"]', JSON.stringify(pressedAway));
    await show({ mail: { unread: 12, open: true } });
    const up = (await buttons())[1];
    await show({ mail: { unread: 100, open: true } });
    const most = (await buttons())[1][4];
    await show({ mail: null });
    const none = (await buttons()).map((b: unknown[]) => b[0]);
    check('teamsBar: ✉ between ▤ and ⚙ with its tip and its unread in red (99+ at most), pressed while its list is up; a click tells \'mail\'; no mail: no ✉',
      JSON.stringify(quiet[0].map((b: unknown[]) => b.slice(0, 5))) === JSON.stringify([['drafts', 'd', 'd', 'false', ''], ['mail', 'm', 'm', 'false', ''], ['settings', 's', 's', 'false', '']])
      && quiet[0][1][5] === 2 && JSON.stringify(quiet[1]) === '["call","mail"]' && up?.[3] === 'true' && up[4] === '12' && most === '99+' && none.join() === 'drafts,settings', JSON.stringify({ quiet, up, most, none }));
    check('teamsBar: the pill in Teams\' header before «no network» and ▤ ⚙, the time ticking, its tip; a click tells \'call\'; gone after the call',
      !!first && first[0] === `${T('call.pill')} · 2:05` && later?.[0] === `${T('call.pill')} · 2:06` && first[1] === T('call.pillTip')
      && first[2] === 'data-tb-call data-tb-group' && order === 'data-tb-call data-tb-net data-tb-group' && JSON.stringify(acts) === '["call"]' && gone,
      JSON.stringify({ first, later, acts, order, gone }));
  },
  async share() { // others' shared screen hidden from the call window and back (src/teamsCalls.ts), the cameras left as they are;
    // the button only while one is on the stage. 2026-12-22, «нет кнопки остановить шаринг»: it looked for a wrapper Teams
    // draws only around a share moved off the stage
    const calls = require(path.join(import.meta.dirname, '..', '..', 'dist', 'teamsCalls.js')) as TeamsCalls;
    const page: Page = { isDestroyed: () => false, executeJavaScript: code => js(code) };
    const look = { label: T('stage.hide'), tip: T('stage.hide'), off: false }, plaque = { ...look, left: 0, top: 0, share: look };
    const stage = async (share: boolean) => { await load(); await js(`document.open(); document.write(${lit(STAGE(share))}); document.close(); 0`); await calls.othersPlaque(page, plaque); };
    const seen = () => js(`['#screen-sharing', '#video', '[data-tid="screen-share-zoom-controls"]', '#tb-others', '#tb-share'].map(s => !!document.querySelector(s)?.checkVisibility())`);
    await stage(true);
    const got = [await seen(), (await calls.callIn(page)).share, await calls.hideShare(page, true), await seen(), (await calls.callIn(page)).share, await calls.hideShare(page, false), await seen()];
    // 2026-12-29, «подсказка под без видео и сховати показ»: the two buttons lay over all of Teams. Over the call (258 at most), under
    // its menus (1030) and its tooltips (1040, 1000000), by Teams' own styles
    const over = await js(`[258, 1030, 1040, 1000000].map(z => {
      const e = Object.assign(document.createElement('div'), { id: 'teams' }); e.style.cssText = 'position:fixed;inset:0;z-index:' + z; document.body.append(e);
      const top = ['tb-others', 'tb-share'].map(id => { const r = document.getElementById(id).getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2).closest('[id]').id; });
      e.remove(); return top.join(); })`);
    check('share: the two buttons over the call, under Teams\' menus and tooltips', JSON.stringify(over) === '["tb-others,tb-share","teams,teams","teams,teams","teams,teams"]', JSON.stringify(over));
    await stage(false);
    got.push(await seen(), await calls.hideShare(page, true), await seen());
    await calls.othersPlaque(page, null);
    const pic = 'one on the stage, its stream not found: the picture only';
    check('share: a shared screen hidden with its zoom buttons and back, the camera stays; no share, no button',
      JSON.stringify(got) === JSON.stringify([[true, true, true, true, true], true, pic, [false, true, false, true, true], true, pic, [true, true, true, true, true],
        [false, true, false, true, false], 'none on the stage', [false, true, false, true, false]]), JSON.stringify(got));
    // 2026-12-24: hidden by the style alone it went on coming in, 70 to 250 kbit/s for the 3 minutes. Its stream stops with it and
    // starts again after, so does one begun meanwhile; the cameras' go on; one whose tile is gone is not started again
    await stage(true);
    await js(STREAMS);
    const on = () => js('streams.map(s => [s.on, s.turns])');
    const net = [await calls.hideShare(page, true), await on()];
    await js(`(t => { const b = t.cloneNode(true); t.replaceWith(b); streams[0].isMounted = false; stream(b); })(document.querySelector('[data-stream-type="ScreenSharing"]')); 0`);
    await sleep(1300);
    net.push(await on(), await calls.hideShare(page, false), await on());
    await sleep(1300);
    net.push(await on());
    check('share: hidden, its stream is stopped, and one begun meanwhile; shown, started again; the camera\'s goes on',
      JSON.stringify(net) === JSON.stringify(['one on the stage, its stream stopped', [[false, 1], [true, 0]], [[false, 1], [true, 0], [false, 1]],
        'one on the stage, its stream started', [[false, 1], [true, 0], [true, 2]], [[false, 1], [true, 0], [true, 2]]]), JSON.stringify(net));
  },
  async start() { // 2026-12-29, «нет отдельного окна звонка»: with picture-in-picture there Teams asks a window of the browser's for a
    // chat's audio call, which Soroka refuses. The script of src/callMode.ts takes it from the Teams page (its own test:
    // test/callMode.test.ts): it runs before the page's own, on the first load too, and not in a window the page opens
    let asks = 0;
    ipcMain.on('teams:start', e => { asks++; e.returnValue = 'window.early = 1; delete window.documentPictureInPicture'; });
    const ses = session.fromPartition('start-check'), PIP = "'documentPictureInPicture' in window";
    ses.protocol.handle('https', () => new Response(`<script>window.first = [window.early, ${PIP}]</script>`, { headers: { 'content-type': 'text/html', 'content-security-policy': "script-src 'unsafe-inline'" } }));
    const w = new BrowserWindow({ show: false, webPreferences: { offscreen: true, session: ses, preload: path.join(import.meta.dirname, '..', '..', 'dist', 'teamsPreload.js') } });
    let child: Electron.BrowserWindow | undefined;
    w.webContents.setWindowOpenHandler(() => ({ action: 'allow', overrideBrowserWindowOptions: { show: false } }));
    w.webContents.on('did-create-window', c => { child = c; });
    const got: unknown[] = [];
    for (let i = 0; i < 2; i++) { await w.loadURL('https://teams.example.test/'); got.push(await w.webContents.executeJavaScript('first')); }
    await w.webContents.executeJavaScript(`window.open('about:blank?minHeight=1'); 0`, true);
    await sleep(300);
    got.push(asks, await child?.webContents.executeJavaScript(`[window.early, ${PIP}]`));
    w.destroy(); if (child && !child.isDestroyed()) child.destroy();
    check("start: Soroka's script runs before the page's own on every load, and not in its call window", JSON.stringify(got) === '[[1,false],[1,false],2,[null,true]]', JSON.stringify(got));
  },
  async posts() { // «↗ Агент» under a channel's post, and in its thread view (its "open the replies", or the post opened from
    // Activity; 2026-12-21, «открыл пост из действий и пусто»): only on the post, not its replies; a click hands its channel, id
    // and replies' count to the app; none on a post past 7 days or with AI off
    const dist = path.join(import.meta.dirname, '..', '..', 'dist'), teams = require(path.join(dist, 'teams.js')) as Teams, ui = require(path.join(dist, 'teamsUi.js')) as TeamsUi;
    const conv = '19:abc_DEF-1@thread.tacv2', mid = String(Date.now() - 3_600_000), reply = String(Date.now() - 60_000), old = String(Date.now() - 8 * 86_400_000);
    const row = '<div data-tid="channel-message-reaction-summary"><button>☺</button></div>';
    const CHANNEL = `<ul><li><div data-tid="channel-pane-message" data-mid="${mid}">${row}<div data-tid="response-surface" id="response-surface-${conv}">
      <button id="response-summary-${mid}">Відповіді: 3</button></div></div></li></ul>`;
    const pane = (id: string, head: string) => `<div data-tid="channel-replies-pane-message"><div data-mid="${id}"><span data-tid="${head}"></span><span id="timestamp-${id}"></span>${row}</div></div>`;
    const THREAD = (post: string, last = reply) => `<button data-tid="close-l2-view-button">←</button><div data-tid="channel-replies-viewport">${pane(post, 'post-message-header-avatar')}
      ${pane(last, 'reply-message-header')}</div><div><button data-tid="sendMessageCommands-send" data-track-thread-id="${conv}">➤</button></div>`;
    const page = async (html: string) => {
      await load();
      await js(`(() => { document.open(); document.write(${lit(html)}); document.close(); window.tbPost = p => (window.__posts ??= []).push(p); })()`);
      teams.attach({ getURL: () => 'https://teams.cloud.microsoft/', executeJavaScript: code => js(code), debugger: { isAttached: () => true, on() {}, sendCommand: async () => ({}) } });
      await ui.watchUi('', () => {}, () => {}, () => {});
    };
    const show = (post: { label: string; tip: string } | null) => ui.showUi({ chips: {}, bar: {}, post });
    const post = { label: '↗ Агент', tip: 'агенту' };
    const read = () => js(`[...document.querySelectorAll('[data-tb-post]')].map(b => [b.textContent, b.title, b.parentElement.getAttribute('data-tid'),
      (p => !!p && p === document.querySelector('[data-tid="channel-replies-pane-message"]'))(b.closest('[data-tid="channel-replies-pane-message"]'))])`);
    const click = async () => { await js(`document.querySelector('[data-tb-post]')?.click()`); return js('window.__posts ?? []'); };
    await page(CHANNEL);
    await show(post);
    const channel = [await read(), await click()];
    await page(THREAD(mid));
    await show(post);
    const thread = [await read(), await click()];
    await show(null);
    const off = await read();
    await page(THREAD(old, String(Number(old) + 60_000))); // its latest reply as old
    await show(post);
    const stale = await read();
    const shown = (at: boolean) => JSON.stringify([[post.label, post.tip, 'channel-message-reaction-summary', at]]);
    check('posts: «↗ Агент» under a channel\'s post and on the post of its thread view, not its replies; a click hands the channel, the id and the replies\' count; none with AI off or past 7 days',
      JSON.stringify(channel[0]) === shown(false) && JSON.stringify(channel[1]) === JSON.stringify([JSON.stringify({ conv, mid, total: 3 })])
      && JSON.stringify(thread[0]) === shown(true) && JSON.stringify(thread[1]) === JSON.stringify([JSON.stringify({ conv, mid, total: 0 })])
      && JSON.stringify(off) === '[]' && JSON.stringify(stale) === '[]', JSON.stringify({ channel, thread, off, stale }));
  },
  async pick() { // «Сорока на варті» over the chat opened at launch: a file's card, which Teams' own style makes visible, showed through it (2026-12-29)
    const dist = path.join(import.meta.dirname, '..', '..', 'dist'), teams = require(path.join(dist, 'teams.js')) as Teams, ui = require(path.join(dist, 'teamsUi.js')) as TeamsUi;
    await load();
    const file = '<div data-tid="file-attachment-grid"><div class="f1022m68">proba.txt <button>···</button></div></div>';
    await js(`document.open(); document.write(${lit(`<style>.f1022m68{visibility:visible}</style><div data-tid="app-layout-area--header">${file}</div><div data-tid="app-layout-area--main"><p>Привіт</p>${file}</div>`)}); document.close(); 0`);
    teams.attach({ getURL: () => 'https://teams.cloud.microsoft/', executeJavaScript: code => js(code), debugger: { isAttached: () => true, on() {}, sendCommand: async () => ({}) } });
    const seen = () => js(`[[...document.body.querySelectorAll('*')].filter(e => getComputedStyle(e).visibility === 'visible').length,
      ...['before', 'after'].map(p => getComputedStyle(document.querySelector('[data-tid="app-layout-area--main"]'), '::' + p).visibility)]`);
    const all = await seen() as unknown[];
    await ui.pickHint({ picture: '', title: 'Сорока на варті', line: 'Нові повідомлення прийдуть карткою' });
    const under = await seen();
    await ui.pickHint(null);
    const back = await seen();
    check('pick: under «Сорока на варті» nothing of the chat is seen, a file\'s card too; the chat is back after it',
      JSON.stringify(under) === '[0,"visible","visible"]' && Number(all[0]) > 8 && JSON.stringify(back) === JSON.stringify(all), JSON.stringify({ all, under, back }));
  },
  async head() { // the quick view up with Teams' header taken (src/quickView.ts quickHead): its picture over the width, Soroka's ▤ ⚙
    // where they sit in it in Teams' colours, the call's time before them; covered (Teams' page coming up), the picture stays
    const pic = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="48"><rect width="800" height="48" fill="#0a0a0a"/></svg>')}`;
    const head = { pic, width: 800, height: 48, bg: '#0a0a0a', fg: '#ffffff', group: { x: 600, w: 72 }, brand: 'rgb(43, 43, 64)', brandFg: 'rgb(127, 133, 245)' };
    const read = () => js(`(() => { const r = s => document.querySelector(s)?.getBoundingClientRect(), pic = document.querySelector('.headpic');
      return { pic: !!pic?.checkVisibility() && r('.headpic').width, h: r('header').height, name: !!document.getElementById('name')?.checkVisibility(),
        right: Math.round(r('#settings').right), call: document.getElementById('call')?.textContent.replace(/\\+/g, ' ').trim(), bg: getComputedStyle(document.querySelector('.group')).backgroundColor,
        fg: getComputedStyle(document.getElementById('drafts')).color }; })()`);
    await state({ quick: true, call: Date.now() - 125_000, head });
    const got = await read();
    await state({ quick: true, call: Date.now() - 125_000, head, covered: true });
    const covered = await js(`[!!document.querySelector('.headpic')?.checkVisibility(), document.querySelector('header').checkVisibility()]`);
    check('head: Teams\' header as a picture, ▤ ⚙ where they sit in it in its colours, the call\'s time before them; the picture stays as Teams\' page comes up',
      got.pic === 800 && got.h === 48 && !got.name && got.right >= 664 && got.right <= 672 && got.call === `${T('call.pill')} · 2:05`
      && got.bg === 'rgb(43, 43, 64)' && got.fg === 'rgb(127, 133, 245)' && covered[0] && !covered[1], JSON.stringify({ got, covered }));
  },
  async mail() { // ✉ between ▤ and ⚙, the same size as they; its unread in red, pressed while the list is up; a click; no mail connected: none
    await state({});
    const read = () => js(`(b => [b.querySelector('.badge')?.textContent ?? '', b.getAttribute('aria-pressed'), [...b.parentElement.children].map(e => e.id).join(' '), Math.round(b.getBoundingClientRect().width),
      Math.round(b.querySelector('svg').getBoundingClientRect().width)])(document.getElementById('mail'))`);
    const plain = await read();
    await js(`document.getElementById('mail').click(); 0`);
    const acts = (await called('strip:act')).map(a => a[0]);
    await state({ mail: { unread: 12, open: true } });
    const up = await read();
    await state({ mail: { unread: 100, open: true } });
    const most = (await read())[0];
    await state({ mail: null });
    const none = await js(`[...document.querySelector('.group').children].map(e => e.id).join(' ')`);
    check('mail: ✉ between ▤ and ⚙, its unread in red (99+ at most), pressed while its list is up; a click tells the app; no mail: no ✉',
      JSON.stringify(plain) === JSON.stringify(['', 'false', 'drafts mail settings', 32, 17]) && acts.includes('mail') && up[0] === '12' && up[1] === 'true' && most === '99+' && none === 'drafts settings', JSON.stringify({ plain, acts, up, most, none }));
  },
  async names() {
    await state({});
    const got = await js(`['name', 'drafts', 'mail', 'settings'].map(id => { const e = document.getElementById(id); return [e.textContent.trim(), e.title, e.getAttribute('aria-label')]; })`);
    check('names: the name, and the three buttons with their tips as labels', JSON.stringify(got) === JSON.stringify([[T('strip.menu'), '', null],
      ['▤', T('strip.draftsTip'), T('strip.draftsTip')], ['', T('strip.mailTip'), T('strip.mailTip')], ['⚙', T('strip.settingsTip'), T('strip.settingsTip')]]), JSON.stringify(got));
  },
  async layout() { // the bar as Windows' own: 32 px over the whole width; it moves the window, its buttons do not
    await state({});
    const got = await js(`(r => [r('header').height, r('header').width === innerWidth, r('#drafts').width, r('#drafts').height,
      getComputedStyle(document.querySelector('header')).getPropertyValue('-webkit-app-region'), getComputedStyle(document.getElementById('drafts')).getPropertyValue('-webkit-app-region')])(
      s => document.querySelector(s).getBoundingClientRect())`);
    check('layout: 32 px over the width, a drag area, buttons 32x28 outside it', JSON.stringify(got) === JSON.stringify([32, true, 32, 28, 'drag', 'no-drag']), JSON.stringify(got));
  },
  async badge() {
    await state({ badge: { red: 3, dot: false } });
    const three = await badge();
    await state({ badge: { red: 12, dot: false } });
    const many = await badge();
    await state({ badge: { red: 0, dot: true } });
    const dot = await badge();
    await state({});
    const none = await badge();
    check('badge: the count, 9+ past nine, a dot for a result, nothing', JSON.stringify([three, many, dot, none]) === '[["3","badge"],["9+","badge"],["","badge dot"],null]',
      JSON.stringify([three, many, dot, none]));
  },
  async pressed() {
    await state({});
    const none = await pressed();
    await state({ panel: true });
    const panel = await pressed();
    await state({ settings: true });
    const settings = await pressed();
    check('pressed: ▤ and ⚙ say whether the panel and the settings are open', JSON.stringify([none, panel, settings]) === '[["false","false"],["true","false"],["false","true"]]', JSON.stringify([none, panel, settings]));
  },
  async status() {
    await state({ busy: 'Сорока пише відповідь', note: 'Teams не відповідає' });
    const busy = await status();
    await state({ note: 'Teams не відповідає' });
    const note = await status();
    await state({});
    const none = await status();
    check('status: the work in progress with its spinner, else the note, else empty; the same in the tip',
      JSON.stringify([busy.slice(0, 3), busy[3] !== 'none', note.slice(0, 3), note[3], none.slice(0, 3)])
        === JSON.stringify([['Сорока пише відповідь', 'Сорока пише відповідь', true], true, ['Teams не відповідає', 'Teams не відповідає', false], 'none', ['', '', false]]),
      JSON.stringify([busy, note, none]));
  },
  async event() { // the app pushes its state whenever it changes: the page follows, with nothing else asked
    await state({});
    await emit('strip', of({ badge: { red: 2, dot: false }, busy: 'Сорока читає чат', panel: true }));
    await sleep(100);
    const got = [await badge(), (await status())[0], (await pressed())[0]];
    await emit('strip', of({ settings: true }));
    await sleep(100);
    check('event: a strip event replaces what is shown', JSON.stringify(got) === '[["2","badge"],"Сорока читає чат","true"]' && (await badge()) === null && (await status())[0] === ''
      && (await pressed())[1] === 'true', JSON.stringify(got));
  },
  async acts() {
    await state({});
    await click('▤');
    await click('⚙');
    check('acts: ▤ and ⚙ ask the app for their actions', JSON.stringify(await called('strip:act')) === '[["drafts"],["settings"]]');
  },
  async covered() { // Teams' header is the title bar: this page drops its drag area, and only two frames later says so
    await state({});
    const shownBefore = await js(`document.querySelector('header').checkVisibility()`);
    // a count of the calls at the start of each frame: the first frames see none, the third sees the call
    const samples = await js(`new Promise(done => { const seen = [], at = () => __stub.calls().filter(c => c[0] === 'strip:covered').length;
      const frame = () => { seen.push(at()); if (seen.length < 5) requestAnimationFrame(frame); else done(seen); };
      requestAnimationFrame(frame);
      __stub.emit('strip', ${JSON.stringify(of({ covered: true }))}); })`);
    await sleep(100);
    const hidden = !(await js(`document.querySelector('header').checkVisibility()`));
    await emit('strip', of({ covered: true, busy: 'x' }));
    await sleep(200);
    const stays = await covers();
    await emit('strip', of({}));
    await sleep(200);
    const back = [await js(`document.querySelector('header').checkVisibility()`), await covers()];
    await emit('strip', of({ covered: true }));
    await sleep(200);
    check('covered: the drag area goes, strip:covered after two frames and once; the page back, a second time', shownBefore && JSON.stringify(samples) === '[0,0,1,1,1]' && hidden
      && stays === 1 && back[0] === true && back[1] === 1 && (await covers()) === 2, JSON.stringify({ shownBefore, samples, hidden, stays, back }));
  },
  async coveredAtLoad() { // the app may know it before the page does
    await state({ covered: true });
    check('coveredAtLoad: covered from the start says so once and shows no bar', (await covers()) === 1 && !(await js(`document.querySelector('header').checkVisibility()`)));
  },
  async inactive() { // as every title bar: faded while another window is in use
    await state({ active: false });
    const faded = await opacity();
    await state({});
    const active = await opacity();
    check('inactive: the bar is dimmed, and back to full', JSON.stringify([faded, active]) === JSON.stringify([Array(5).fill('0.5'), Array(5).fill('1')]), JSON.stringify([faded, active]));
  },
  async text() { // what the app says is text, never markup
    const bad = '<img src=x onerror="window.__pwn = 1"><b>x</b>';
    await state({ busy: bad });
    const busy = await js(`[document.getElementById('status').textContent, document.querySelectorAll('img').length, typeof window.__pwn, document.querySelectorAll('#status .text *').length]`);
    await state({ note: bad });
    const note = await js(`[document.getElementById('status').textContent, document.querySelectorAll('img').length, typeof window.__pwn]`);
    check('text: busy and note are shown literally', JSON.stringify([busy, note]) === JSON.stringify([[bad, 1, 'undefined', 0], [bad, 1, 'undefined']]), JSON.stringify([busy, note]));
  },
};
});
