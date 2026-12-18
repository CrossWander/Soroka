// The quick view of the chats (web/quick) over the main window's Teams while it loads during a call (2026-12-18: «у нас и
// так все что было есть на момент запуска созвона, почему нельзя по этому восстановить»): the chats and a chat's latest
// messages from Teams' saved data, read in the call's page, up in a second or so instead of Teams' ~10. Read-only. Teams
// opens the chat it shows once loaded (teamsWindow openWhenLoaded); it goes then (comeBack), when the window is hidden, when
// the call's page comes back as the chats page, or for a sign-in page. The log has counts and ms, never a title or a text.
import { WebContentsView, systemPreferences } from 'electron';
import { built, log, handle, preload } from './base';
import * as store from './store';
import { toQuickChats, toQuickMsgs, pickOpen } from './quickData';
import { teamsWin, teamsPage, openWhenLoaded } from './teamsWindow';
import { layout, panelBg } from './panel';
import { hotkey, pushStrip, quickGone } from './titleBar';

let view: WebContentsView | null = null, target = '', cameAt = 0, chats = 0, told = false;
export const quickUp = () => !!view;
export const quickPage = () => view?.webContents; // the keyboard's place while it is up (teamsWindow showTeams)
// target: the chat Teams is about to open (a card's, the one before the call), '' for the newest
export function openQuick(chat: string) {
  if (view) return;
  target = chat; cameAt = Date.now(); chats = 0; told = false;
  const v = view = new WebContentsView({ webPreferences: { preload } });
  v.setBackgroundColor(panelBg());
  void v.webContents.loadFile(built('quick'));
  v.webContents.on('before-input-event', hotkey);
  teamsWin.contentView.addChildView(v, 1); // over Teams, under the panel and the settings
  layout();
  pushStrip(); // its chip and the call's time
}
export function closeQuick(why: string) {
  const v = view;
  if (!v) return;
  view = null;
  log(`quick view: gone (${why}), ${Date.now() - cameAt} ms after it came`);
  if (!v.webContents.isDestroyed()) v.webContents.send('quick:going', null);
  if (teamsWin.isFocused()) teamsPage.focus(); // the keyboard to the loaded Teams, not a page going away
  const fade = teamsWin.isVisible() && !systemPreferences.getAnimationSettings().prefersReducedMotion ? 220 : 0;
  setTimeout(() => {
    if (!teamsWin.isDestroyed()) teamsWin.contentView.removeChildView(v);
    v.webContents.close();
  }, fade);
  quickGone();
}
// where Teams is (panel.ts layout): the view covers it
export const placeQuick = (r: Electron.Rectangle) => view?.setBounds(r);

// Only the view still up sets Teams' chat: an answer after it went, or a click while it fades, would come back at the window's
// next focus (comeBack) and pull the user off the chat they are in
const live = (e: Electron.IpcMainInvokeEvent) => !!view && e.sender === view.webContents;
handle('quick:get', async e => {
  const all = await store.chats();
  if (!all) return null;
  const list = toQuickChats(all), open = pickOpen(list, target), c = list.find(x => x.id === open);
  chats = list.length;
  if (c && live(e)) openWhenLoaded(c.id, c.title); // Teams opens what the view shows, clicked or not
  return { chats: list, open };
});
handle('quick:messages', async (_e, id) => {
  const got = await store.latest(id, 50);
  if (!got) return null;
  const msgs = toQuickMsgs(got);
  if (!told) { told = true; log(`quick view: ${chats} chats, ${msgs.length} messages, ${Date.now() - cameAt} ms`); }
  return msgs;
});
handle('quick:pick', (e, id, title) => { if (live(e)) openWhenLoaded(id, title); });
