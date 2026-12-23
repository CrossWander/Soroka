// A look at the chats with the window hidden (watcher tick): from Teams' local data it needs no chat list on screen, so the
// channel or Activity the user left open stays there; read on screen it brings the list back (2026-12-16: the channel the user
// had open turned into Chat every 30 s).
import { expect, test, vi } from 'vitest';

const h = vi.hoisted(() => ({ store: 'ok', shown: 0 }));
vi.mock('../src/base', () => ({ log() {}, errorText: String, saveState() {}, file: (n: string) => n,
  settings: { activity: false, aiSkip: '', muteFrom: '', onlyFrom: '', keywords: '', groups: false },
  state: { drafts: {}, seen: {}, asked: {}, activitySeen: [] }, waiting: () => [] }));
vi.mock('../src/filters', async () => ({ ...(await vi.importActual<object>('../src/filters')), quiet: () => false, screenBusy: () => false, setDnd() {} }));
vi.mock('../src/notices', () => ({ keep() {}, dropNotices() {} }));
vi.mock('../src/i18n', () => ({ t: (k: string) => k }));
vi.mock('../src/handoff', () => ({ marksOf: () => [] }));
vi.mock('../src/toast', () => ({ toast() {}, ding() {}, carded: () => false, intoCard: () => false, toastQueue: [], toastWin: null, toastDraft: undefined }));
vi.mock('../src/memory', () => ({ trimRam() {}, trimmedAt: Date.now() }));
vi.mock('../src/aiuse', () => ({ mode: () => 'notify', aiReady: () => false }));
vi.mock('../src/agentuse', () => ({ pickAgent: () => null }));
vi.mock('../src/drafts', () => ({ quickReplies: () => [], draftsChanged() {}, suggest: async () => {} }));
vi.mock('../src/teamsWindow', () => ({ teamsWin: { isVisible: () => false, isFocused: () => false }, windowInUse: () => false, tellHidden() {},
  inChat: (_id: unknown, fn: (open?: string) => unknown) => fn(undefined), readsChannel: () => false }));
vi.mock('../src/pageLoad', () => ({ status: 'ready', reloadIfNeeded: async () => false }));
vi.mock('../src/network', () => ({ settledNow: () => true }));
vi.mock('../src/teams', () => ({ myStatus: async () => '', leftOff: async () => {}, showChats: async () => { h.shown++; } }));
vi.mock('../src/store', () => ({ readChats: async () => [], state: () => h.store }));
for (const m of ['triage', 'summary', 'panel']) vi.doMock(`../src/${m}`, () => ({}));
const { tick } = await import('../src/watcher');

test('hidden, from the local data: the view the user left stays; read on screen: the chat list comes back', async () => {
  await tick();
  expect(h.shown).toBe(0);
  h.store = 'off';
  await tick();
  expect(h.shown).toBe(1);
});
