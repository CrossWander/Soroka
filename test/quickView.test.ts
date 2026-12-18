// The quick view (quickView.ts): an answer that comes after the view went, or a click from a page fading out, must not set
// the chat Teams opens — the window's next focus would pull the user off the chat they are in (review of 9ccd090).
import { expect, test, vi } from 'vitest';

const h = vi.hoisted(() => ({ handlers: {} as Record<string, (...a: any[]) => any>, targets: [] as string[][], chats: undefined as undefined | Promise<unknown> }));
vi.mock('electron', () => {
  class WebContentsView {
    webContents = { loadFile: async () => {}, on() {}, send() {}, focus() {}, close() {}, isDestroyed: () => false };
    setBackgroundColor() {} setBounds() {}
  }
  return { WebContentsView, systemPreferences: { getAnimationSettings: () => ({ prefersReducedMotion: true }) } };
});
vi.mock('../src/base', () => ({ built: () => '', log() {}, preload: '', handle: (c: string, fn: (...a: any[]) => any) => { h.handlers[c] = fn; } }));
vi.mock('../src/store', () => ({ chats: () => h.chats, latest: async () => [] }));
vi.mock('../src/quickData', () => ({ toQuickChats: (c: unknown[]) => c, toQuickMsgs: (m: unknown[]) => m, pickOpen: (c: { id: string }[]) => c[0]?.id ?? '' }));
vi.mock('../src/teamsWindow', () => ({ teamsPage: { focus() {} }, openWhenLoaded: (id: string, title: string) => { h.targets.push([id, title]); },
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
