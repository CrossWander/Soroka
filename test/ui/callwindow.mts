// electron test/ui/callwindow.mts: the window Teams asks for itself for a call (src/callWindow.ts, as built), with a real page
// that opens and draws one as Teams does: window.open('about:blank?…'), filled from the opener. The rest of the app is stood in
// for; the windows are see-through and take neither the focus nor the mouse.
import electron, { BrowserWindow, WebContentsView, session } from 'electron';
import Module, { createRequire } from 'module';
import path from 'path';
import { run } from './lib.mts';

const dist = path.join(import.meta.dirname, '..', '..', 'dist'), require = createRequire(import.meta.url);
const logs: string[] = [], dressed: Electron.WebContents[] = [], wins: Electron.BaseWindow[] = [];
let over = 0, again = 0, taken = false, main: Electron.WebContents;
function BaseWindow(o: object) { // `new` gives what it returns
  const w = new electron.BaseWindow({ ...o, focusable: false, skipTaskbar: true, opacity: 0 });
  w.setIgnoreMouseEvents(true);
  w.show = () => w.showInactive();
  wins.push(w);
  return w;
}
const stubs: Record<string, object> = {
  electron: { ...electron, BaseWindow, WebContentsView, app: { on() {}, quit() {} } },
  './base': { log: (...a: unknown[]) => { logs.push(a.join(' ')); }, errorText: String, APP_ICON: undefined, serial: (f: () => unknown) => f(), settings: { callMotion: 'off' }, state: {}, saveState() {} }, './i18n': { t: (k: string) => k },
  './callMode': { windowsLetIn: () => true, modeHolds: () => true, came() {}, missed() {} }, './callMotion': { noTransitions() {} }, './tray': { trayBounds: () => null }, './network': { settledNow: () => true }, './panel': { panelBg: () => '#fff' }, './main': { quitting: false }, './zoom': { zoom: () => 1.25, zoomKeys() {} },
  './pageLoad': { callOver() { over++; }, loadAgain() { again++; }, status: 'ready' }, './memory': { memoryBack() {} }, './teamsWindow': { get teamsPage() { return main; }, teamsWin: { isVisible: () => false }, showTeams() {}, touchedAt: 0 },
  './calls': { callPage: null, callArea: () => ({ width: 900, height: 600 }), callTaken: () => taken, placed: (_was: unknown, first: object) => first, callState() {}, shareSoon() {}, pressedButton: () => null, pressedAt: () => 0, popOutCall: async () => {},
    dress: (_w: unknown, page: Electron.WebContents) => { dressed.push(page); return { over: false, show() {}, undress() {} }; } },
};
const M = Module as unknown as { _load(id: string, from: { filename?: string } | undefined, ...rest: unknown[]): unknown }, real = M._load;
// A module of the app neither stood in for nor known to be harmless ends the check: with it the whole app would start here (2026-12-29)
const harmless = new Set(['./teams', './teamsCalls', './shared/motion', './onTop']);
M._load = function (id, from, ...rest) {
  if (from?.filename !== path.join(dist, 'callWindow.js')) return real.call(this, id, from, ...rest);
  if (id.startsWith('.') && !stubs[id] && !harmless.has(id)) throw new Error(`callWindow.js takes ${id}: stand in for it`);
  return stubs[id] ?? real.call(this, id, from, ...rest);
};
const own = require(path.join(dist, 'callWindow.js')) as { takeWindow(): Electron.WindowOpenHandlerResponse; letIn(asks: Electron.WebContents): boolean; ownCalls(): number; ownWindow(page: Electron.WebContents): boolean; hasWindow(id: string): boolean };
const teams = require(path.join(dist, 'teams.js')) as { attach(page: Electron.WebContents): void };
const { othersPlaque, OTHERS } = require(path.join(dist, 'teamsCalls.js')) as { OTHERS: string; othersPlaque(page: Electron.WebContents, o: object): Promise<void> };

run('dist/ui/call/index.html', 'true', ({ sleep, check }) => {
  const until = async (what: () => unknown, ms = 4000) => { for (const end = Date.now() + ms; !what() && Date.now() < end;) await sleep(25); return !!what(); };
  let opener: BrowserWindow;
  // Teams' address with no network behind it: its window at about:blank is Teams' by the origin it takes from there
  const TEAMS = 'https://teams.cloud.microsoft/v2/';
  // a call: the page opens its window and puts Teams' hang-up button in it, whose press ends the call as Teams does
  async function call() {
    if (!opener || opener.isDestroyed()) {
      const ses = session.fromPartition('callwindow');
      if (!ses.protocol.isProtocolHandled('https')) ses.protocol.handle('https', () => new Response('<body>', { headers: { 'content-type': 'text/html' } }));
      opener = new BrowserWindow({ show: false, webPreferences: { offscreen: true, session: ses } });
      main = opener.webContents;
      teams.attach(main); // the page asked for the calls it has
      main.setWindowOpenHandler(d => (d.url.startsWith('about:blank') && own.letIn(main) ? own.takeWindow() : { action: 'deny' }));
      await opener.loadURL(TEAMS);
    }
    logs.length = 0; over = again = 0;
    await main.executeJavaScript(`window.child = window.open('about:blank?minHeight=360&minWidth=360', '4d1c', 'width=900,height=600'); child.document.title = 'Планування | Microsoft Teams';
      child.document.body.innerHTML = '<div style="height:100vh"><button id="hangup-button" data-tid="hangup-main-btn">x</button></div>';
      child.document.getElementById('hangup-button').onclick = () => { window.left = (window.left || 0) + 1; child.close(); }; 0`, true);
    await until(() => wins.at(-1)?.isVisible());
    return { win: wins.at(-1)!, page: dressed.at(-1)! };
  }
  return {
    async byTeams() {
      const { win, page } = await call();
      const seen = [win.isVisible(), own.ownCalls(), own.ownWindow(page), await page.executeJavaScript('innerWidth')];
      await main.executeJavaScript('child.close()');
      await until(() => over);
      check('callwindow: Teams\' window in Soroka\'s, whole; Teams closes it and the window goes',
        seen.slice(0, 3).join() === 'true,1,true' && Number(seen[3]) > 800 && win.isDestroyed() && own.ownCalls() === 0 && over === 1 && logs.includes('call window: over, by Teams'), JSON.stringify([seen, over, logs]));
    },
    async drawnLate() { // the day's first call: Join pressed on a card, Teams fills its window 6 s later (2026-12-30)
      logs.length = 0; over = 0; const n = dressed.length;
      taken = true;
      await main.executeJavaScript(`window.child = window.open('about:blank?minHeight=360', 'late', 'width=700,height=500'); child.document.title = 'Планування | Microsoft Teams'; 0`, true);
      const win = wins.at(-1)!, soon = await until(() => win.isVisible(), 300), at = win.getBounds();
      taken = false;
      await sleep(3500);
      const empty = [win.isVisible(), dressed.length - n];
      await main.executeJavaScript(`child.document.body.innerHTML = '<div data-tid="app-layout-area--title-bar" style="height:32px">Планування</div><button id="hangup-button">x</button>'; 0`);
      await until(() => dressed.length > n); await sleep(200);
      const bar = await main.executeJavaScript(`child.document.querySelector('[data-tid="app-layout-area--title-bar"]').offsetHeight`), same = JSON.stringify(win.getBounds()) === JSON.stringify(at);
      await main.executeJavaScript('child.close()'); await until(() => over);
      check('callwindow: Join on a card: its window at once, in its place while Teams draws late, without Teams\' strip', JSON.stringify([soon, empty, bar, same]) === '[true,[true,0],0,true]' && !logs.some(l => l.startsWith('Teams\' other')), JSON.stringify([soon, empty, bar, same, logs]));
    },
    async byUser() {
      const { win } = await call();
      win.close();
      await until(() => over);
      check('callwindow: closed by the user: Teams\' own Leave pressed, once', win.isDestroyed() && await main.executeJavaScript('window.left') === 1 && logs.includes('call window: over, by the user'), JSON.stringify(logs));
    },
    async fullScreen() {
      const { win, page } = await call();
      const js = (code: string) => page.executeJavaScript(code, true), width = electron.screen.getPrimaryDisplay().bounds.width;
      await js(`document.documentElement.requestFullscreen().then(() => 1, String)`);
      await until(() => win.isFullScreen()); await sleep(300);
      const on = [win.isFullScreen(), await js('innerWidth') === width];
      await js('document.exitFullscreen()');
      await until(() => !win.isFullScreen()); await sleep(300);
      const off = [win.isFullScreen(), await js('innerWidth') < width];
      win.close(); await until(() => over);
      check('callwindow: Teams\' full screen takes the window with it, and back', JSON.stringify([on, off]) === '[[true,true],[false,true]]', JSON.stringify([on, off]));
    },
    async plaque() { // the two buttons over the call: Soroka's binding is in the page that opened the window
      const { win, page } = await call();
      await main.executeJavaScript(`window[${JSON.stringify(OTHERS)}] = p => (window.pressed ??= []).push(p); 0`);
      const b = { label: 'Без відео', tip: '', off: false };
      await othersPlaque(page, { ...b, left: 0, top: 0, share: b });
      await page.executeJavaScript(`[...document.querySelectorAll('button')].filter(b => b.id !== 'hangup-button').forEach(b => b.click()); 0`, true);
      const got = await main.executeJavaScript('window.pressed');
      win.close(); await until(() => over);
      check('callwindow: a press on the buttons over the call reaches Soroka through the page that opened it', got?.length === 2 && got.includes('share'), JSON.stringify(got));
    },
    async chat() { // a chat's own window, with Teams' small plate of a call that goes on elsewhere over it
      logs.length = 0; over = 0; const n = dressed.length;
      await main.executeJavaScript(`window.child = window.open('about:blank?x', 'chat1', 'width=900,height=600'); child.document.title = 'Чат';
        child.document.body.innerHTML = '<div data-tid="app-layout-area--title-bar" style="height:32px">Чат</div><div id="chat-header-19:a">Олена Приклад</div><div data-tid="floating-call-monitor"><button id="hangup-button">x</button></div>'; 0`, true);
      const win = wins.at(-1)!, shown = await until(() => win.isVisible(), 2500);
      const bar = await main.executeJavaScript(`child.document.querySelector('[data-tid="app-layout-area--title-bar"]').offsetHeight`), seen = [shown, bar, own.ownCalls(), own.hasWindow('19:a'), dressed.length - n, await main.executeJavaScript('child.devicePixelRatio / devicePixelRatio')];
      // another window at the very same address (a call's may be): Chromium's zoom is the address's, unless told otherwise
      const same = await main.executeJavaScript(`window.other = window.open('about:blank?x', 'chat2', 'width=900,height=600'); new Promise(r => setTimeout(() => { r([other.devicePixelRatio / devicePixelRatio, child.devicePixelRatio / devicePixelRatio]); other.close(); }, 300))`, true);
      check('callwindow: the zoom of a chat\'s window is its own: another at the same address stays at 100%', same.join() === '1,1.25', same.join());
      // «On top of all windows» of the title's menu, as Windows sends its press
      const u32 = require('koffi').load('user32.dll'), hwnd = Number(win.getNativeWindowHandle().readBigUInt64LE()), menu = u32.func('uintptr_t __stdcall GetSystemMenu(uintptr_t w, bool r)')(hwnd, false);
      const send = u32.func('intptr_t __stdcall SendMessageW(uintptr_t w, uint32_t m, uintptr_t a, intptr_t b)'), state = u32.func('uint32_t __stdcall GetMenuState(uintptr_t m, uint32_t i, uint32_t f)'), top = [win.isAlwaysOnTop()];
      for (let i = 0; i < 2; i++) { send(hwnd, 0x112, 0x5a0, 0); top.push(win.isAlwaysOnTop(), state(menu, 0x5a0, 0) === 8); }
      check('callwindow: its title\'s menu puts it on top of all windows, ticked, and back; Windows\' own items stay', JSON.stringify(top) === '[false,true,true,false,false]' && u32.func('int __stdcall GetMenuItemCount(uintptr_t m)')(menu) === 9, JSON.stringify([top, logs]));
      win.close(); await until(() => win.isDestroyed());
      check('callwindow: a chat\'s own window: shown within 2.5 s without Teams\' strip; the plate of a call over it makes it no call\'s; at the zoom of Teams', JSON.stringify(seen) === '[true,0,0,true,0,1.25]' && win.isDestroyed(), JSON.stringify([seen, logs]));
    },
    async aSite() { // a site in a Teams tab opens a window from the same page
      await main.executeJavaScript(`new Promise(r => { const f = document.createElement('iframe'); f.onload = () => r(0); f.src = 'https://app.example.test/'; document.body.append(f); })`);
      const site = main.mainFrame.frames.at(-1)!, n = wins.length;
      logs.length = 0;
      await site.executeJavaScript(`window.child = window.open('about:blank', 'x', 'width=900,height=600'); child.document.body.innerHTML = '<button id="hangup-button">x</button>'; 0`, true);
      const win = wins.at(-1)!; let shown = false;
      await until(() => win.isDestroyed() || (shown ||= win.isVisible(), false), 5000);
      // and sent to a Teams page, whose own it would pass for, to be moved on from there
      await site.executeJavaScript(`window.child = window.open('about:blank', 'y', 'width=900,height=600'); setTimeout(() => { child.location = '${TEAMS}'; }, 100); 0`, true);
      const two = wins.at(-1)!; let seen = false;
      await until(() => two.isDestroyed() || (seen ||= two.isVisible(), false), 5000);
      check('callwindow: a site\'s window that goes to a Teams page is closed there, never shown', wins.length === n + 2 && two.isDestroyed() && !seen && logs.some(l => l.endsWith('gone to another page')), JSON.stringify([wins.length - n, seen, logs]));
      await main.executeJavaScript(`document.querySelector('iframe').remove()`);
      check('callwindow: a window opened by a site in a Teams tab is closed and never shown', win.isDestroyed() && !shown && logs.some(l => l.endsWith('opened by a site in a tab')), JSON.stringify([wins.length - n, shown, logs]));
    },
    async reloaded() {
      const { win } = await call();
      await opener.loadURL(TEAMS);
      await until(() => over);
      check('callwindow: Teams loaded again: the window left without it goes', win.isDestroyed() && logs.some(l => l.endsWith('over, Teams loaded again')), JSON.stringify(logs));
    },
    async crashed() { // one process for both pages: the call and the chats go together
      const { win, page } = await call(), t0 = Date.now();
      page.forcefullyCrashRenderer();
      await until(() => again, 8000);
      check('callwindow: its page crashed: the window goes at once, and Teams is loaded again', win.isDestroyed() && over === 1 && again === 1 && Date.now() - t0 < 2000 && logs.some(l => l.endsWith('over, the page crashed')), JSON.stringify([Date.now() - t0, over, again, logs]));
      opener.destroy();
    },
  };
});
