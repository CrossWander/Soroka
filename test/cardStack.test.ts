// Soroka's cards (src/toast.ts): out of a shared screen, as the call window and its compact view; in their corner (the bottom
// right of a 1920×1040 work area, the column 392 px) wherever the compact view stands, the view over them.
import { expect, test, vi } from 'vitest';

const h = vi.hoisted(() => ({ made: [] as any[], on: {} as Record<string, (...a: any[]) => void>, quitting: false }));
vi.mock('electron', () => ({
  app: { isPackaged: false, getAppPath: () => '.' },
  screen: { getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 1920, height: 1040 } }) },
  BrowserWindow: class {
    protection: boolean[] = []; sent: any[] = []; until: unknown[] = []; closed = false; on_: Record<string, () => void> = {};
    webContents = { once: (_e: string, fn: () => void) => fn(), send: (c: string, p: unknown) => (c === 'toast:until' ? this.until : this.sent).push(p), isLoading: () => false };
    constructor(public opts: unknown) { h.made.push(this); }
    isDestroyed() { return this.closed; } isVisible() { return !this.closed; } getBounds() { return { height: 100 }; } setBounds() {} setAlwaysOnTop() {}
    setContentProtection(on: boolean) { this.protection.push(on); }
    loadFile() {} on(ev: string, fn: () => void) { this.on_[ev] = fn; }
    close() { this.closed = true; this.on_.closed?.(); }
  },
}));
vi.mock('../src/base', () => ({ built: (n: string) => n, handle: (ch: string, fn: any) => { h.on[ch] = fn; }, log() {}, errorText: String, settings: {}, APP_ICON: '', APP_ICON_URL: '', preload: '' }));
vi.mock('../src/i18n', () => ({ t: (k: string) => k }));
vi.mock('../src/signin', () => ({ signInCard: null }));
vi.mock('../src/handoff', () => ({ marksOf: () => [] }));
vi.mock('../src/main', () => ({ get quitting() { return h.quitting; } }));
vi.mock('../src/panel', () => ({ showDrafts() {} }));
vi.mock('../src/tray', () => ({ refreshTray() {} }));
const { cardUntil, cardWindow, confirmSend, corner, setMini, placeRing, toast, toastQueue, dropChannel, recent } = await import('../src/toast');

const settle = () => new Promise(r => setImmediate(r)); // the card closes once its message is over, a moment after the answer
// what an agent asks to send on its own waits for the click
test('confirmSend: a card with no end of its own; «Send», «Don\'t send», closed', async () => {
  const send = vi.fn(async () => 'gone');
  const card = () => { const sent = confirmSend('Олена', 'Так', send), win = h.made.at(-1); return { sent, view: win.sent[0] }; };
  const a = card();
  expect([a.view.life, a.view.full, a.view.actions]).toEqual([0, true, ['act.send', 'act.dontSend']]);
  h.on['toast:click']({}, 0);
  expect(await a.sent).toEqual({ sent: 'gone' });
  await settle();
  const b = card();
  h.on['toast:click']({}, 1);
  expect(await b.sent).toBeNull();
  const c = card();
  h.on['toast:hidden']();
  expect(await c.sent).toBeNull();
  expect(send).toHaveBeenCalledTimes(1);
});

// 2026-12-27: the animation of a message going is one for every card, so this one stays up for it too (sends: its first button)
test('confirmSend: «Send» leaves the card up till the message has gone, or failed; closed meanwhile, it still goes and the next card is left alone', async () => {
  const ask = () => { let end!: (e?: Error) => void; const sent = confirmSend('Олена', 'Так', () => new Promise<number>((ok, no) => { end = e => (e ? no(e) : ok(1)); }));
    const win = h.made.at(-1); h.on['toast:click']({}, 0); return { sent, win, end: (e?: Error) => end(e) }; };
  const a = ask();
  expect([a.win.sent[0].sends, a.win.closed]).toEqual([true, false]);
  a.end();
  expect(await a.sent).toEqual({ sent: 1 });
  await settle();
  expect(a.win.closed).toBe(true);
  const b = ask();
  b.end(new Error('no'));
  await expect(b.sent).rejects.toThrow('no');
  await settle();
  expect(b.win.closed).toBe(true);
  const c = ask();
  h.on['toast:hidden']();
  toast({ title: 'next', message: '' });
  const next = h.made.at(-1);
  c.end();
  expect(await c.sent).toEqual({ sent: 1 });
  await settle();
  expect(next.closed).toBe(false);
  h.on['toast:hidden']();
});
// Teams not loaded yet: the send waits for it, for the sign-in even, whose own card waited behind this one (review of 2026-12-27)
test('confirmSend: a send that takes over a minute lets the other cards come; it goes on, and its failure is still told', async () => {
  vi.useFakeTimers();
  let fail!: (e: Error) => void;
  const sent = confirmSend('Олена', 'Так', () => new Promise((_, no) => { fail = no; })), win = h.made.at(-1);
  h.on['toast:click']({}, 0); h.on['toast:click']({}, 0); // a second press changes nothing
  toast({ title: 'login', message: '' });
  vi.advanceTimersByTime(59_000);
  expect(win.closed).toBe(false);
  vi.advanceTimersByTime(2000);
  const next = h.made.at(-1);
  expect([win.closed, next.sent[0].title]).toEqual([true, 'login']);
  fail(new Error('no'));
  await expect(sent).rejects.toThrow('no');
  await vi.advanceTimersByTimeAsync(0);
  expect(next.closed).toBe(false);
  h.on['toast:hidden']();
  vi.useRealTimers();
});

test('cardWindow: out of a share and of screenshots', () => {
  const win = cardWindow() as any;
  expect(h.made).toContain(win);
  expect(win.protection).toEqual([true]);
});

// 2026-12-23 («уж лучше чтобы они открывались как обычно, только у свернутого звонка приоритет видимости выше чем у тостов»):
// the cards no longer stand on the compact view's top (dragged higher, they opened higher); the view covers them instead
const view = (visible: boolean, destroyed = false) => ({ isDestroyed: () => destroyed, isVisible: () => visible, moveTop: vi.fn() });
test('corner: the card at the bottom right, the compact view in the corner or not', () => {
  setMini(view(true) as any);
  const win = { setBounds: vi.fn() };
  corner(win as any, 200);
  setMini(null);
  corner(win as any, 200, 100);
  expect(win.setBounds.mock.calls.map(c => c[0])).toEqual([{ width: 392, height: 200, x: 1528, y: 840 }, { width: 392, height: 200, x: 1528, y: 740 }]);
});
test('placeRing: the compact view raised over the cards; hidden or closed, left alone', () => {
  const up = view(true), hidden = view(false), gone = view(true, true);
  for (const v of [up, hidden, gone]) { setMini(v as any); placeRing(); }
  setMini(null);
  placeRing();
  expect([up, hidden, gone].map(v => v.moveTop.mock.calls.length)).toEqual([1, 0, 0]);
});

// The user opened a channel in the active window: its cards that wait go, its card on screen closes, the next one comes
test('dropChannel: the channel in sight takes its cards away', () => {
  toast({ title: 'a', message: '', channel: 'C1' });
  const win = h.made.at(-1);
  toast({ title: 'b', message: '', channel: 'C1' });
  toast({ title: 'c', message: '', channel: 'C2' });
  toast({ title: 'd', message: '' });
  expect(dropChannel('C1')).toBe(2);
  expect(win.closed).toBe(true);
  expect(h.made.at(-1).sent.at(-1).title).toBe('c');
  expect(toastQueue.map(x => x.title)).toEqual(['d']);
  expect(h.made.at(-1).sent.at(-1).channel).toBeUndefined(); // the page gets no channel
});

// a meeting's reminder behind five cards was only counted («ще 1»), and so missed
test('a card that cannot wait: next after the one on screen, before all that wait, never only counted; two of them in their order', () => {
  for (let i = 0; i < 9; i++) h.on['toast:hidden'](); // what the tests before left
  const titles: string[] = [], hide = () => { titles.push(h.made.at(-1).sent[0].title); h.on['toast:hidden'](); };
  for (let i = 0; i <= 5; i++) toast({ title: `m${i}`, message: '' }); // one on screen, five wait
  toast({ title: 'm6', message: '' }); // the seventh is counted
  toast({ title: 'soon', message: '', first: true });
  toast({ title: 'soon too', message: '', first: true });
  expect(h.made.at(-1).sent[0].title).toBe('m0'); // the one on screen is not pushed away: the user may be answering in it
  for (let i = 0; i < 9; i++) hide();
  expect(titles).toEqual(['m0', 'soon', 'soon too', 'm1', 'm2', 'm3', 'm4', 'm5', 'toast.more']);
  expect(toastQueue).toEqual([]);
});

// Review of 2026-12-30: the tray's panel names a notification by its time, and two cards of the same millisecond had one
test('the recent ones: the newest first, each with a time of its own', () => {
  for (const title of ['a', 'b', 'c']) toast({ title, message: '' });
  expect(recent.slice(0, 3).map(r => r.title)).toEqual(['c', 'b', 'a']); expect(new Set(recent.map(r => r.at)).size).toBe(recent.length);
});

// 2026-12-31: an answer that goes by itself is shown for a minute first (takes.ts): the minute is the user's only while they can see the card
test('a card that counts down: told once when it is really on screen, and each time the mouse comes and leaves; its end goes to its page alone', () => {
  for (let i = 0; i < 9; i++) h.on['toast:hidden']();
  const did: unknown[] = [], page = () => h.made.at(-1);
  toast({ title: 'before', message: '' });
  toast({ title: 'In {left}', message: 'x', stay: true, first: true, until: null, channel: 'draft:7', up: () => { did.push('up'); cardUntil('draft:7', 5000); }, held: on => { did.push(on); }, gone: () => { did.push('gone'); } });
  h.on['toast:size']({}, 100); h.on['toast:hold']({});
  cardUntil('draft:7', 1);
  expect([did, page().until]).toEqual([[], []]); // it waits behind another card
  h.on['toast:hidden']();
  expect(page().sent[0]).toMatchObject({ title: 'In {left}', until: null, life: 0 });
  expect(page().sent[0]).not.toHaveProperty('up');
  expect(page().sent[0]).not.toHaveProperty('held');
  expect(did).toEqual([]); // its page is not drawn yet
  h.on['toast:size']({}, 100); h.on['toast:size']({}, 140);
  h.on['toast:hold']({}); h.on['toast:hold']({}, false);
  cardUntil('draft:8', 9); cardUntil('draft:7', null);
  expect([did, page().until]).toEqual([['up', true, false], [5000, null]]);
  expect(recent[0].title).toBe('In 1:00'); // in the tray's list nothing counts
  h.on['toast:hidden']();
  expect(did.at(-1)).toBe('gone');
});
test('Soroka quits with such a card up: the user did not stop it, the next start says what became of it', () => {
  const gone = vi.fn();
  toast({ title: 'In {left}', message: '', stay: true, until: null, gone });
  h.quitting = true;
  h.on['toast:hidden']();
  h.quitting = false;
  expect(gone).not.toHaveBeenCalled();
});
