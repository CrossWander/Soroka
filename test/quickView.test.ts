// The quick view (quickView.ts): an answer that comes after the view went, or a click from a page fading out, must not set
// the chat Teams opens — the window's next focus would pull the user off the chat they are in (review of 9ccd090).
import { expect, test, vi } from 'vitest';

const h = vi.hoisted(() => ({ handlers: {} as Record<string, (...a: any[]) => any>, targets: [] as string[][], chats: undefined as undefined | Promise<unknown>,
  measure: null as unknown, shot: { empty: false, rect: null as unknown, opts: null as unknown } }));
vi.mock('electron', () => {
  class WebContentsView {
    webContents = { loadFile: async () => {}, on() {}, send() {}, focus() {}, close() {}, isDestroyed: () => false };
    setBackgroundColor() {} setBounds() {}
  }
  return { WebContentsView, systemPreferences: { getAnimationSettings: () => ({ prefersReducedMotion: true }) } };
});
vi.mock('../src/base', () => ({ built: () => '', log() {}, errorText: String, preload: '', handle: (c: string, fn: (...a: any[]) => any) => { h.handlers[c] = fn; } }));
vi.mock('../src/store', () => ({ chats: () => h.chats, latest: async () => [] }));
vi.mock('../src/quickData', () => ({ toQuickChats: (c: unknown[]) => c, toQuickMsgs: (m: unknown[]) => m, pickOpen: (c: { id: string }[]) => c[0]?.id ?? '' }));
vi.mock('../src/teamsWindow', () => ({ teamsPage: { focus() {}, executeJavaScript: async () => h.measure,
  capturePage: async (rect: unknown, opts: unknown) => { Object.assign(h.shot, { rect, opts }); return { isEmpty: () => h.shot.empty, toDataURL: () => 'data:image/png;base64,UkFJTA==' }; } }, openWhenLoaded: (id: string, title: string) => { h.targets.push([id, title]); },
  teamsWin: { contentView: { addChildView() {}, removeChildView() {} }, isVisible: () => false, isFocused: () => false, isDestroyed: () => false } }));
vi.mock('../src/panel', () => ({ layout() {}, panelBg: () => '' }));
vi.mock('../src/titleBar', () => ({ hotkey() {}, pushStrip() {}, quickGone() {} }));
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
  expect(h.shot).toMatchObject({ rect: { x: 0, y: 48, width: 68, height: 852 }, opts: { stayHidden: true } }); // the page not shown: no chat read
  expect((await h.handlers['quick:get']({ sender: qv.quickPage() })).look)
    .toEqual({ rail: 'data:image/png;base64,UkFJTA==', width: 68, list: 336, vars: { '--bub': 'rgb(41, 41, 41)', '--msg-weight': '400' } });
  // the next load: the rail not drawn, a width past any list's, the bubble not on screen — what was read before stays
  h.shot.empty = true; h.measure = { left: 0, right: 68, top: 48, bottom: 900, list: 9999, vars: { '--chat': 'rgb(31, 31, 31)' } };
  await qv.keepLook();
  expect((await h.handlers['quick:get']({ sender: qv.quickPage() })).look)
    .toEqual({ rail: 'data:image/png;base64,UkFJTA==', width: 68, list: 336, vars: { '--bub': 'rgb(41, 41, 41)', '--msg-weight': '400', '--chat': 'rgb(31, 31, 31)' } });
  qv.closeQuick('hidden');
});
