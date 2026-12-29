// A channel's toast during a call (watcher fromTeamsToast), from the call's page: its card from Teams' local data in that page
// or from the toast's lines, never a look on screen — the chats page waits unloaded, and a look there would load a second Teams.
import { expect, test, vi } from 'vitest';

const h = vi.hoisted(() => ({ toasts: [] as unknown[], badge: 0, inChat: 0 }));
vi.mock('../src/base', () => ({ log() {}, errorText: String, saveState() {}, file: (n: string) => n,
  settings: { activity: true, aiOff: true }, state: { activitySeen: [] as string[] } }));
vi.mock('../src/storeMap', () => ({ lastIsMine: () => false }));
vi.mock('../src/notices', () => ({ keep() {}, dropNotices() {} }));
vi.mock('../src/i18n', () => ({ t: (k: string) => k }));
vi.mock('../src/store', () => ({ state: () => 'off', activity: async () => null }));
vi.mock('../src/teams', () => ({ activityBadge: async () => { h.badge++; return true; }, activity: async () => [] }));
vi.mock('../src/filters', () => ({ quiet: () => false, screenBusy: () => false, hhmm: () => '10:00', listed: () => true, keywordHit: () => false }));
vi.mock('../src/toast', () => ({ toast: (o: unknown) => h.toasts.push(o), ding() {}, carded: () => false, intoCard: () => false }));
vi.mock('../src/teamsWindow', () => ({ windowInUse: () => false, showTeams() {}, openActivity() {}, readsChannel: () => false, noteChannel() {},
  inChat: async (_id: unknown, fn: () => unknown) => { h.inChat++; return fn(); } }));
vi.mock('../src/pageLoad', () => ({ status: 'call' }));
vi.mock('../src/callWindow', () => ({ chatInFront() {}, hasWindow() {} }));
for (const m of ['handoff', 'askAnswers', 'memory', 'aiuse', 'triage', 'summary', 'drafts', 'panel', 'network', 'agentuse']) vi.doMock(`../src/${m}`, () => ({}));
const { fromTeamsToast } = await import('../src/watcher');

test("a channel's toast in a call: its card from the toast, nothing read on screen", async () => {
  vi.useFakeTimers();
  const done = fromTeamsToast({ kind: 'normal-notification', title: 'Загальний', outline: '', id: '', lines: ['Загальний', 'Олена', 'відповіла'] });
  await vi.advanceTimersByTimeAsync(5000);
  await done;
  vi.useRealTimers();
  expect(h.badge + h.inChat).toBe(0);
  expect(h.toasts).toHaveLength(1);
});
