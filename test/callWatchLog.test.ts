// During a call the cards come from the call page's own Teams data (watcher.ts callTick), and the log says once a call whether
// that read works: "call watch: N chats from the call page" is how a real call tells it. The call's page comes back as the
// chats page after the call (calls.ts takeBack), so the next call has the same page: it is told again for that call.
import { expect, test, vi } from 'vitest';

const h = vi.hoisted(() => ({ logs: [] as string[], page: null as { id: number; isDestroyed(): boolean } | null }));
vi.mock('../src/notices', () => ({ keep() {}, dropNotices() {} }));
vi.mock('../src/base', () => ({ log: (...a: unknown[]) => h.logs.push(a.join(' ')), errorText: String, saveState() {}, file: (n: string) => n,
  settings: {}, state: { activitySeen: [] as string[] } }));
vi.mock('../src/teams', () => ({ dataPage: () => h.page }));
vi.mock('../src/store', () => ({ chats: async () => null, reason: () => 'no data' }));
vi.mock('../src/pageLoad', () => ({ status: 'call' }));
vi.mock('../src/network', () => ({ settledNow: () => true }));
vi.mock('../src/storeMap', () => ({ lastIsMine: () => false }));
vi.mock('../src/callWindow', () => ({ chatInFront() {}, hasWindow() {} }));
for (const m of ['i18n', 'filters', 'toast', 'agentuse', 'teamsWindow', 'handoff', 'askAnswers', 'memory', 'aiuse', 'triage', 'summary', 'drafts', 'panel'])
  vi.doMock(`../src/${m}`, () => ({}));
const { startTimer } = await import('../src/watcher');

test('call watch: told once a call, the same page\'s next call too', async () => {
  vi.useFakeTimers();
  startTimer();
  const page = { id: 7, isDestroyed: () => false };
  h.page = page;
  await vi.advanceTimersByTimeAsync(20_000); // two looks in the call: one line
  h.page = null; // the call over: the main page reads its data again
  await vi.advanceTimersByTimeAsync(10_000);
  h.page = page; // the next call, in the same page
  await vi.advanceTimersByTimeAsync(10_000);
  expect(h.logs.filter(l => l.startsWith('call watch:'))).toEqual(['call watch: off, no data', 'call watch: off, no data']);
  vi.useRealTimers();
});
