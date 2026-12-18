// What the pages' checks share: an offscreen window with the stand-in of the app (stub-*.cjs), a fresh document per load,
// helpers by visible text, PASS/FAIL lines and the exit code. run(page, ready, make): page the built page by default (the
// command line may name another, the old one), ready a page expression true once it is filled, make(h) the checks.
// Inside a VS Code terminal remove ELECTRON_RUN_AS_NODE first.
const { app, BrowserWindow } = require('electron');
const path = require('path');
const stub = require('./stub-main.cjs');

const sleep = ms => new Promise(r => setTimeout(r, ms));
// a value as a JS literal in a page's code: JSON with <, > and the line separators U+2028/2029 escaped, so no HTML or line
// break in it can end or break the code around it (CodeQL js/bad-code-sanitization)
const lit = v => JSON.stringify(v).replace(/[<>\u2028\u2029]/g, c => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
// in the page: the element whose own text is exactly `text`, and whether it is on screen
const FIND = `window.__find = text => [...document.querySelectorAll('body *')].find(e => [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim() === text));
  window.__shown = text => { const e = __find(text); return !!e && e.checkVisibility(); }; 0`;

function run(page, ready, make) {
  const file = path.resolve(process.argv[2] ?? path.join(__dirname, '..', '..', page));
  let win, failed = 0, loads = 0;
  const js = code => win.webContents.executeJavaScript(code);
  const h = {
    T: stub.T, sleep, js,
    // n: every load a new document (a URL that differs only in its hash would not run the page again); over: the fixture's
    // overrides, as JSON in the hash (stub-preload.cjs)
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
    key: async (keyCode, modifiers = []) => { win.webContents.focus(); for (const type of ['keyDown', 'keyUp']) win.webContents.sendInputEvent({ type, keyCode, modifiers }); await sleep(200); },
    check: (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` ${detail}`}`); if (!ok) failed++; },
  };
  const CHECKS = make(h);
  app.whenReady().then(async () => {
    win = new BrowserWindow({ show: false, width: 1000, height: 1000, webPreferences: { offscreen: true, preload: stub.preload } });
    for (const [name, check] of Object.entries(CHECKS)) {
      try { await check(); } catch (e) { h.check(name, false, `threw: ${e.message}`); }
    }
    console.log(failed ? `${failed} failed` : 'all passed');
    app.exit(failed ? 1 : 0);
  });
}
module.exports = { run, lit };
