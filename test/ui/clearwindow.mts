// electron test/ui/clearwindow.mts: the windows Soroka keeps out of a shared screen, by Windows' own word on real ones (dist/clearWindow.js),
// as the app runs: with no GPU. Till 2026-12-30 the cards were «protected» and in every capture all the same: Windows refuses an Electron
// `transparent` window then. Past the screen's edge, so nothing is seen of them; Windows only.
import { app, BrowserWindow } from 'electron';
import { createRequire } from 'module';
import os from 'os';
import path from 'path';
app.setPath('userData', path.join(os.tmpdir(), 'soroka-ui-clear'));
app.disableHardwareAcceleration(); // as src/base.ts
app.on('window-all-closed', () => {});
setTimeout(() => app.exit(3), 30_000);

type Clear = { clearWindow(o: Electron.BrowserWindowConstructorOptions): BrowserWindow; unseen(w: BrowserWindow): boolean };
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms)), OUT = { x: -3000, y: 100, width: 300, height: 120 };
let failed = 0;
const check = (name: string, ok: boolean, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` ${detail}`}`); if (!ok) failed++; };
app.whenReady().then(async () => {
  if (process.platform !== 'win32') { console.log('not Windows: nothing to check'); return app.exit(0); }
  const dist = path.join(import.meta.dirname, '..', '..', 'dist'), require = createRequire(import.meta.url);
  require.cache[path.join(dist, 'base.js')] = { exports: { log: console.log, errorText: String } } as unknown as NodeJS.Module; // the real one takes the app's own folder
  const { clearWindow, unseen } = require(path.join(dist, 'clearWindow.js')) as Clear;
  const page = 'data:text/html,<body style="background:transparent"><div style="height:60px;border-radius:9px;background:%23444">';
  let seen = false; // as the app does it: drawn first, then shown. Shown before its first frame, it is kept out: on a busy computer 300 ms were too short
  for (const drawn of [300, 900, 2700]) {
    const old = new BrowserWindow({ ...OUT, show: false, frame: false, transparent: true, focusable: false, skipTaskbar: true });
    old.setContentProtection(true); await old.loadURL(page); await sleep(drawn); old.showInactive(); await sleep(60);
    seen = !unseen(old); old.destroy();
    if (seen) break;
  }
  check('the check itself: a «transparent» window is not kept out without a GPU', seen, 'it is now: clearWindow may go');
  const win = clearWindow({ ...OUT, focusable: false, skipTaskbar: true, alwaysOnTop: true });
  await win.loadURL(page); await sleep(300); win.showInactive();
  const got: boolean[] = [unseen(win)], look = async (change: () => void) => { change(); await sleep(60); got.push(unseen(win)); };
  await look(() => win.setBounds({ ...OUT, height: 260 }));
  await look(() => win.setAlwaysOnTop(true, 'screen-saver'));
  await look(() => win.setShape([{ x: 200, y: 20, width: 100, height: 40 }]));
  await look(() => win.setIgnoreMouseEvents(true)); // the flight of the call's window
  await look(() => { win.hide(); win.showInactive(); });
  check('clear: kept out from the first moment, resized, raised, cut, the mouse let through, shown again', got.every(Boolean), JSON.stringify(got));
  const px = (await win.webContents.capturePage({ x: 0, y: 200, width: 1, height: 1 })).toBitmap();
  check('clear: where the page draws nothing there is nothing', px[3] === 0, JSON.stringify([...px]));
  app.exit(failed ? 1 : 0);
});
