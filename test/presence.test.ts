// The status schedule's tries (src/presence.ts). Review minors of 2026-12-04: a Teams menu that moved, met in the quiet hours,
// was never said (the piece given up on, no try left to fail again); a page reloading when Soroka looked at the status
// spent the piece's three tries, so the one real failure after it had none left.
import { expect, test, vi } from 'vitest';

const h = vi.hoisted(() => ({
  piece: null as null | { key: string; status: string; end: Date }, quiet: false, logs: [] as string[], toasts: [] as { title: string }[],
  nudges: 0, state: { statusSet: [] as string[], statusWarned: '' },
  myStatus: async (): Promise<string> => 'Available', set: async (): Promise<void> => {},
}));
vi.mock('electron', () => ({ app: { getVersion: () => '1.0.0', whenReady: () => new Promise(() => {}) }, powerMonitor: { getSystemIdleState: () => 'idle', on() {} } }));
vi.mock('../src/base', () => ({ settings: { statusWindows: [], presenceDays: [0, 1, 2, 3, 4, 5, 6], presence: 'always' }, state: h.state, saveState() {}, serial: (fn: () => unknown) => fn(),
  log: (...a: unknown[]) => { h.logs.push(a.join(' ')); }, errorText: (e: Error) => e.message }));
vi.mock('../src/teamsWindow', () => ({ windowInUse: () => false, teamsWin: { isFocused: () => false } }));
vi.mock('../src/pageLoad', () => ({ status: 'ready' }));
vi.mock('../src/teams', () => ({ nudgePresence: async () => { h.nudges++; }, myStatus: () => h.myStatus(), setStatusUntil: () => h.set() }));
vi.mock('../src/schedule', () => ({ statusWindow: () => h.piece, autoStatus: () => true, statusWord: (s: string) => s, holdNudge: () => true,
  due: (p: { key: string }, _now: number, set: string[]) => !set.includes(p.key), slotEnd: (e: Date) => e, hhmm: () => '18:00' }));
vi.mock('../src/filters', () => ({ quiet: () => h.quiet }));
vi.mock('../src/toast', () => ({ toast: (x: { title: string }) => { h.toasts.push(x); } }));
vi.mock('../src/i18n', () => ({ t: (k: string) => k }));
vi.useFakeTimers();
const { pickedByHand } = await import('../src/presence');
const minutes = (n: number) => vi.advanceTimersByTimeAsync(n * 60_000);
const moved = () => Promise.reject(Object.assign(new Error('done not found in Teams'), { step: 'done' }));

test('a moved menu met in the quiet hours is said once they end', async () => {
  h.piece = { key: 'quiet', status: 'DoNotDisturb', end: new Date() };
  h.quiet = true; h.set = moved;
  await minutes(4);
  expect(h.toasts).toEqual([]);
  h.quiet = false;
  await minutes(1);
  expect(h.toasts.map(x => x.title)).toEqual(['toast.statusFailed']);
});

test('a page that cannot say the status spends no try', async () => {
  h.piece = { key: 'reload', status: 'Away', end: new Date() };
  h.logs.length = 0;
  h.myStatus = () => Promise.reject(new Error('Teams page not loaded yet'));
  await minutes(5);
  h.myStatus = async () => 'Available'; h.set = moved;
  await minutes(1);
  expect(h.logs.filter(l => l.includes('failed'))).toEqual(['status: Away failed (1/3): done not found in Teams']);
});

// Review of 2026-12-30: a status picked in the tray's panel (tray.ts) was set over by the schedule a minute later
test('a status picked by hand inside a piece: the schedule sets nothing there, and the user is kept available as at any other time', async () => {
  const sets: string[] = []; h.myStatus = async () => 'Available'; h.set = async () => { sets.push(h.piece!.key); };
  h.piece = { key: 'lunch', status: 'Away', end: new Date() };
  pickedByHand(); h.nudges = 0; await minutes(3); expect([sets, h.nudges]).toEqual([[], 3]);
  h.piece = { key: 'evening', status: 'Away', end: new Date() };
  await minutes(3); expect([sets, h.nudges]).toEqual([['evening'], 3]); // the next piece is the schedule's again
  pickedByHand(); await minutes(2); expect([sets, h.nudges]).toEqual([['evening'], 5]);
  h.piece = null; const before = [...h.state.statusSet]; pickedByHand(); expect(h.state.statusSet).toEqual(before);
});
