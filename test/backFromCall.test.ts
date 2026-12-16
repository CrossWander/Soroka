// The call's page back as the chats page (pageLoad.ts backFromCall): Teams' local data read in it again. A read that failed
// in the call window turned the store off; kept off, every card would come from the screen until the next load, hours on.
import { expect, test, vi } from 'vitest';

const h = vi.hoisted(() => ({ fail: true }));
vi.mock('electron', () => ({ app: {} }));
vi.mock('../src/base', () => ({ log() {}, errorText: String, state: {}, saveState() {}, settings: {}, lowMemory: () => false, APP_ICON_URL: '',
  serial: (fn: () => unknown) => Promise.resolve().then(fn) }));
vi.mock('../src/teams', () => ({
  storeRun: async () => { if (h.fail) throw new Error('the Teams page did not answer in 30 s (a script)'); return { suffix: '', me: '', chats: [], places: {} }; },
  watchChats: async () => {}, watchToasts: async () => {}, bind: async () => {}, watchSignIn: async () => {},
}));
vi.mock('../src/teamsCalls', () => ({ watchRings: async () => {}, watchCall: async () => {}, OTHERS: 'tbOthers' }));
vi.mock('../src/teamsUi', () => ({ watchUi: async () => {} }));
vi.mock('../src/teamsWindow', () => ({ backAfterLoad: async () => {}, rememberLeft() {}, forgetLeft() {} }));
vi.mock('../src/titleBar', () => ({ freshPage() {}, onBar() {}, pushStrip() {}, ACTIONS: {} }));
vi.mock('../src/jira', () => ({ jiraLinks: async () => {} }));
vi.mock('../src/tray', () => ({ refreshTray() {} }));
vi.mock('../src/linkHandler', () => ({ linkReady() {} }));
vi.mock('../src/i18n', () => ({ t: (k: string) => k }));
vi.mock('../src/calls', () => ({ ring: null, onRing() {}, onCall() {}, measureCrop() {}, othersClick() {} }));
vi.mock('../src/watcher', () => ({ tick: async () => {}, fromTeamsToast: async () => {} }));
vi.mock('../src/signin', () => ({ onSignIn() {} }));
for (const m of ['toast', 'memory', 'aiuse', 'network', 'panel', 'agentuse', 'callMotion']) vi.doMock(`../src/${m}`, () => ({}));
const store = await import('../src/store');
const { backFromCall } = await import('../src/pageLoad');

test('a store turned off in the call window is tried again once the page is back', async () => {
  vi.useFakeTimers(); // the self-check 10 s on is not this test's
  await store.chats();
  expect(store.state()).toBe('off');
  h.fail = false;
  await backFromCall();
  expect(store.state()).toBe('unknown');
  expect(await store.chats()).toEqual([]);
  expect(store.state()).toBe('ok');
  vi.useRealTimers();
});
