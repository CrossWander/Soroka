// What the pages' checks share: an offscreen window with the stand-in of the app (stub-main.mts, stub-preload.cts), a fresh
// document per load, helpers by visible text, PASS/FAIL lines and the exit code. run(page, ready, make): page the built page by
// default (the command line may name another, the old one), ready a page expression true once it is filled, make(h) the checks.
// Inside a VS Code terminal remove ELECTRON_RUN_AS_NODE first.
import { app, BrowserWindow, type KeyboardInputEvent } from 'electron';
import path from 'path';
import * as stub from './stub-main.mts';

const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
// a value as a JS literal in a page's code: JSON with <, > and the line separators U+2028/2029 escaped, so no HTML or line
// break in it can end or break the code around it (CodeQL js/bad-code-sanitization)
export const lit = (v: unknown) => JSON.stringify(v).replace(/[<>\u2028\u2029]/g, c => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
// in the page: the element whose own text is exactly `text`, and whether it is on screen
const FIND = `window.__find = text => [...document.querySelectorAll('body *')].find(e => [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim() === text));
  window.__shown = text => { const e = __find(text); return !!e && e.checkVisibility(); }; 0`;

// What make(h) gets. What comes back from the page (js, calls) is whatever the page made of it: any.
export interface Helpers {
  T: typeof stub.T;
  sleep: typeof sleep;
  js: (code: string) => Promise<any>;
  load: (at?: string, over?: Record<string, unknown>, query?: Record<string, string>) => Promise<void>;
  shown: (text: string) => Promise<boolean>;
  click: (text: string) => Promise<unknown>;
  calls: () => Promise<[channel: string, ...args: any[]][]>;
  called: (channel: string) => Promise<any[][]>;
  emit: (event: string, payload?: unknown) => Promise<unknown>;
  typeIn: (selector: string, text: string) => Promise<void>;
  size: (width: number, height: number) => Promise<void>;
  key: (keyCode: string, modifiers?: KeyboardInputEvent['modifiers']) => Promise<void>;
  active: () => Promise<unknown>; // from here on the page is as in the window in use: what has the keyboard looks so (:focus-visible)
  check: (name: string, ok: unknown, detail?: string) => void;
}
type Checks = Record<string, () => Promise<void> | void>;

export function run(page: string, ready: string, make: (h: Helpers) => Checks) {
  const file = path.resolve(process.argv[2] ?? path.join(import.meta.dirname, '..', '..', page));
  let win: BrowserWindow, failed = 0, loads = 0;
  const js = (code: string) => win.webContents.executeJavaScript(code);
  const h: Helpers = {
    T: stub.T, sleep, js,
    // n: every load a new document (a URL that differs only in its hash would not run the page again); over: the fixture's
    // overrides, as JSON in the hash (stub-preload.cts)
    async load(at, over, query = {}) { // query: more of the address, as main gives it (magpie, icon)
      await win.loadFile(file, { query: { ...query, ...(at ? { at } : {}), n: String(++loads) }, hash: over ? encodeURIComponent(JSON.stringify(over)) : '' });
      for (let i = 0; i < 40 && !(await js(ready)); i++) await sleep(100);
      await sleep(300);
      await js(FIND);
    },
    shown: text => js(`__shown(${JSON.stringify(text)})`),
    click: text => js(`__find(${JSON.stringify(text)}).click()`),
    calls: () => js('__stub.calls()'),
    called: async channel => (await h.calls()).filter(c => c[0] === channel).map(c => c.slice(1)), // that channel's arguments, per call
    emit: (event, payload) => js(`__stub.emit(${JSON.stringify(event)}, ${JSON.stringify(payload ?? null)})`),
    // a real edit: focus, select, insertText (change fires on blur)
    typeIn: async (selector, text) => { await js(`(e => { e.focus(); e.select?.(); })(document.querySelector(${JSON.stringify(selector)}))`); await win.webContents.insertText(text); },
    size: async (width, height) => { win.setContentSize(width, height); await sleep(200); }, // the window's; 1000×1000 to start
    key: async (keyCode, modifiers = []) => { win.webContents.focus(); for (const type of ['keyDown', 'keyUp'] as const) win.webContents.sendInputEvent({ type, keyCode, modifiers }); await sleep(200); },
    active: () => { if (!win.webContents.debugger.isAttached()) win.webContents.debugger.attach(); return win.webContents.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true }); },
    check: (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` ${detail}`}`); if (!ok) failed++; },
  };
  const CHECKS = make(h);
  app.whenReady().then(async () => {
    win = new BrowserWindow({ show: false, width: 1000, height: 1000, webPreferences: { offscreen: true, preload: stub.preload } });
    for (const [name, check] of Object.entries(CHECKS)) {
      try { await check(); } catch (e) { h.check(name, false, `threw: ${(e as Error).message}`); }
    }
    console.log(failed ? `${failed} failed` : 'all passed');
    app.exit(failed ? 1 : 0);
  });
}
