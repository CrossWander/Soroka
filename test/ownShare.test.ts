// The user's own share (src/ownShare.ts): when it begins and ends, the pause and the stop, where the controls stand. The page's scripts
// run here against a stand-in of Teams' client and of the captured stream; the frame and the windows are stand-ins too.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const h = vi.hoisted(() => ({ handlers: {} as Record<string, (...a: any[]) => any>, settings: { shareLook: 'tab' } as any, state: {} as any, logs: [] as string[], toasts: [] as any[], pushed: 0, callOn: 1, answers: true,
  call: null as any, track: null as any, did: [] as unknown[][], fails: '', deaf: false, rows: [] as any[], frames: [] as any[], wins: [] as any[], unseen: true, mini: null as any, mic: 0, point: { x: 0, y: 0 }, video: null as any }));
const AREA = { x: 0, y: 0, width: 1920, height: 1040 }, DISPLAY = { workArea: AREA };
vi.mock('electron', () => ({ screen: { getDisplayNearestPoint: () => DISPLAY, getDisplayMatching: () => DISPLAY, getCursorScreenPoint: () => h.point } }));
vi.mock('../src/base', () => ({ log: (...a: unknown[]) => { h.logs.push(a.join(' ')); }, errorText: (e: Error) => e.message, handle: (c: string, fn: () => unknown) => { h.handlers[c] = fn; }, built: (p: string) => p,
  settings: h.settings, state: h.state, saveState() {} }));
vi.mock('../src/i18n', () => ({ t: (k: string) => k }));
vi.mock('../src/callWindow', () => ({ oldPage: () => null }));
vi.mock('../src/calls', () => ({ callOn: () => h.callOn, callPage: {}, miniBounds: () => h.mini }));
vi.mock('../src/teamsCalls', () => ({ callPress: async () => { h.mic++; h.call.isMuted = !h.call.isMuted; } }));
vi.mock('../src/teamsWindow', () => ({ teamsPage: { isDestroyed: () => false } }));
vi.mock('../src/titleBar', () => ({ pushStrip: () => { h.pushed++; } }));
vi.mock('../src/toast', () => ({ setShareControls() {}, toast: (o: unknown) => { h.toasts.push(o); }, cardWindow: () => {
  const w = { sent: [] as any[], at: null as any, shape: null as any, dead: false, seen: false, webContents: { send: (_c: string, v: unknown) => { w.sent.push(v); } }, on() {}, setAlwaysOnTop() {}, async loadFile() {}, isDestroyed: () => w.dead,
    destroy() { w.dead = true; }, setBounds(b: any) { w.at = b; }, getBounds: () => w.at, setShape(s: any) { w.shape = s; }, isVisible: () => w.seen, showInactive() { w.seen = true; } };
  h.wins.push(w);
  return w;
} }));
vi.mock('../src/clearWindow', () => ({ unseen: () => h.unseen }));
vi.mock('../src/shareFrame', () => ({ shareFrame: (source: any, onPlace: (p: string) => void) => {
  const f = { source, onPlace, amber: false, dead: false, restored: 0, paused(on: boolean) { f.amber = on; }, display: () => DISPLAY, restore() { f.restored++; }, close() { f.dead = true; } };
  h.frames.push(f);
  return f;
} }));
vi.mock('../src/teams', () => ({ sleep: (ms: number) => new Promise(r => setTimeout(r, ms)), within: (p: Promise<unknown>, ms: number) => Promise.race([p, new Promise((_r, no) => setTimeout(no, ms, new Error('timeout')))]), run: async (fn: unknown, arg: any) => {
  if (!h.answers) throw new Error('no page');
  if (Array.isArray(arg)) { h.rows.push(arg[0]); return; } // drawRow
  const field = (o: any) => o.definitions[0].selectionSet.selections[0].name.value;
  const client = { query: async () => ({ data: { getAllCalls: h.call ? [structuredClone(h.call)] : [] } }), mutate: async ({ mutation, variables }: any) => {
    const what = field(mutation);
    h.did.push([what, variables.callId]);
    if (h.fails) return { errors: [{ message: h.fails }] };
    if (!h.deaf) Object.assign(h.call, what === 'stopSharing' ? { isScreenSharingOn: false } : { screenSharePauseState: what === 'pauseScreenShare' ? 'PAUSED' : 'LIVE' });
    return {};
  } };
  const make = (tag: string) => tag === 'video' ? (h.video = { videoWidth: 1920, videoHeight: 1080, paused: true, async play() { this.paused = false; }, pause() { this.paused = true; } })
    : { getContext: () => ({ drawImage() {} }), toDataURL() { return `data:${(this as any).width}x${(this as any).height}`; } };
  vi.stubGlobal('document', { querySelector: () => ({ __reactFiber$x: { memoizedProps: { value: { client } }, return: null } }), createElement: make });
  vi.stubGlobal('Event', class { constructor(public type: string) {} });
  const out = await (0, eval)(`(${fn})(${JSON.stringify(arg)})`);
  return out === undefined ? undefined : JSON.parse(JSON.stringify(out));
} }));
const { shareBegins, shareAct, sharing, sharingInMini, placeControls } = await import('../src/ownShare');

const SCREEN = { id: 'screen:1:0', display_id: '1' }, WINDOW = { id: 'window:42:0', display_id: '' };
const stream = () => { h.track = { readyState: 'live', stop() { this.readyState = 'ended'; }, dispatchEvent: (e: Event) => { h.did.push(['track', e.type]); } }; (window as any).__tbShare = { getVideoTracks: () => [h.track], getTracks: () => [h.track] }; };
const live = () => { stream(); h.call = { callId: 'c1', isMuted: false, isScreenSharingOn: true, screenSharePauseState: 'LIVE' }; };
const after = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const begun = async (source = SCREEN, name = 'Екран') => { shareBegins(source, name); live(); await after(300); };
const box = (more = {}) => ({ look: h.settings.shareLook, width: 340, height: 92, hit: { x: 240, y: 22, width: 100, height: 48 }, open: false, ...more });
const from = () => ({ sender: h.wins.at(-1).webContents });
beforeEach(() => {
  vi.useFakeTimers(); vi.stubGlobal('window', {});
  Object.assign(h, { pushed: 0, callOn: 1, answers: true, call: null, track: null, fails: '', deaf: false, unseen: true, mini: null, mic: 0, video: null });
  for (const list of [h.logs, h.toasts, h.did, h.rows, h.frames, h.wins]) list.length = 0;
  h.settings.shareLook = 'tab'; delete h.state.shareTabY; delete h.state.sharePanelAt;
});
afterEach(async () => { h.answers = true; h.call = null; if (h.track) h.track.readyState = 'ended'; await after(25_000); vi.useRealTimers(); });

test('it begins when Teams shares, not with the pick: the frame, the controls, the pill, the row', async () => {
  shareBegins(SCREEN, 'Екран');
  await after(600);
  expect([sharing(), h.frames.length, h.wins.length]).toEqual([null, 0, 0]);
  live(); await after(300);
  expect(sharing()).toEqual({ since: expect.any(Number), paused: false });
  expect([h.frames.length, h.wins.length, h.pushed]).toEqual([1, 1, 1]);
  await after(3000);
  expect(h.rows.at(-1)).toEqual({ time: '0:03', note: '', paused: false, label: 'sharing.short', name: 'Екран', stop: 'sharing.stop', other: { act: 'pause', label: 'sharing.pause' } });
  expect(h.logs).toEqual([expect.stringMatching(/^share: a screen, \d+ ms after the pick, pause LIVE$/)]);
});
test('Teams never begins it: 20 s, and nothing was shown', async () => {
  shareBegins(SCREEN, 'Екран');
  await after(21_000);
  expect([h.logs, h.frames, h.wins, h.rows]).toEqual([['share: not begun by Teams'], [], [], [null]]);
});
test("ended by Teams' own button, or the shared window closed: everything goes", async () => {
  for (const over of [() => { h.call.isScreenSharingOn = false; }, () => { h.track.readyState = 'ended'; }, () => { h.call = null; }]) {
    await begun(); over(); await after(3100);
    expect([sharing(), h.frames.at(-1).dead, h.wins.at(-1).dead, h.rows.at(-1), (window as any).__tbShare]).toEqual([null, true, true, null, undefined]);
  }
  expect(h.logs.at(-1)).toBe('share: over after 3 s');
});
test('one look that sees no share is not the end of it (the call on hold, Teams busy); the capture ended is, at once', async () => {
  await begun(); h.call.isScreenSharingOn = false; await after(2000); h.call.isScreenSharingOn = true; await after(3000);
  expect([!!sharing(), h.frames[0].dead]).toEqual([true, false]);
  h.track.readyState = 'ended'; await after(1100);
  expect([sharing(), h.frames[0].dead]).toEqual([null, true]);
});
test('the page does not answer: the frame stays while the call does', async () => {
  await begun(); h.answers = false; await after(5000);
  expect(h.frames[0].dead).toBe(false);
  h.callOn = 0; await after(3100);
  expect([h.frames[0].dead, sharing()]).toEqual([true, null]);
});
test('a pause and back: Teams is told, all of it turns amber, the picture stands', async () => {
  await begun(); await after(1000);
  await Promise.all([shareAct('pause'), after(1000)]);
  expect([h.did, sharing()!.paused, h.frames[0].amber, h.wins[0].sent.at(-1).paused, h.rows.at(-1).other.label, h.video.paused]).toEqual([[['pauseScreenShare', 'c1']], true, true, true, 'sharing.resume', true]);
  await Promise.all([shareAct('pause'), after(1000)]);
  expect([h.did.at(-1), sharing()!.paused, h.frames[0].amber, h.video.paused]).toEqual([['resumeScreenShare', 'c1'], false, false, false]);
  expect([h.logs.at(-2), h.logs.at(-1)]).toEqual([expect.stringMatching(/^share: pause, \d+ ms$/), expect.stringMatching(/^share: resume, \d+ ms$/)]);
});
test('a pause Teams does not take is said, with no words of its answer in the log', async () => {
  await begun(); h.deaf = true; h.fails = '$callId got invalid value "19:secret"; no';
  await Promise.all([shareAct('pause'), after(4000)]);
  expect([h.toasts[0].title, sharing()!.paused]).toEqual(['sharing.noPause', false]);
  expect(h.logs.at(-1)).toMatch(/^share: pause not done by Teams/);
  expect(h.logs.join()).not.toContain('secret');
});
test('Teams cannot pause: no button for it', async () => {
  shareBegins(SCREEN, 'Екран'); live(); h.call.screenSharePauseState = 'UNSUPPORTED'; await after(1500);
  expect([h.wins[0].sent.at(-1).canPause, h.rows.at(-1).other]).toEqual([false, null]);
});
test('the stop: by Teams; not taken, the capture itself is ended, as a browser would', async () => {
  await begun();
  await Promise.all([shareAct('stop'), after(1000)]);
  expect([h.did, sharing()]).toEqual([[['stopSharing', 'c1']], null]);
  await begun(); h.did.length = 0; h.deaf = true;
  await Promise.all([shareAct('stop'), after(4000)]);
  expect([h.did, h.track.readyState, sharing()]).toEqual([[['stopSharing', 'c1'], ['track', 'ended']], 'ended', null]);
});
test('neither Teams nor the page takes the stop: said, for the viewers still see it', async () => {
  await begun(); h.answers = false;
  await Promise.all([shareAct('stop'), after(9000)]);
  expect([h.toasts.map(o => o.title), h.frames[0].dead]).toEqual([['sharing.noStop'], false]);
});
test('the microphone by the call, and the way back to a minimized window', async () => {
  await begun(WINDOW, 'Звіт'); h.frames[0].onPlace('shown'); h.frames[0].onPlace('minimized');
  expect([h.wins[0].sent.at(-1).gone, h.rows.at(-1).note, h.rows.at(-1).other.act]).toEqual([true, 'sharing.gone', 'show']);
  await shareAct('show'); expect(h.frames[0].restored).toBe(1);
  h.frames[0].onPlace('shown'); expect(h.wins[0].sent.at(-1).gone).toBe(false);
  await Promise.all([shareAct('mic'), after(500)]);
  expect([h.mic, h.wins[0].sent.at(-1).mic]).toEqual([1, false]);
});
test('a word that is no action of these does nothing: any script of the page can say one', async () => {
  await begun(); await shareAct('leave'); await shareAct('constructor');
  expect(h.did).toEqual([]);
});
test('another one is picked: the old frame and controls go, one row all along', async () => {
  await begun(); await after(1000);
  shareBegins(WINDOW, 'Звіт'); live(); await after(300);
  expect([h.frames.map(f => f.dead), h.wins.map(w => w.dead), h.frames[1].source, h.rows.includes(null)]).toEqual([[true, false], [true, false], WINDOW, false]);
});
test('another one is picked and never begins: nothing is left of the first', async () => {
  await begun(); await after(1000); h.call.isScreenSharingOn = false;
  shareBegins(WINDOW, 'Звіт'); await after(21_000);
  expect([sharing(), h.frames.map(f => f.dead), h.wins.map(w => w.dead), h.rows.at(-1), h.logs.at(-1)]).toEqual([null, [true], [true], null, 'share: not begun by Teams']);
});
test('the picture is taken only while it is in sight: the controls open, or the compact view asking', async () => {
  await begun(); await after(2000);
  expect(h.wins[0].sent.at(-1).pic).toBe('');
  h.handlers['sharing:box'](from(), box({ open: true })); await after(1100);
  expect(h.wins[0].sent.at(-1).pic).toBe('data:200x113');
  h.handlers['sharing:box'](from(), box()); await after(1100);
  expect(sharingInMini()).toMatchObject({ name: 'Екран', canPause: true });
  h.settings.shareLook = 'card'; await after(1100);
  expect(sharingInMini()!.pic).toBe('data:564x317');
});
test('the controls: cut to what is on screen, at the right edge; the panel at the bottom right, above the compact view', async () => {
  await begun(); const w = h.wins[0];
  h.handlers['sharing:box'](from(), box());
  expect([w.at, w.shape, w.seen]).toEqual([{ width: 340, height: 92, x: 1580, y: 208 }, [box().hit], true]);
  h.settings.shareLook = 'panel'; h.handlers['sharing:box'](from(), box({ height: 110 }));
  expect([w.at.x, w.at.y]).toEqual([1580, 930]);
  h.mini = { x: 1540, y: 900, width: 380, height: 140 }; placeControls();
  expect(w.at.y).toBe(790);
});
test('dragged: the tab up and down alone, the panel anywhere, both kept', async () => {
  await begun(); const w = h.wins[0], drag = h.handlers['sharing:drag'];
  h.handlers['sharing:box'](from(), box());
  h.point = { x: 1800, y: 250 }; drag(from(), 'start'); h.point = { x: 900, y: 500 }; drag(from(), 'move'); drag(from(), 'end');
  expect([w.at.x, w.at.y, h.state.shareTabY]).toEqual([1580, 458, 458]);
  h.settings.shareLook = 'panel'; h.handlers['sharing:box'](from(), box());
  h.point = { x: w.at.x + 10, y: w.at.y + 10 }; drag(from(), 'start'); h.point = { x: 110, y: 5000 }; drag(from(), 'end');
  expect([w.at.x, w.at.y, h.state.sharePanelAt]).toEqual([100, 948, { x: 100, y: 948 }]);
});
test('Windows would show the controls to the viewers: none, the frame and the row stay', async () => {
  h.unseen = false; await begun(); h.handlers['sharing:box'](from(), box());
  expect([h.wins[0].dead, h.frames[0].dead, h.logs.at(-1)]).toEqual([true, false, 'share: no controls: Windows would show them to the viewers']);
  await after(1100); expect(h.rows.at(-1)).not.toBeNull();
});
test('Windows stops leaving the controls out in the middle of a share: gone at the next look', async () => {
  await begun(); h.handlers['sharing:box'](from(), box()); await after(2000);
  expect(h.wins[0].dead).toBe(false);
  h.unseen = false; await after(1100);
  expect([h.wins[0].dead, h.frames[0].dead, !!sharing()]).toEqual([true, false, true]);
});
