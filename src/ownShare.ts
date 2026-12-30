// The user's own share of a screen or a window in a call, as the user sees it: the red frame around it (shareFrame.ts), the controls at the
// screen's edge (web/sharing, their look by settings.shareLook), a row with the picture under the chats (shareRow.ts), the red pill in the
// title bar and a line in the call's compact view. It begins with the pick in Soroka's picker (calls.ts) and lives by what Teams says of its
// calls, each second. The frame and the controls are never in the share: each is closed if Windows does not leave it out of a capture.
import { screen, type BrowserWindow } from 'electron';
import { log, errorText, handle, built, settings, state, saveState } from './base';
import { t } from './i18n';
import { run, sleep, within } from './teams';
import { operation, withServices, wordless } from './teamsClient';
import { oldPage } from './callWindow';
import { callOn, callPage, miniBounds } from './calls';
import { callPress } from './teamsCalls';
import { teamsPage } from './teamsWindow';
import { pushStrip } from './titleBar';
import { cardWindow, setShareControls, toast } from './toast';
import { shareFrame, type Frame } from './shareFrame';
import { unseen } from './clearWindow';
import { SHARE_ACT, drawRow, type Row } from './shareRow';
import type { SharingAct, SharingBox, SharingView } from './shared/windows';

type Source = { id: string; display_id: string };
const CALLS = operation('query', 'TbShare', 'getAllCalls', {}, ['id', 'callId', 'state', 'isMuted', 'isScreenSharingOn', 'screenSharePauseState']);
const command = (name: string, field: string) => operation('mutation', name, name, { callId: 'ID!' }, ['id', field]);
const COMMANDS = { pause: command('pauseScreenShare', 'screenSharePauseState'), resume: command('resumeScreenShare', 'screenSharePauseState'), stop: command('stopSharing', 'isScreenSharingOn') };

// ---------- in Teams' page, the one with the call ----------
type Said = { on: boolean; ended: boolean; callId: string; mic: boolean | null; pause: string; pic: string };
// Whether the user shares: by Teams' calls, and never once the captured track has ended; Teams not answering, by the track alone. begun: the
// share is on; the picture then plays unseen, so that it stands on a pause where the viewers' does. width: of the one wanted, 0: none
const ask = async ({ query, begun, width }: { query: unknown; begun: boolean; width: number }, { client }: { client?: any }): Promise<Said> => {
  const w = window as any, stream = w.__tbShare as MediaStream | undefined, track = stream?.getVideoTracks()[0];
  let call: any, told = false, pic = '';
  try { call = (await client.query({ query, fetchPolicy: 'no-cache' })).data.getAllCalls.find((c: any) => c.isScreenSharingOn); told = true; } catch { /* the track tells */ }
  const on = track?.readyState !== 'ended' && (told ? !!call : track?.readyState === 'live'), pause = String(call?.screenSharePauseState ?? '');
  if (on && stream && begun) {
    const v: HTMLVideoElement = w.__tbShareSeen ??= Object.assign(document.createElement('video'), { muted: true });
    if (v.srcObject !== stream) v.srcObject = stream;
    if (pause.startsWith('PAUSE')) v.pause(); else if (v.paused) await Promise.race([v.play().catch(() => {}), new Promise(r => setTimeout(r, 500))]);
    if (width && v.videoWidth) {
      const c = document.createElement('canvas');
      c.width = Math.min(width, v.videoWidth); c.height = Math.round(c.width * v.videoHeight / v.videoWidth);
      c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height);
      pic = c.toDataURL('image/jpeg', 0.75);
    }
  }
  return { on, ended: track?.readyState === 'ended', callId: call?.callId ?? '', mic: call ? !call.isMuted : null, pause, pic };
};
const tell = async ({ mutation, callId }: { mutation: unknown; callId: string }, { client }: { client?: any }) => {
  const r = await client.mutate({ mutation, variables: { callId } });
  if (r?.errors?.length) throw new Error(r.errors[0].message);
};
// The end of a capture as a browser's own «stop» makes it: nothing goes to the viewers from here on, and Teams hears of it
const cut = () => { for (const track of (window as any).__tbShare?.getTracks() ?? []) { track.stop(); track.dispatchEvent(new Event('ended')); } };
const forget = () => { const w = window as any; if (w.__tbShareSeen) w.__tbShareSeen.srcObject = null; delete w.__tbShareSeen; delete w.__tbShare; };

// ---------- the share going on ----------
type Own = { source: Source; name: string; at: number; since: number; said: Said; missed: number; gone: boolean; pic: string; asked: number; frame: Frame | null; timer?: NodeJS.Timeout; busy: boolean };
let own: Own | null = null; // since: when Teams began it, 0 till then; missed: looks in a row that saw no share; asked: when the picture was last wanted by the compact view
const page = () => oldPage() ?? teamsPage;
const paused = (o: Own) => o.said.pause.startsWith('PAUSE');
const canPause = (o: Own) => !!o.said.pause && o.said.pause !== 'UNSUPPORTED';
export const sharing = () => (own?.since ? { since: own.since, paused: paused(own) } : null); // the pill (titleBar.ts)
const view = (o: Own | null): SharingView | null => (o?.since ? { look: settings.shareLook as SharingView['look'], since: o.since, paused: paused(o), canPause: canPause(o), gone: o.gone, mic: o.said.mic, name: o.name, pic: o.pic } : null);
export function sharingInMini() { if (own) own.asked = Date.now(); return view(own); } // the call's compact view, each second (calls.ts)

// Picked in Soroka's picker: Teams takes a moment to begin (20 s at most), or a share going on is changed for this one
export function shareBegins(source: Source, name: string) {
  end('');
  const mine: Own = own = { source, name, at: Date.now(), since: 0, said: { on: false, ended: false, callId: '', mic: null, pause: '', pic: '' }, missed: 0, gone: false, pic: '', asked: 0, frame: null, busy: false };
  const step = async () => {
    await look(mine).catch(e => log('share:', errorText(e)));
    if (own === mine) mine.timer = setTimeout(step, mine.since ? 1000 : 250);
  };
  void step();
}
async function look(mine: Own) {
  if (mine.busy) return;
  mine.busy = true;
  try {
    const width = !open && Date.now() - mine.asked > 3000 ? 0 : settings.shareLook === 'card' ? 564 : 200;
    const said: Said | null = await within(run(withServices(ask), { query: CALLS, begun: !!mine.since, width }, page()), 3000, 'the share').catch(() => null);
    if (own !== mine) return;
    if (!said?.on) {
      // the capture ended, or three looks in a row: one alone may be a call put on hold, or Teams busy with another one. No answer: a page that
      // hangs may still share, till its call is gone
      if (!mine.since) { if (Date.now() - mine.at > 20_000) end('not begun by Teams'); } else if (said?.ended || ((said || !callOn()) && ++mine.missed > 2)) end('over');
      return;
    }
    mine.missed = 0;
    const was = JSON.stringify(sharing());
    mine.said = said;
    if (said.pic) mine.pic = said.pic;
    if (!mine.since) begin(mine);
    if (own !== mine) return;
    mine.frame?.paused(paused(mine));
    if (was !== JSON.stringify(sharing())) pushStrip();
    show(mine);
  } finally { mine.busy = false; }
}
function begin(mine: Own) {
  mine.since = Date.now();
  log(`share: ${mine.source.id.startsWith('window:') ? 'a window' : 'a screen'}, ${mine.since - mine.at} ms after the pick, pause ${mine.said.pause || 'not there'}`);
  mine.frame = shareFrame(mine.source, place => {
    if (mine.gone === (place === 'minimized')) return;
    mine.gone = !mine.gone;
    log(`share: its window ${mine.gone ? 'minimized' : 'back'}`);
    show(mine);
  });
  openControls();
}
const clock = (since: number) => {
  const s = Math.max(0, Math.floor((Date.now() - since) / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, two = (x: number) => String(x).padStart(2, '0');
  return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
};
const row = (o: Own): Row => ({ time: clock(o.since), note: o.gone ? t('sharing.gone') : paused(o) ? t('sharing.isPaused') : '', paused: paused(o), label: t('sharing.short'), name: o.name, stop: t('sharing.stop'),
  other: o.gone ? { act: 'show', label: t('sharing.show') } : canPause(o) ? { act: 'pause', label: t(paused(o) ? 'sharing.resume' : 'sharing.pause') } : null });
// ponytail: no row in a call of the old way, whose stream is in a page of its own (that way is to be deleted)
const drawn = (r: Row | null) => { if (!oldPage() && teamsPage && !teamsPage.isDestroyed()) void run(drawRow, [r, SHARE_ACT], teamsPage).catch(() => {}); }; // loading: the next look draws it
function show(mine: Own) {
  if (own !== mine || !mine.since) return;
  if (kept()) controls!.webContents.send('sharing', view(mine));
  drawn(row(mine));
}
function end(why: string) { // '': another one takes its place, its stream in the page already
  const mine = own;
  if (!mine) return;
  own = null;
  clearTimeout(mine.timer);
  mine.frame?.close();
  closeControls();
  if (!why) return;
  log(`share: ${why}${mine.since ? ` after ${Math.round((Date.now() - mine.since) / 1000)} s` : ''}`);
  // one that never began may have taken the place of another
  drawn(null);
  void run(forget, null, page()).catch(() => {});
  pushStrip();
}

// ---------- what the user presses: in the controls, the row, the compact view ----------
const ACTS: string[] = ['pause', 'stop', 'show', 'mic'] satisfies SharingAct[]; // any script of Teams' page can call the row's binding: only these
export async function shareAct(what: string) {
  const mine = own;
  if (!mine?.since || !ACTS.includes(what)) return;
  if (what === 'show') return mine.frame?.restore();
  if (what === 'mic') { if (callPage) await callPress(callPage, 'mic'); await sleep(200); return look(mine); }
  const was = paused(mine), kind = what === 'stop' ? 'stop' : was ? 'resume' : 'pause', t0 = Date.now();
  const failed: string = await within(run(withServices(tell), { mutation: COMMANDS[kind], callId: mine.said.callId }, page()), 3000, `the ${kind}`).then(() => '', errorText);
  const done = () => own !== mine || (kind !== 'stop' && paused(mine) !== was);
  for (let i = 0; i < 12 && !done(); i++) { await look(mine); if (!done()) await sleep(200); }
  if (done()) return log(`share: ${kind}, ${Date.now() - t0} ms`);
  log(`share: ${kind} not done by Teams (${wordless(failed) || 'no reason given'})`);
  if (kind === 'stop' && await within(run(cut, null, page()), 3000, 'the stop').then(() => true, () => false)) return look(mine);
  toast({ title: t(({ pause: 'sharing.noPause', resume: 'sharing.noResume', stop: 'sharing.noStop' } as const)[kind]), message: t('sharing.inTeams'), long: true, tone: 'error' });
}
export const rowAct = (what: string) => void shareAct(what).catch(e => log('share:', errorText(e)));

// ---------- the controls ----------
// open: their picture is in sight; box: what their page asks for; grip: where the pointer holds them
let controls: BrowserWindow | null = null, open = false, box: SharingBox | null = null, grip: Electron.Point | null = null;
function openControls() {
  const win = controls = cardWindow({ width: 360, height: 300, title: t('sharing.title') });
  win.setAlwaysOnTop(true, 'screen-saver'); // over a slide show too
  setShareControls(win);
  win.on('closed', () => { if (controls === win) closeControls(); }); // the app quits
  void win.loadFile(built('sharing'));
}
// The controls there, and still kept out of a capture: Windows is asked at each look, else they would be seen to the end of the share
function kept() {
  if (!controls || controls.isDestroyed()) return false;
  if (!controls.isVisible() || unseen(controls)) return true;
  log('share: no controls: Windows would show them to the viewers');
  closeControls();
  return false;
}
function closeControls() {
  const win = controls;
  controls = box = grip = null; open = false;
  setShareControls(null);
  if (win && !win.isDestroyed()) win.destroy();
}
const inside = (at: number, size: number, from: number, all: number) => Math.round(Math.max(from, Math.min(at, from + all - size)));
// The tab at the right edge of the shared screen, or of the window's. The panel where the user left it, the first time at the bottom right,
// above the call's compact view if that stands there
function home({ width, height }: Electron.Size): Electron.Rectangle {
  const here = own!.frame!.display().workArea, at = state.sharePanelAt;
  if (settings.shareLook !== 'panel') return { width, height, x: here.x + here.width - width, y: inside(here.y + (state.shareTabY ?? here.height * 0.2), height, here.y, here.height) };
  if (at) { const wa = screen.getDisplayNearestPoint(at).workArea; return { width, height, x: inside(at.x, width, wa.x, wa.width), y: inside(at.y, height, wa.y, wa.height) }; }
  const x = here.x + here.width - width, y = here.y + here.height - height, mini = miniBounds();
  const under = mini && mini.x < x + width && mini.x + mini.width > x && mini.y < y + height && mini.y + mini.height > y;
  return { width, height, x, y: under ? Math.max(here.y, mini.y - height) : y };
}
export const placeControls = () => { if (controls && box && own?.frame && !grip) controls.setBounds(home(box)); }; // the compact view came or went (calls.ts)
handle('sharing:get', () => view(own));
handle('sharing:act', (_e, what) => shareAct(String(what)));
// The page's size, always that of its open look, and the part of it on screen (hit): the window is cut to it and takes the mouse only there.
// Not made larger as it opens: a window growing to the left shows its old picture in the wrong place for a frame
handle('sharing:box', (e, next: SharingBox) => {
  if (!controls || e.sender !== controls.webContents || !own?.frame) return;
  const same = box?.width === next.width && box.height === next.height && box.look === next.look;
  box = next; open = next.open;
  if (!same) controls.setBounds(home(next));
  if (process.platform !== 'darwin') controls.setShape([next.hit]); // macOS has none: the whole window takes the mouse there
  if (!controls.isVisible()) controls.showInactive();
  kept();
});
// Dragged by the page (a drag area of a window takes no press): to where Windows says the pointer is
handle('sharing:drag', (e, what) => {
  if (!controls || e.sender !== controls.webContents) return;
  const b = controls.getBounds(), p = screen.getCursorScreenPoint(), panel = settings.shareLook === 'panel';
  if (what === 'start') { grip = { x: p.x - b.x, y: p.y - b.y }; return; }
  if (!grip) return;
  const wa = (panel ? screen.getDisplayNearestPoint(p) : screen.getDisplayMatching(b)).workArea;
  const at = { width: b.width, height: b.height, x: panel ? inside(p.x - grip.x, b.width, wa.x, wa.width) : b.x, y: inside(p.y - grip.y, b.height, wa.y, wa.height) };
  controls.setBounds(at);
  if (what !== 'end') return;
  grip = null;
  if (panel) state.sharePanelAt = { x: at.x, y: at.y }; else state.shareTabY = at.y - wa.y;
  saveState();
});
