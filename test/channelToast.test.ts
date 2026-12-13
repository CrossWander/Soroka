// A channel's post that Teams toasted but its local data did not have in time: Soroka's card from the toast's own lines
// (watcher fromTeamsToast) hands it to the agent too, as the card from Activity does.
import { afterEach, expect, test, vi } from 'vitest';

const h = vi.hoisted(() => ({ toasts: [] as any[], handed: [] as any[], aiOff: false }));
vi.mock('../src/base', () => ({ log() {}, errorText: String, saveState() {}, file: (n: string) => n,
  settings: { activity: true, get aiOff() { return h.aiOff; } }, state: { activitySeen: [] } }));
vi.mock('../src/storeMap', () => ({ lastIsMine: () => false }));
vi.mock('../src/i18n', () => ({ t: (k: string) => k }));
vi.mock('../src/store', () => ({ state: () => 'off', activity: async () => [] }));
vi.mock('../src/teams', () => ({ activityBadge: async () => false }));
vi.mock('../src/filters', () => ({ quiet: () => false, screenBusy: () => false, hhmm: () => '10:00' }));
vi.mock('../src/toast', () => ({ toast: (o: unknown) => h.toasts.push(o), ding() {} }));
vi.mock('../src/agentuse', () => ({ pickAgent: () => ({ id: 'claude' }), toAgent: async (s: unknown) => { h.handed.push(s); return 'Claude'; } }));
vi.mock('../src/teamsWindow', () => ({ windowInUse: () => false, showTeams() {} }));
for (const m of ['handoff', 'askAnswers', 'memory', 'aiuse', 'triage', 'summary', 'drafts', 'pageLoad', 'panel', 'network']) vi.doMock(`../src/${m}`, () => ({}));
const { fromTeamsToast } = await import('../src/watcher');

afterEach(() => { vi.useRealTimers(); h.toasts.length = h.handed.length = 0; h.aiOff = false; });
const toasted = async () => {
  vi.useFakeTimers();
  const done = fromTeamsToast({ kind: 'normal-notification', title: 'Загальний', outline: '', lines: ['Загальний', 'Олена Приклад', 'Сервіс не відповідає'] });
  await vi.advanceTimersByTimeAsync(5000);
  await done;
  return h.toasts[0];
};

test('the card from the toast hands its lines to the agent', async () => {
  const card = await toasted();
  const agent = card.actions.find((a: { label: string }) => a.label === 'card.agent');
  agent.run();
  await vi.waitFor(() => expect(h.handed).toHaveLength(1));
  expect(h.handed[0]).toEqual({ title: 'Загальний', msgs: [{ text: 'Олена Приклад\nСервіс не відповідає', time: '10:00' }] });
});

test('with AI off the card has no agent button', async () => {
  h.aiOff = true;
  const card = await toasted();
  expect(card.actions.map((a: { label: string }) => a.label)).toEqual(['act.openTeams']);
});
