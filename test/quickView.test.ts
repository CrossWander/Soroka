// The quick view (quickView.ts): an answer that comes after the view went, or a click from a page fading out, must not set
// the chat Teams opens — the window's next focus would pull the user off the chat they are in (review of 9ccd090).
import { expect, test, vi } from 'vitest';

const h = vi.hoisted(() => ({ handlers: {} as Record<string, (...a: any[]) => any>, targets: [] as string[][], chats: undefined as undefined | Promise<unknown>,
  measure: null as unknown, shot: { empty: false }, shots: [] as { rect: unknown; opts: unknown }[], width: 1416, views: [] as { bg: string[]; sent: string[] }[], gone: [] as (() => void)[] }));
vi.mock('electron', () => {
  class WebContentsView {
    bg: string[] = []; sent: string[] = [];
    webContents = { loadFile: async () => {}, on() {}, send: (c: string) => { this.sent.push(c); }, focus() {}, close() {}, isDestroyed: () => false };
    constructor() { h.views.push(this); }
    setBackgroundColor(c: string) { this.bg.push(c); } setBounds() {}
  }
  return { WebContentsView, systemPreferences: { getAnimationSettings: () => ({ prefersReducedMotion: true }) } };
});
vi.mock('../src/base', () => ({ built: () => '', log() {}, errorText: String, preload: '', handle: (c: string, fn: (...a: any[]) => any) => { h.handlers[c] = fn; } }));
vi.mock('../src/store', () => ({ chats: () => h.chats, latest: async () => [] }));
vi.mock('../src/quickData', () => ({ toQuickChats: (c: unknown[]) => c, toQuickMsgs: (m: unknown[]) => m, pickOpen: (c: { id: string }[]) => c[0]?.id ?? '' }));
vi.mock('../src/teamsWindow', () => ({ teamsPage: { focus() {}, executeJavaScript: async () => h.measure,
  capturePage: async (rect: unknown, opts: unknown) => { h.shots.push({ rect, opts }); return { isEmpty: () => h.shot.empty, toDataURL: () => 'data:image/png;base64,UkFJTA==' }; } }, openWhenLoaded: (id: string, title: string) => { h.targets.push([id, title]); },
  teamsView: { getBounds: () => ({ width: h.width }) },
  teamsWin: { contentView: { addChildView() {}, removeChildView() {} }, isVisible: () => false, isFocused: () => false, isDestroyed: () => false } }));
vi.mock('../src/panel', () => ({ layout() {}, panelBg: () => '', panelTab: null }));
vi.mock('../src/titleBar', () => ({ hotkey() {}, pushStrip() {}, quickGone: (then: () => void) => { h.gone.push(then); } }));
const qv = await import('../src/quickView');

test("an answer after the view went, or a click from a page going, sets no chat for Teams", async () => {
  let give!: (v: unknown) => void;
  h.chats = new Promise(r => { give = r; });
  qv.openQuick('');
  const sender = qv.quickPage();
  const asked = h.handlers['quick:get']({ sender }); // the store's read in the call page takes a while
  qv.closeQuick('Teams ready'); // the load finished first
  give([{ id: 'P', title: 'Тема' }]);
  await asked;
  await h.handlers['quick:pick']({ sender }, 'Q', 'Інша'); // a row clicked while it fades
  expect(h.targets).toEqual([]);
  qv.openQuick('');
  await h.handlers['quick:pick']({ sender: qv.quickPage() }, 'Q', 'Інша'); // the live view's click counts
  expect(h.targets).toEqual([['Q', 'Інша']]);
  qv.closeQuick('hidden');
});

// 2026-12-18 («слева же панель меняется от настроек», «разве не можешь читать шрифты тимса и прочее?»): the rail is the
// user's own Teams' (their apps, their order) as a picture, the list's width theirs, and the fonts, sizes and colours read
// from Teams' own page; nothing taken: an empty rail and the measured defaults, no made-up icons
test("the view gets Teams' own rail, list width and look, taken with the page kept hidden", async () => {
  h.chats = Promise.resolve([{ id: 'P', title: 'Тема' }]);
  qv.openQuick('');
  expect((await h.handlers['quick:get']({ sender: qv.quickPage() })).look).toBeUndefined(); // none taken yet
  h.measure = { left: 0, right: 68, top: 48, bottom: 900, list: 336, vars: { '--bub': 'rgb(41, 41, 41)', '--msg-weight': '400' } };
  await qv.keepLook();
  expect(h.shots[0]).toMatchObject({ rect: { x: 0, y: 48, width: 68, height: 852 }, opts: { stayHidden: true } }); // the page not shown: no chat read
  expect((await h.handlers['quick:get']({ sender: qv.quickPage() })).look)
    .toEqual({ rail: 'data:image/png;base64,UkFJTA==', width: 68, list: 336, vars: { '--bub': 'rgb(41, 41, 41)', '--msg-weight': '400' } });
  // the next load: the rail not drawn, a width past any list's, the bubble not on screen — what was read before stays
  h.shot.empty = true; h.measure = { left: 0, right: 68, top: 48, bottom: 900, list: 9999, vars: { '--chat': 'rgb(31, 31, 31)' } };
  await qv.keepLook();
  expect((await h.handlers['quick:get']({ sender: qv.quickPage() })).look)
    .toEqual({ rail: 'data:image/png;base64,UkFJTA==', width: 68, list: 336, vars: { '--bub': 'rgb(41, 41, 41)', '--msg-weight': '400', '--chat': 'rgb(31, 31, 31)' } });
  qv.closeQuick('hidden');
});

// 2026-12-18, recorded: the view faded into an empty window — its own background and its page's stay when the page goes
// clear — and Teams came in one jump after it
test('the view goes clear and blurs out only once Teams is up under it', () => {
  qv.openQuick('');
  const v = h.views.at(-1)!;
  qv.closeQuick('Teams ready');
  expect(v.sent).toEqual([]); // Teams' page not up yet: the view stays as it is
  h.gone.at(-1)!(); // the title bar raised Teams' page under it
  expect([v.bg.at(-1), v.sent]).toEqual(['#00000000', ['quick:going']]);
});

// 2026-12-18 («почему шапка не повторяет ту что в сороке»): while the view is up the title bar draws Teams' own header, taken
// with the rail — at Teams' page width as it is now, else Soroka's strip; kept till Teams' page is up under the view
test("Teams' header is kept with the look and drawn while the view is up, at the width it was taken at", async () => {
  h.shots.length = 0; h.shot.empty = false; h.chats = Promise.resolve([{ id: 'P', title: 'Тема' }]);
  const at = { group: { x: 1100, w: 72 }, brand: 'rgb(43, 43, 64)', brandFg: 'rgb(127, 133, 245)', bg: '#0a0a0a', fg: '#ffffff' };
  h.measure = { left: 0, right: 68, top: 48, bottom: 900, list: 336, vars: {}, head: { left: 0, top: 0, width: 1416, height: 48, ...at } };
  await qv.keepLook();
  expect(h.shots[1]).toMatchObject({ rect: { x: 0, y: 0, width: 1416, height: 48 }, opts: { stayHidden: true } });
  const head = { pic: 'data:image/png;base64,UkFJTA==', width: 1416, height: 48, ...at };
  const band = async () => (await h.handlers['quick:get']({ sender: qv.quickPage() })).band;
  h.width = 1200; // narrower than when it was taken: the strip, the page's band under it
  qv.openQuick('');
  expect([qv.quickHead(), await band()]).toEqual([null, 16]);
  qv.closeQuick('hidden'); h.gone.at(-1)!();
  h.width = 1416;
  qv.openQuick('');
  expect([qv.quickHead(), await band()]).toEqual([head, 0]);
  qv.closeQuick('Teams ready');
  expect(qv.quickHead()).toEqual(head); // till Teams' page is up under the view: the header does not change meanwhile
  h.gone.at(-1)!();
  expect(qv.quickHead()).toBeNull();
});

test("where the user stopped in the view's chat: from the live view, for that chat; none at its newest", async () => {
  qv.openQuick('');
  const sender = qv.quickPage();
  await h.handlers['quick:spot']({ sender }, 'P', { mid: 'm5', at: 30.4 });
  await h.handlers['quick:spot']({ sender: {} }, 'P', { mid: 'x', at: 1 }); // not the view's page
  expect([qv.quickSpot('P'), qv.quickSpot('Q')]).toEqual([{ mid: 'm5', at: 30 }, undefined]);
  await h.handlers['quick:spot']({ sender }, 'P', { mid: 5, at: 'far' }); // malformed: none
  expect(qv.quickSpot('P')).toBeUndefined();
  await h.handlers['quick:spot']({ sender }, 'P', { mid: 'm5', at: 30 });
  await h.handlers['quick:spot']({ sender }, 'P', null); // back at the newest
  expect(qv.quickSpot('P')).toBeUndefined();
  qv.closeQuick('hidden'); h.gone.at(-1)!();
});
