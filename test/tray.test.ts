// What the tray icon's panel shows and does (src/tray.ts): the mode the cards really follow, the quiet hour, what cannot wait.
import { beforeEach, expect, test, vi } from 'vitest';

const h = vi.hoisted(() => ({ on: {} as Record<string, (e: unknown, ...a: any[]) => any>, sent: [] as any[], did: [] as string[], mode: 'notify', recent: [] as { at: number; title: string; click?: () => void }[], logs: [] as string[],
  quiet: { till: null as Date | null, hour: false }, state: { quietUntil: 0 }, signIn: false, hung: false, call: null as object | null, status: 'ready', fails: false, up: true,
  tray: {} as Record<string, (e: unknown, icon: unknown) => void>, asked: null as null | { icon: unknown; broken: () => void },
  note: (what: string) => (...a: unknown[]) => { h.did.push([what, ...a.filter(x => x !== undefined)].join(' ')); } }));
vi.mock('electron', () => ({ app: { quit() {} }, Menu: { buildFromTemplate: (x: { label: string }[]) => x.map(i => i.label) },
  Tray: class { setImage() {} setToolTip() {} setContextMenu() {} on(e: string, fn: never) { h.tray[e] = fn; } popUpContextMenu(m: string[]) { h.did.push(`menu ${m.join()}`); } isDestroyed() { return false; } } }));
vi.mock('../src/base', () => ({ log: (...a: unknown[]) => { h.logs.push(a.join(' ')); }, state: h.state, saveState() {}, settings: { quietFrom: '', quietTo: '' }, pending: () => [1, 2], image: () => ({}),
  handle: (c: string, fn: never) => { h.on[c] = fn; }, logged: (_w: string, fn: unknown) => fn }));
vi.mock('../src/i18n', () => ({ t: (k: string, v?: object) => (v ? `${k} ${Object.values(v).join()}` : k) }));
vi.mock('../src/signin', () => ({ get signInAsked() { return h.signIn; }, signIn: h.note('signIn') }));
vi.mock('../src/toast', () => ({ recent: h.recent }));
vi.mock('../src/summary', () => ({ showSummary: h.note('summary') }));
vi.mock('../src/watcher', () => ({ tick() {} }));
vi.mock('../src/network', () => ({ netShown: () => ({ kind: 'on' }) }));
vi.mock('../src/aiuse', () => ({ aiReady: () => true, mode: () => h.mode }));
vi.mock('../src/schedule', () => ({ quietState: () => h.quiet, hhmm: (d: Date) => d.toISOString().slice(11, 16) }));
vi.mock('../src/calls', () => ({ get callWin() { return h.call; }, othersOff: false, othersVideo: h.note('others') }));
vi.mock('../src/teamsWindow', () => ({ showTeams: h.note('open'), windowInUse: () => true, currentChat: async () => ({ id: 'c1', title: 'Каса' }), teamsHung: () => h.hung }));
vi.mock('../src/pageLoad', () => ({ get status() { return h.status; } }));
vi.mock('../src/panel', () => ({ showDrafts: h.note('drafts'), showSettings: h.note('settings') }));
vi.mock('../src/titleBar', () => ({ pushStrip() {}, ACTIONS: { refresh: h.note('refresh') } }));
vi.mock('../src/trayPanel', () => ({ openPanel: (icon: unknown, broken: () => void) => { h.asked = { icon, broken }; }, closePanel: h.note('close'), panelUp: () => h.up, sendPanel: (v: unknown) => { h.sent.push(v); } }));
vi.mock('../src/teamsStatus', () => ({ ownStatus: { availability: 'Busy', activity: 'Busy' }, readStatus: async () => { h.did.push('read'); }, pickStatus: async (s: string) => { if (h.fails) throw new Error('no'); h.did.push(`pick ${s}`); } }));
vi.mock('../src/presence', () => ({ pickedByHand: h.note('by hand') }));
vi.useFakeTimers();
const { startTray, refreshTray } = await import('../src/tray');
startTray();
const view = () => h.on['tray:get']!(null), act = (what: string) => h.on['tray:act']!(null, what);
beforeEach(() => { h.sent.length = h.did.length = h.logs.length = h.recent.length = 0; h.quiet = { till: null, hour: false }; h.state.quietUntil = 0; h.asked = null; h.signIn = h.hung = h.fails = false; h.call = null; h.status = 'ready'; h.up = true; });

// "suggest replies at once" picked, but only AIs with tools ready: the cards only notify (aiuse.ts mode), and so says the panel
test('the mode the cards follow, not the one picked; the replies waiting; a notification with nothing to open', () => {
  h.recent.push({ at: 5, title: 'R&D', click() {} }, { at: 4, title: 'Оновлення' });
  expect(view()).toMatchObject({ head: 'teams.ready', mode: 'mode.notify', count: 2, ready: true, status: { availability: 'Busy' }, alerts: [], recent: [{ at: 5, title: 'R&D', open: true }, { at: 4, open: false }] });
});
test('what cannot wait stands on top: the sign-in before a reload, the others\' video in a call', () => {
  const alerts = () => view().alerts.map((a: { act: string }) => a.act).join();
  h.hung = true; expect(alerts()).toBe('reload');
  h.signIn = true; h.call = {}; expect(alerts()).toBe('signIn,others');
});
// Review minor of 2026-12-05: the hour's look began only after Teams loaded, so a start stuck on a sign-in kept «до…» past the hour's end
test('the quiet hour\'s end shows a minute on, before Teams has loaded', async () => {
  const till = new Date('2026-12-30T12:48:00Z'); h.status = 'starting'; h.state.quietUntil = +till; h.quiet = { till, hour: true };
  await vi.advanceTimersByTimeAsync(60_000); expect(h.sent.at(-1)).toMatchObject({ mode: 'mode.notify', quiet: '12:48', ready: false });
  h.quiet = { till: null, hour: false };
  await vi.advanceTimersByTimeAsync(60_000); expect(h.sent.at(-1)).toMatchObject({ quiet: '' });
});
// Review of 2026-12-30: the tile, lit and «till 08:00» in the quiet hours, started an hour on a press instead of ending them
test('the quiet hours\' end is said beside the mode, not on the hour\'s tile; after the hour\'s own end too', () => {
  const till = new Date('2026-12-31T06:00:00Z');
  h.quiet = { till, hour: false }; expect(view()).toMatchObject({ mode: 'mode.notifytray.quietTill 06:00', quiet: '' });
  h.state.quietUntil = +new Date('2026-12-30T22:30:00Z'); h.quiet = { till, hour: true }; expect(view()).toMatchObject({ mode: 'mode.notifytray.quietTill 06:00', quiet: '22:30' });
});
test('a right click: the panel at the icon with what is known, the status read anew; the plain menu where no panel comes', async () => {
  h.tray['right-click']!(null, { x: 7 }); expect(h.asked!.icon).toEqual({ x: 7 });
  await vi.advanceTimersByTimeAsync(0); expect(h.did).toEqual(['read']); expect(h.sent).toHaveLength(1);
  h.asked!.broken(); expect(h.did.at(-1)).toBe('menu tray.open,tray.settings,tray.quit');
  h.status = 'login'; h.did.length = 0; h.tray['right-click']!(null, { x: 7 }); await vi.advanceTimersByTimeAsync(0); expect(h.did).toEqual([]);
});
test('the quiet hour is seen in the panel, which stays; a stale end of it starts none and logs nothing', async () => {
  await act('quiet'); expect(h.state.quietUntil).toBeGreaterThan(Date.now()); expect(h.did).toEqual([]);
  h.state.quietUntil = Date.now() - 1; h.logs.length = 0;
  await act('quietOff'); expect(h.state.quietUntil).toBe(0); expect(h.logs).toEqual([]);
});
test('a choice is done, then the panel goes; the summary is of the chat in sight', async () => {
  await act('drafts'); await act('summary'); await act('toString');
  expect(h.did).toEqual(['drafts true', 'close drafts', 'close summary', 'summary c1 Каса']);
});
test('a notification is found by its time, though newer ones came meanwhile', async () => {
  h.recent.push({ at: 9, title: 'new', click: h.note('new') }, { at: 5, title: 'old', click: h.note('old') });
  await h.on['tray:recent']!(null, 5); await h.on['tray:recent']!(null, 1);
  expect(h.did).toEqual(['old', 'close a notification', 'close a notification']);
});
test('a status picked: shown at once and asked again a moment later; Teams\' refusal gets to the panel', async () => {
  await h.on['tray:status']!(null, 'Away'); expect(h.sent).toHaveLength(1);
  await vi.advanceTimersByTimeAsync(2000); expect(h.did).toEqual(['pick Away', 'by hand', 'read']); expect(h.sent).toHaveLength(2);
  await h.on['tray:status']!(null, 'Root'); expect(h.did).toHaveLength(3);
  h.fails = true; await expect(h.on['tray:status']!(null, 'Busy')).rejects.toThrow('no'); expect(h.did).toHaveLength(3); // the schedule keeps its piece
});
test('nothing is sent to a panel that is not up', () => { h.up = false; refreshTray(); expect(h.sent).toEqual([]); });
