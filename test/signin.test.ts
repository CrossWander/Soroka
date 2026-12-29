// Teams asks to sign in again (src/signin.ts): Soroka first looks, unseen, whether Microsoft still knows the user — then a
// reload lets Teams in and nothing is said; the card only when Microsoft wants the user. Microsoft's pages made up.
import { beforeEach, expect, test, vi } from 'vitest';

const h = vi.hoisted(() => {
  class Win {
    ev: Record<string, (...a: any[]) => void> = {}; destroyed = false; visible = false; sent: unknown[] = [];
    web: Record<string, (...a: any[]) => void> = {};
    webContents = { on: (n: string, f: (...a: any[]) => void) => { this.web[n] = f; }, isLoadingMainFrame: () => false, send: (_c: string, s: unknown) => { this.sent.push(s); } };
    constructor(public opts: any) { h.wins.push(this); }
    on(n: string, f: (...a: any[]) => void) { this.ev[n] = f; return this; }
    loadURL() { return Promise.resolve(); } loadFile() {}
    show() { this.visible = true; } hide() { this.visible = false; } isVisible() { return this.visible; } focus() {} isDestroyed() { return this.destroyed; }
    close() { if (this.destroyed) return; this.destroyed = true; this.ev.closed?.(); }
    destroy() { this.close(); }
    at(url: string) { this.web['did-navigate']({}, url); }
  }
  const h = { queue: Promise.resolve() as Promise<unknown>, Win, wins: [] as Win[], cards: [] as Win[], reloads: 0, tray: 0, inUse: false, calling: false, logs: [] as string[], handlers: {} as Record<string, (...a: any[]) => unknown> };
  return h;
});
vi.mock('electron', () => ({ BrowserWindow: h.Win, session: { fromPartition: (p: string) => p } }));
vi.mock('../src/base', () => ({ log: (...a: unknown[]) => { h.logs.push(a.join(' ')); }, errorText: String, built: (n: string) => n, handle: (c: string, f: (...a: any[]) => unknown) => { h.handlers[c] = f; },
  serial: (f: () => Promise<unknown>) => (h.queue = h.queue.then(f)) }));
// Teams' start loaded, not the page's own address again: that may be a Teams link's, opened a second time
vi.mock('../src/teams', () => ({ TEAMS_URL: 'https://teams.example.test/' }));
vi.mock('../src/teamsWindow', () => ({ teamsPage: { loadURL: async (u: string) => { if (u === 'https://teams.example.test/') h.reloads++; throw Object.assign(new Error('ERR_ABORTED'), { code: 'ERR_ABORTED' }); } }, windowInUse: () => h.inUse }));
vi.mock('../src/pageLoad', () => ({ calling: async () => h.calling, whenFree: async (_who: string, load: () => void) => { load(); } }));
vi.mock('../src/tray', () => ({ refreshTray: () => { h.tray++; } }));
vi.mock('../src/toast', () => ({ cardWindow: () => { const w = new h.Win({ card: true }); h.wins.pop(); h.cards.push(w); return w; }, corner() {}, placeRing() {} }));
vi.mock('../src/session', () => ({ PLAIN: {} }));

const ACCOUNT = 'https://myaccount.microsoft.com/', LOGIN = 'https://login.microsoftonline.com/x';
let s: typeof import('../src/signin');
beforeEach(async () => { // Soroka started afresh, its Teams window closed
  vi.useFakeTimers({ now: new Date(2026, 11, 23, 10, 0) });
  vi.resetModules();
  Object.assign(h, { queue: Promise.resolve(), wins: [], cards: [], reloads: 0, tray: 0, inUse: false, calling: false, logs: [] });
  s = await import('../src/signin');
});
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const told = () => [h.cards.length, s.signInAsked]; // the card, the tray's «!»

test('Microsoft still knows the user: Teams loads again, nothing shown, nothing said', async () => {
  s.onSignIn('shown');
  expect([h.wins.length, h.wins[0].opts.show, h.wins[0].opts.webPreferences.session]).toEqual([1, false, 'persist:teams']);
  h.wins[0].at(ACCOUNT);
  h.wins[0].at(LOGIN); // passed through, no question asked
  await wait(300);
  h.wins[0].at(ACCOUNT);
  await wait(7_000);
  expect(h.reloads).toBe(0); // the account page may yet go to the sign-in
  await wait(2_000);
  expect([h.reloads, told(), h.wins[0].destroyed, h.wins[0].visible]).toEqual([1, [0, false], true, false]);
  s.onSignIn('gone');
  await wait(60_000);
  expect([h.reloads, told()]).toEqual([1, [0, false]]);
});
test('Microsoft wants the password: the card, as before, and its window opens only on the user\'s word', async () => {
  s.onSignIn('shown');
  h.wins[0].at(ACCOUNT);
  h.wins[0].at(LOGIN);
  await wait(9_000);
  expect(told()).toEqual([0, false]);
  await wait(2_000);
  expect([h.reloads, told(), h.wins.length, h.wins[0].destroyed, h.wins[0].visible]).toEqual([0, [1, true], 1, true, false]);
  h.handlers['signin:act']({ sender: h.cards[0].webContents }, 'go');
  h.wins[1].at(LOGIN);
  expect(h.wins[1].visible).toBe(true);
});
test('no answer from Microsoft at all: the card', async () => {
  s.onSignIn('shown');
  await wait(46_000);
  expect([h.reloads, told(), h.wins[0].destroyed]).toEqual([0, [1, true], true]);
});
// 2026-11-12: Teams asked again 0.2 s and 38 s after such a reload — no loop of them
test('asked again within the hour: the card at once; after it, looked at quietly again', async () => {
  s.onSignIn('shown');
  h.wins[0].at(ACCOUNT);
  await wait(9_000);
  expect(h.reloads).toBe(1);
  s.onSignIn('shown'); // the page loaded anew says so with no «gone» before
  await wait(0);
  expect([told(), h.wins.length]).toEqual([[1, true], 1]);
  s.onSignIn('gone');
  await wait(60 * 60_000);
  s.onSignIn('shown');
  expect(h.wins.length).toBe(2);
});
test('the Teams window in sight, or a call: never loaded again under the user, the card instead', async () => {
  h.inUse = true;
  s.onSignIn('shown');
  await wait(0);
  expect([told(), h.wins.length, h.reloads]).toEqual([[1, true], 0, 0]);
  s.onSignIn('gone');
  h.inUse = false;
  s.onSignIn('shown');
  h.wins[0].at(ACCOUNT);
  h.calling = true; // a call came meanwhile
  await wait(9_000);
  expect([told()[1], h.reloads]).toEqual([true, 0]);
});
test('Teams got in by itself meanwhile, or the user signs in: the quiet look says and does nothing', async () => {
  s.onSignIn('shown');
  h.wins[0].at(LOGIN);
  s.onSignIn('gone');
  await wait(60_000);
  expect([h.reloads, told()]).toEqual([0, [0, false]]);
  await wait(60 * 60_000);
  s.onSignIn('shown');
  s.onSignIn('click'); // Teams' own button
  const own = h.wins.at(-1)!;
  own.at(LOGIN);
  h.wins[1].at(LOGIN);
  await wait(12_000);
  expect([h.wins.length, own.visible, own.destroyed, h.reloads]).toEqual([3, true, false, 0]);
  own.at(ACCOUNT);
  await wait(9_000);
  expect([h.reloads, own.destroyed]).toEqual([1, true]);
});
// The page loaded anew during the look (the computer woken up) says «gone», then «shown»: a card left there told a user
// already signed in to sign in
test('the banner gone and back while Soroka looks: one look, no card, nothing left on the tray', async () => {
  s.onSignIn('shown');
  h.wins[0].at(ACCOUNT);
  await wait(2_000);
  s.onSignIn('gone');
  s.onSignIn('shown');
  await wait(0);
  expect([told(), h.wins.length]).toEqual([[0, false], 1]);
  await wait(8_000);
  s.onSignIn('gone'); // the load after it
  await wait(2 * 60 * 60_000);
  expect([h.reloads, told(), h.wins.length]).toEqual([1, [0, false], 1]);
});
test('Microsoft\'s window opened during the look and closed unsigned: the card and the «!»', async () => {
  s.onSignIn('shown');
  s.onSignIn('click');
  const own = h.wins[1];
  own.at(LOGIN);
  h.wins[0].at(LOGIN);
  await wait(11_000);
  expect(told()).toEqual([0, true]); // the «!»; no card over Microsoft's own window
  own.close();
  h.wins[2].at(LOGIN); // the same page once more, hidden: not signed in
  await wait(0);
  expect(told()).toEqual([1, true]);
});
test('Teams asks again while Microsoft\'s window is open, closed unsigned: the card and the «!»', async () => {
  s.onSignIn('click');
  h.wins[0].at(LOGIN);
  s.onSignIn('shown');
  await wait(0);
  expect([told(), h.wins.length]).toEqual([[0, true], 1]);
  h.wins[0].close();
  h.wins[1].at(LOGIN);
  await wait(0);
  expect(told()).toEqual([1, true]);
});
test('put away for an hour while Microsoft is open: closing that window does not bring the card back', async () => {
  h.inUse = true;
  s.onSignIn('shown');
  await wait(0);
  h.handlers['signin:act']({ sender: h.cards[0].webContents }, 'go');
  h.handlers['signin:act']({ sender: h.cards[0].webContents }, 'later');
  h.wins[0].close();
  await wait(0);
  expect(told()).toEqual([1, true]);
  await wait(60 * 60_000);
  expect(told()).toEqual([2, true]);
});
// Loaded past the queue, the page went from under a reply being sent
test('known: the load waits for Soroka\'s own work in the page; the window opened meanwhile: the card, no load', async () => {
  let sent = () => {};
  h.queue = new Promise<void>(r => { sent = r; });
  s.onSignIn('shown');
  h.wins[0].at(ACCOUNT);
  await wait(9_000);
  expect(h.reloads).toBe(0);
  h.inUse = true;
  sent();
  await wait(0);
  expect([h.reloads, told()]).toEqual([0, [1, true]]);
});
