// The windows Teams asks for itself (window.open('about:blank…'), in the mode of callMode.ts), each put into a window of
// Soroka's: a call's, dressed as every call window (calls.ts dress), or a plain one. Teams draws them from its main page, which
// has the call's connections: Teams opens the window at the join screen and closes it once the call is over, and Soroka only
// follows, by what is in the window's page and the calls Teams says it has.
import { app, BaseWindow, WebContentsView } from 'electron';
import { log, errorText, APP_ICON } from './base';
import { t } from './i18n';
import { sleep } from './teams';
import { callUi, callStates, hangUp } from './teamsCalls';
import { windowsLetIn } from './callMode';
import { settledNow } from './network';
import { callPage, callArea, callState, dress, shareSoon, type Dressed } from './calls';
import { callOver, loadAgain } from './pageLoad';
import { panelBg } from './panel';
import { teamsPage } from './teamsWindow';
import { quitting } from './main';

export type Seen = { calls: number[] | null; hangup: boolean; join: boolean; settled: boolean }; // calls: teamsCalls.callStates; settled: the network
// hung: Teams' hang-up button was there once; joinedAt: the clock's start; overAt: the button gone since then; close: Teams left its window standing
export type Life = { hung: boolean; joinedAt: number; overAt: number; close: boolean };
export const NEW: Life = { hung: false, joinedAt: 0, overAt: 0, close: false };
// In the lobby (Teams' state 10) the button is there before the call is; Teams not saying, the button alone tells. No button and
// no join screen: over (Teams closes the window itself, or leaves a page with "Join again"). Closed by Soroka 10 s later, and not
// while the network is away or just back: the button may go while the call reconnects, and closing hangs up.
export function life(was: Life, s: Seen, now: number): Life {
  const hung = was.hung || s.hangup, overAt = hung && !s.hangup && !s.join ? was.overAt || now : 0;
  return { hung, overAt, joinedAt: was.joinedAt || (s.hangup && (!s.calls || s.calls.some(c => c >= 3 && c <= 5)) ? now : 0),
    close: overAt > 0 && now - overAt >= 10_000 && s.settled };
}

type Own = { win: BaseWindow; page: Electron.WebContents; main: Electron.WebContents; since: number; kind: '' | 'call' | 'other'; call?: Dressed; life: Life;
  hangup: boolean; busy: boolean; end: string }; // main: the Teams page that opened it; '': not known yet; hangup: the button there now; end: why it goes
const own = new Map<Electron.WebContents, Own>();
export const ownWindow = (page: Electron.WebContents | null) => !!page && own.has(page);
export const ownWindows = () => own.size;
export const ownCalls = () => [...own.values()].filter(o => o.kind !== 'other').length; // one not known yet may be a call's
// From the main Teams page alone, and not once a call has gone the old way (calls.ts popOutCall): it would be there twice
export const letIn = (asks: Electron.WebContents) => asks === teamsPage && windowsLetIn() && (!callPage || ownWindow(callPage));

// session.ts openWindow
export const takeWindow = (): Electron.WindowOpenHandlerResponse => ({ action: 'allow', createWindow: options => {
  // the page Teams opened comes with the options (Electron's types do not say so)
  const { webContents, webPreferences, width = 1200, height = 820 } = options as Electron.BrowserWindowConstructorOptions & { webContents: Electron.WebContents };
  const view = new WebContentsView({ webContents, webPreferences } as Electron.WebContentsViewConstructorOptions), page = view.webContents;
  const win = new BaseWindow({ ...callArea(), show: false, title: t('call.window'), icon: APP_ICON });
  win.removeMenu();
  view.setBackgroundColor(panelBg());
  win.contentView.addChildView(view);
  const fit = () => { const [width, height] = win.getContentSize(); view.setBounds({ x: 0, y: 0, width, height }); };
  fit(); win.on('resize', fit);
  page.setBackgroundThrottling(false); // hidden or minimized the call goes on in it; without this full screen hung (tried 2026-12-29)
  const o: Own = { win, page, main: teamsPage, since: Date.now(), kind: '', life: NEW, hangup: false, busy: false, end: 'by Teams' };
  own.set(page, o);
  log(`call window: asked for by Teams${own.size > 1 ? `, ${own.size} now` : ''}`);
  win.on('close', e => { if (quitting) return; e.preventDefault(); void leave(o, 'by the user'); }); // the compact view's «Leave» too
  page.on('before-mouse-event', (_e, m) => { if (m.type === 'mouseUp') for (const ms of [300, 1000]) setTimeout(() => void look(o), ms); }); // a press may be Join or Leave
  const looks = setInterval(() => void look(o), 2000);
  // Teams gone from under it: nothing in it answers any more
  page.on('render-process-gone', () => { o.end = 'the page crashed'; page.close(); });
  const again = () => { o.end = 'Teams loaded again'; page.close(); };
  o.main.on('did-navigate', again);
  page.once('destroyed', () => {
    clearInterval(looks);
    o.main.off('did-navigate', again);
    own.delete(page);
    if (o.call) { o.call.over = true; o.call.undress(); }
    log(`${o.call ? 'call window: over' : "Teams' other window: closed"}, ${o.end}`);
    if (!win.isDestroyed()) win.destroy();
    if (o.end === 'the page crashed') { callOver(); loadAgain(); } else void ended(); // crashed: the same process as Teams', nothing to ask
  });
  void open(o, { width, height });
  return page;
} });

// Hidden until it is known what it is: a call's has the join screen or the call in it from the start. With neither in 3 s it is a
// plain window of Teams' size and title, and a call's once one shows in it (look).
async function open(o: Own, size: { width: number; height: number }) {
  while (!o.kind && Date.now() - o.since < 3000 && !o.page.isDestroyed()) { await look(o); if (!o.kind) await sleep(50); }
  if (o.kind || o.page.isDestroyed()) return;
  o.kind = 'other';
  const { what } = await callUi(o.page).catch(() => null) ?? {};
  if (o.page.isDestroyed()) return;
  log(`Teams' other window: ${what || 'nothing in it yet'}`);
  o.win.setTitle(o.page.getTitle());
  o.page.on('page-title-updated', (_e, title) => { if (!o.win.isDestroyed()) o.win.setTitle(title); });
  o.win.setBounds(size);
  o.win.show();
}
function asCall(o: Own) {
  const trace = (what: string) => log(`call trace +${Date.now() - o.since} ms: ${what}`);
  o.kind = 'call';
  o.call = dress(o.win, o.page, { peers: o.main, joined: false, start: () => o.life.joinedAt, cut: () => ({ left: 0, top: 0 }), trace });
  o.win.show();
  o.call.show();
  shareSoon(o.win, trace);
}
async function look(o: Own) {
  if (o.busy || !own.has(o.page)) return;
  o.busy = true;
  try {
    const ui = await callUi(o.page).catch(() => null);
    if (!ui || !own.has(o.page)) return; // no answer: as it was
    if (o.kind !== 'call') { if (!ui.join && !ui.hangup) return; asCall(o); }
    const calls = await callStates(), was = o.life;
    if (!own.has(o.page) || o.call!.over) return;
    o.hangup = ui.hangup;
    o.life = life(was, { ...ui, calls, settled: settledNow() }, Date.now());
    if (!was.joinedAt && o.life.joinedAt) log(`call window: joined, ${Date.now() - o.since} ms after it was asked for`);
    if (!was.overAt !== !o.life.overAt) log(`call window: Teams' hang-up button ${o.life.overAt ? 'gone' : 'back'}, calls ${calls?.join() ?? '?'}`);
    callState(o.win, o.life.joinedAt, !!o.life.overAt);
    if (o.life.close) void leave(o, 'closed after 10 s with no call');
  } catch (e) { log('call window:', errorText(e)); } finally { o.busy = false; }
}
// Teams' own Leave first, waited for: a page closed before Teams has left kept the user in the meeting for the others (2026-12-18)
async function leave(o: Own, why: string) {
  if (o.end !== 'by Teams') return; // going already
  o.end = why;
  if (o.call) { o.call.over = true; callState(o.win, o.life.joinedAt, true); } // the pill goes at once
  if (!o.win.isDestroyed()) o.win.hide();
  if (o.hangup) await hangUp(o.page, true).catch(() => false);
  if (!o.page.isDestroyed()) o.page.close();
}
// The last call's window gone: what waited for its end runs once Teams has left the call, ~0.3 s later (tried 2026-12-29)
async function ended() {
  for (let i = 0; i < 10 && !ownCalls(); i++, await sleep(300)) if (!(await callStates())?.length) { if (!ownCalls()) callOver(); return; }
  if (!ownCalls()) log('call window: gone, and Teams still has a call');
}
// Quitting in a call: held till Teams has left it, a second at most (main.ts exits 3 s on whatever happens)
let held = false;
app.on('before-quit', e => {
  if (held || !own.size) return;
  held = true;
  e.preventDefault();
  void Promise.race([Promise.all([...own.values()].map(o => leave(o, 'the app quits'))), sleep(1000)]).then(() => app.quit());
});
