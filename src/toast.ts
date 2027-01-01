// Toasts: a card in the corner above the clock (as in AgentVitals), never takes focus
import { app, screen, type BrowserWindow } from 'electron';
import path from 'node:path';
import { built, handle, log, errorText, settings, APP_ICON, APP_ICON_URL, preload, type Msg } from './base';
import type { ToastView } from './shared/windows';
import { clearWindow } from './clearWindow';
import { t } from './i18n';
import { signInCard } from './signin';
import { marksOf } from './handoff';
import { quitting } from './main';
import { showDrafts } from './panel';
import { refreshTray } from './tray';

// reply: a message card (its draft n): reply in the card, quick reactions, the actions go to its "⋯" menu
// stay: no timeout, the card waits for the user's answer; gone: it closed without one of its actions
// stack: the mentions of one channel, in one card without a reply (key: 'chan:' + the channel)
// full: the whole message, lines kept (a text to confirm)
// sample: the guide's example card (src/guide.ts) — its buttons explain themselves instead of acting (web/toast)
// first: it cannot wait (a meeting's reminder): next after the one on screen, never dropped
// channel: a channel's card, its id: the channel opened in the active window takes it away (dropChannel); an agent's: its
// draft's (drafts.ts agentCard), gone once that is sent or dismissed
// sends: its first action sends a message and returns when that is over: the card stays till then
// up: it is on screen, drawn; held: the mouse came onto it, or left (a card that counts down: ToastView until, takes.ts)
// The page gets the card as ToastView (src/shared/windows.ts): the click, the actions' runs and gone stay here
type Toast = Omit<ToastView, 'actions' | 'icon' | 'life' | 'closeLabel'> & { long?: boolean; stay?: boolean; first?: boolean; click?: (msg?: number) => void; gone?: () => void;
  actions?: { label: string; run: () => unknown }[]; channel?: string; up?: () => void; held?: (on: boolean) => void };
// The cards (a message, the sign-in, a call): the page draws the card with its shadow and asks for its height.
const CARD = 392;
// Out of a shared screen, as the call window: a message coming during a share showed its text to everyone in the call (Teams'
// "Presenting" status mutes the cards only while the chats page is loaded). The user's own screenshots lose them too.
export const cardWindow = (o: Electron.BrowserWindowConstructorOptions = {}) => clearWindow({ width: CARD, height: 200, alwaysOnTop: true, skipTaskbar: true, focusable: false, icon: APP_ICON, title: 'Soroka',
  webPreferences: { preload }, ...o });
const shown = (w: BrowserWindow | null | undefined) => (w && !w.isDestroyed() && w.isVisible() ? w.getBounds().height : 0);
// The call's compact view (calls.ts): over the cards where it stands in their corner, raised each time one comes or
// changes. The cards stay where they always open (2026-12-23: standing on its top, they opened higher as it was dragged
// higher; «у свернутого звонка приоритет видимости выше чем у тостов»)
// The controls of the user's own share (ownShare.ts) the same way, under it.
let mini: BrowserWindow | null = null, shareControls: BrowserWindow | null = null;
export const setMini = (win: BrowserWindow | null) => { mini = win; };
export const setShareControls = (win: BrowserWindow | null) => { shareControls = win; };
export const raiseMini = () => { for (const w of [shareControls, mini]) if (w && !w.isDestroyed() && w.isVisible()) w.moveTop(); };
// On the primary screen: bottom right, `above` px higher (never past the top)
export function corner(win: BrowserWindow, height: number, above = 0) {
  const { workArea: wa } = screen.getPrimaryDisplay(), h = Math.ceil(height);
  win.setBounds({ width: CARD, height: h, x: wa.x + wa.width - CARD, y: Math.max(wa.y, wa.y + wa.height - h - above) });
}
// The call card (calls.ts) stands in the same corner as the others, above them: the sign-in card at the bottom, the message
// card over it, the call on top. They move as one comes, changes height or goes: the message card too, or a sign-in card
// gone from under it left it up there, and the call card came down over it.
let ringCard: { win: BrowserWindow; height: number } | null = null;
export function placeRing() {
  if (shown(signInCard)) corner(signInCard!, shown(signInCard));
  if (shown(toastWin)) corner(toastWin!, shown(toastWin), shown(signInCard));
  if (ringCard && !ringCard.win.isDestroyed()) corner(ringCard.win, ringCard.height, shown(signInCard) + shown(toastWin));
  raiseMini();
}
export function setRingCard(win: BrowserWindow | null, height = 0) {
  ringCard = win ? { win, height } : null;
  placeRing();
}
export let toastWin: BrowserWindow | null = null;
export let toastDraft: string | undefined; // the message card on screen: its draft, or its channel's stack key
export const carded = (n: string) => toastDraft === n || toastQueue.some(x => (x.reply?.n ?? x.stack?.key) === n); // its card is up, or waits its turn
let toastHandlers: (((msg?: number) => unknown) | undefined)[] = [], toastGone: (() => void) | undefined;
// One card at a time: a newer one waits its turn instead of wiping out the one on screen. A burst past 5 waiting comes as
// one card counting the rest: they are in the tray's recent ones, and the messages in "Replies".
export const toastQueue: Toast[] = [];
let toastOn = false, toastGuard: NodeJS.Timeout | undefined, toastMissed = 0, toastNow: Toast | undefined;
export const keepCard = () => { clearTimeout(toastGuard); toastGuard = undefined; }; // the user is busy with it: no minute closes it
function nextToast() {
  toastOn = false; clearTimeout(toastGuard); toastDraft = undefined; toastNow = undefined;
  const gone = toastGone; toastGone = undefined; if (!quitting) gone?.(); // the quit closes it, not the user
  let next = toastQueue.shift();
  if (!next && toastMissed) { next = { title: t('toast.more', { n: toastMissed }), message: t('toast.moreText'), long: true, click: () => showDrafts(true) }; toastMissed = 0; }
  if (next) toast(next, true);
}
export const recent: { at: number; title: string; click?: () => void }[] = []; // the last 10 toasts, for the tray's panel, which names one by its time
// A message came and its card shows: Soroka's own sound (tools/card-sound.py: one soft wooden tap), at the volume of Windows'
// system sounds, as Teams' sound was, its toasts now hidden (teamsUi UI_CSS). By the setting: only for what is the user's
// own (important: a personal message, a mention of them — a group's every message, everyone's mention, a channel's post
// silent), for all, or none; once a minute at most: a sound heard often grates (the guides, 2026-12-08). Not where no card
// comes (quiet hours, over a full-screen app). A file outside the app's archive: Windows plays it by its path.
const CARD_SOUND = app.isPackaged ? path.join(process.resourcesPath, 'card.wav') : path.join(app.getAppPath(), 'build', 'card.wav');
let playSound: ((name: string, module: null, flags: number) => number) | null | undefined, dingAt = 0;
export function ding(important: boolean) {
  if (process.platform !== 'win32' || playSound === null || Date.now() - dingAt < 60_000
    || settings.cardSound === 'off' || (settings.cardSound !== 'all' && !important)) return;
  dingAt = Date.now();
  try {
    playSound ??= (require('koffi') as typeof import('koffi')).load('winmm.dll').func('int __stdcall PlaySoundW(str16 name, void *module, uint32_t flags)');
    playSound(CARD_SOUND, null, 0x00020000 | 0x00200000 | 0x0002 | 0x0001); // SND_FILENAME | SND_SYSTEM | SND_NODEFAULT | SND_ASYNC
  } catch (e) { playSound = null; log('sound:', errorText(e)); }
}
export function toast(item: Toast, fromQueue = false) {
  if (quitting) return; // a card now would open a new window, the quit would wait for it: closing the old card showed the next queued one
  if (!fromQueue) { // a queued one was recorded when it came
    recent.unshift({ at: Math.max(Date.now(), (recent[0]?.at ?? 0) + 1), title: item.title.replace('{left}', '1:00'), click: item.click });
    recent.splice(10);
    refreshTray();
  }
  if (toastOn && item.first) { toastQueue.splice(toastQueue.filter(x => x.first).length, 0, item); return; } // after those like it
  if (toastOn) { if (toastQueue.length < 5 || item.stay) toastQueue.push(item); else toastMissed++; return; } // a question to the user is never dropped
  toastOn = true; toastDraft = item.reply?.n ?? item.stack?.key; toastNow = item;
  if (!item.stay) toastGuard = setTimeout(nextToast, 60_000); // the card never reported back (its page crashed): don't block the rest
  const { click, long, stay, gone, actions = [], channel: _, first: _first, up: _up, held: _held, ...card } = item;
  toastHandlers = [click, ...actions.map(a => a.run)];
  toastGone = gone;
  const payload: ToastView = { ...card, actions: actions.map(a => a.label), icon: APP_ICON_URL, life: stay ? 0 : long ? 10_000 : 4_000, // 10 s for what the user should act on
    closeLabel: t('toast.close') };
  if (toastWin) return toastWin.webContents.send('toast', payload);
  toastWin = cardWindow({ height: 160 });
  toastWin.loadFile(built('toast'));
  toastWin.webContents.once('did-finish-load', () => toastWin?.webContents.send('toast', payload));
  toastWin.on('closed', () => { toastWin = null; placeRing(); nextToast(); });
}
handle('toast:size', (_e, height: number) => { // the card measured itself: sit it in the corner and show
  if (!toastWin) return;
  corner(toastWin, height, signInCard?.isVisible() ? signInCard.getBounds().height : 0); // the sign-in card stays below
  toastWin.setAlwaysOnTop(true, 'pop-up-menu');
  if (!toastWin.isVisible()) toastWin.showInactive(); // it also resizes a card on screen (the reply field, the menu): no second show
  placeRing();
  const { up } = toastNow ?? {};
  if (up) { delete toastNow!.up; up(); }
});
// When a card that counts down ends now; null: it stands still. Not on screen: nothing to tell
export const cardUntil = (channel: string, until: number | null) => { if (toastNow?.channel === channel) toastWin?.webContents.send('toast:until', until); };
// the reply field opened: the card takes the keyboard, and is in use until it reports back, however long the user types
handle('toast:focus', () => { keepCard(); toastWin?.setFocusable(true); toastWin?.focus(); });
// the mouse on the card: the user is reading it, the next card does not take its place after the minute
handle('toast:hold', (_e, on = true) => { toastNow?.held?.(on !== false); if (toastGuard) { clearTimeout(toastGuard); toastGuard = setTimeout(nextToast, 10 * 60_000); } });
// the card is done: its window closes and 'closed' shows the next one in a new window. A hidden window kept ~30 MB,
// and its page drew nothing until shown again, so a card sent to it never came up.
// a closing card takes no more messages: the next one of its chat comes in a card of its own
handle('toast:hidden', () => { toastDraft = undefined; toastWin?.close(); });
handle('toast:click', (_e, action: number, msg?: unknown) => { // -1 = the card itself; msg: which of its messages, by index
  const run = toastHandlers[action + 1];
  if (run) toastGone = undefined; // answered: not "closed without an answer"
  const card = toastNow;
  if (card?.sends && action === 0) { // a message goes: the card stays up, locked (web/shared/Sending.vue), till that is over
    if (!run) return; // pressed already
    toastHandlers = []; keepCard();
    const close = () => { clearTimeout(late); if (toastNow === card) toastWin?.close(); }; // closed by the user meanwhile: the one on screen is another
    const late = setTimeout(close, 60_000); // Teams not loaded, say: the others wait behind it, its sign-in too; the message still goes
    return void Promise.resolve(run()).then(close, close);
  }
  toastDraft = undefined;
  toastWin?.close();
  run?.(typeof msg === 'number' && Number.isInteger(msg) && msg >= 0 ? msg : undefined);
});
// A Claude session sends only what the user confirms in the app too: a card with the chat and the text, and the request
// waits for the click. No answer in 3 minutes, or the card closed: not sent (null). «Send»: the card shows it going, as every
// card does, and closes once send() is over.
export function confirmSend<T>(title: string, text: string, send: () => Promise<T>) {
  return new Promise<{ sent: T } | null>((ok, no) => {
    const not = () => { clearTimeout(timer); ok(null); };
    const card: Toast = { title: t('toast.claudeSends', { title }), message: text, tone: 'accent', stay: true, full: true, sends: true, gone: not,
      actions: [{ label: t('act.send'), run: () => { clearTimeout(timer); return send().then(sent => ok({ sent }), no); } }, { label: t('act.dontSend'), run: not }] };
    // no answer in time: its card goes too, on screen or still waiting its turn (a click on it now would send nothing)
    const timer = setTimeout(() => {
      not();
      const i = toastQueue.indexOf(card);
      if (i >= 0) toastQueue.splice(i, 1); else if (toastNow === card) toastWin?.close();
    }, 3 * 60_000);
    toast(card);
  });
}
// The user reads the channel in the active window (teamsWindow channelRead): its cards waiting go, its card on screen closes
// and the next one comes. How many went.
export function dropChannel(id: string) {
  let n = 0;
  for (let i = toastQueue.length - 1; i >= 0; i--) if (toastQueue[i].channel === id) { toastQueue.splice(i, 1); n++; }
  if (toastNow?.channel === id && toastWin) { n++; toastDraft = undefined; toastWin.close(); }
  return n;
}
// One card per chat or channel: its card on screen takes the next message, and stays on for it
export function intoCard(key: string, msgs: Msg[]) {
  if (toastDraft !== key || !toastWin) return false;
  if (toastGuard) { clearTimeout(toastGuard); toastGuard = setTimeout(nextToast, 60_000); } // not once the user is typing in it
  const wc = toastWin.webContents, send = () => wc.send('toast:msgs', { n: key, msgs, marks: marksOf(msgs) });
  if (wc.isLoading()) wc.once('did-finish-load', send); else send(); // a new card's page: after its own payload
  return true;
}
