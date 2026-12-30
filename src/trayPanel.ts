// The tray icon's own panel, in place of a menu of ten lines (the user's pick of 2026-12-30): a small window at the icon that goes as a menu
// does, by a click elsewhere, Esc or a choice in it. What it shows and does: tray.ts; its page: web/tray.
import { screen, type BrowserWindow, type Rectangle, type WebContents } from 'electron';
import { built, handle, log, preload, APP_ICON, APP_ICON_URL } from './base';
import { clearWindow } from './clearWindow';
import type { TrayView } from './shared/windows';

const WIDTH = 352, HEIGHT = 800; // with the shadow's room around the card; its page stands it at the taskbar's end, the rest is clear
// Over the icon, inside the screen it is on; from the top where the taskbar is up there
export function placeAt(icon: Rectangle, wa: Rectangle): Rectangle & { top: boolean } {
  const top = icon.y + icon.height / 2 < wa.y + wa.height / 2, height = Math.min(HEIGHT, wa.height);
  return { width: WIDTH, height, x: Math.round(Math.max(wa.x, Math.min(icon.x + icon.width / 2 - WIDTH / 2, wa.x + wa.width - WIDTH))), y: top ? wa.y : wa.y + wa.height - height, top };
}

let panel: BrowserWindow | null = null, askedAt = 0, goneAt = 0;
export const panelUp = () => !!panel; // coming too: what changes after its page has asked must reach it
export const sendPanel = (view: TrayView) => { panel?.webContents.send('tray', view); };
export function closePanel(why: string) {
  const win = panel;
  if (!win) return;
  panel = null; goneAt = Date.now();
  if (!win.isDestroyed()) win.destroy();
  log('tray panel: closed by', why);
}
// broken: its page has not come, and a menu is still needed (the only way out of the app)
export function openPanel(icon: Rectangle | null, broken: () => void) {
  if (panel) { if (panel.isVisible()) closePanel('the icon'); return; } // not drawn yet: it is coming
  if (Date.now() - goneAt < 300) return; // this very press took the focus from it, and so closed it
  askedAt = Date.now();
  const at = icon?.width ? icon : { ...screen.getCursorScreenPoint(), width: 1, height: 1 }, { top, ...bounds } = placeAt(at, screen.getDisplayMatching(at).workArea);
  const win = panel = clearWindow({ ...bounds, alwaysOnTop: true, skipTaskbar: true, icon: APP_ICON, title: 'Soroka', webPreferences: { preload } });
  win.setAlwaysOnTop(true, 'pop-up-menu'); // over the taskbar and the cards, as a menu is
  win.on('closed', () => { if (panel === win) panel = null; }); // the app quits
  win.on('blur', () => setTimeout(() => { // a moment later: a choice that opens a window closes the panel under its own name
    if (panel !== win || win.isFocused()) return;
    if (Date.now() - askedAt < 500) win.focus(); // the taskbar's own window, still taking the press
    else closePanel('a click elsewhere');
  }, 50));
  const fail = (why: string) => { if (panel !== win || win.isVisible()) return; closePanel(why); broken(); };
  setTimeout(fail, 3000, 'no page');
  win.webContents.on('render-process-gone', (_e, d) => fail(d.reason));
  void win.loadFile(built('tray'), { query: { icon: APP_ICON_URL, ...(top && { top: '1' }) } }).catch(() => fail('a load that failed'));
}
const from = (sender: WebContents) => (panel && !panel.isDestroyed() && panel.webContents === sender ? panel : null);
handle('tray:ready', e => { // drawn
  const win = from(e.sender);
  if (!win) return;
  win.show(); win.focus();
  log(`tray panel: ${Date.now() - askedAt} ms after the click${win.isFocused() ? '' : ', without the focus'}`);
  setTimeout(() => { if (panel === win && !win.isFocused()) closePanel('no use of it'); }, 6000); // no focus, no blur: it would stay over everything
});
