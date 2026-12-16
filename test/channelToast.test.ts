// A channel's post that Teams toasted but its local data did not have in time: Soroka's card from the toast's own lines
// (watcher fromTeamsToast) hands it to the agent too, as the card from Activity does. One card a toast, though two Teams
// (the call's and the chats') show it; none for the channel the user reads in the active window.
import { afterEach, expect, test, vi } from 'vitest';

const h = vi.hoisted(() => ({ toasts: [] as any[], handed: [] as any[], aiOff: false, sight: '', items: [] as any[], n: 0 }));
vi.mock('../src/base', () => ({ log() {}, errorText: String, saveState() {}, file: (n: string) => n,
  settings: { activity: true, get aiOff() { return h.aiOff; } }, state: { activitySeen: [] as string[] } }));
vi.mock('../src/storeMap', () => ({ lastIsMine: () => false }));
vi.mock('../src/i18n', () => ({ t: (k: string) => k }));
vi.mock('../src/store', () => ({ state: () => 'off', activity: async () => h.items }));
vi.mock('../src/teams', () => ({ activityBadge: async () => false }));
vi.mock('../src/filters', () => ({ quiet: () => false, screenBusy: () => false, hhmm: () => '10:00', listed: () => true, keywordHit: () => false }));
vi.mock('../src/toast', () => ({ toast: (o: unknown) => h.toasts.push(o), ding() {}, carded: () => false, intoCard: () => false }));
vi.mock('../src/agentuse', () => ({ pickAgent: () => ({ id: 'claude' }), toAgent: async (s: unknown) => { h.handed.push(s); return 'Claude'; } }));
vi.mock('../src/teamsWindow', () => ({ windowInUse: () => false, showTeams() {}, openActivity() {},
  channelInSight: (id?: string) => !!id && id === h.sight, noteChannel() {} }));
for (const m of ['handoff', 'askAnswers', 'memory', 'aiuse', 'triage', 'summary', 'drafts', 'pageLoad', 'panel', 'network']) vi.doMock(`../src/${m}`, () => ({}));
const { fromTeamsToast } = await import('../src/watcher');
const { state } = await import('../src/base');

afterEach(() => { vi.useRealTimers(); h.toasts.length = h.handed.length = h.items.length = 0; h.aiOff = false; h.sight = ''; state.activitySeen.length = 0; });
const CHANNEL = '19:c1@thread.tacv2', toastId = JSON.stringify({ channelId: CHANNEL, replyChainId: '1765' });
// each test its own toast (a repeat within a minute is one card): the post's text numbered
const teamsToast = (over: object = {}) =>
  ({ kind: 'normal-notification', title: 'Загальний', outline: '', id: toastId, lines: ['Загальний', 'Олена Приклад', `Сервіс не відповідає ${++h.n}`], ...over });
const settle = async (...done: Promise<void>[]) => { await vi.advanceTimersByTimeAsync(5000); await Promise.all(done); };
const toasted = async () => {
  vi.useFakeTimers();
  await settle(fromTeamsToast(teamsToast()));
  return h.toasts[0];
};

test('the card from the toast hands its lines to the agent', async () => {
  const card = await toasted();
  const agent = card.actions.find((a: { label: string }) => a.label === 'card.agent');
  agent.run();
  await vi.waitFor(() => expect(h.handed).toHaveLength(1));
  expect(h.handed[0]).toEqual({ title: 'Загальний', msgs: [{ text: `Олена Приклад\nСервіс не відповідає ${h.n}`, time: '10:00' }] });
});

test('with AI off the card has no agent button', async () => {
  h.aiOff = true;
  const card = await toasted();
  expect(card.actions.map((a: { label: string }) => a.label)).toEqual(['act.openTeams']);
});

test('the card names its channel, for the channel opened later to take it away', async () => {
  expect((await toasted()).channel).toBe(CHANNEL);
});

test('the same toast from the second Teams of a call: one card', async () => {
  vi.useFakeTimers();
  const x = teamsToast();
  await settle(fromTeamsToast(x), fromTeamsToast({ ...x, lines: [...x.lines] }));
  expect(h.toasts).toHaveLength(1);
});

test('no card for a toast of the channel open in the active window', async () => {
  h.sight = CHANNEL;
  vi.useFakeTimers();
  await settle(fromTeamsToast(teamsToast()));
  expect(h.toasts).toHaveLength(0);
});

test('the channel opened while its card waits for the local data: no card', async () => {
  vi.useFakeTimers();
  const done = fromTeamsToast(teamsToast());
  await vi.advanceTimersByTimeAsync(2000);
  h.sight = CHANNEL;
  await settle(done);
  expect(h.toasts).toHaveLength(0);
});

// a mention found in Activity: its card is the channel's, none while the user reads that channel
const mention = () => {
  state.activitySeen.push('old'); // the first read only remembers what is there
  h.items.push({ id: `a${++h.n}`, kind: 'iconsMention', title: 'Олена Приклад', text: 'глянь', where: 'Команда · Загальний', thread: CHANNEL });
};
test('a mention in Activity: its card names the channel', async () => {
  mention();
  vi.useFakeTimers();
  await settle(fromTeamsToast(teamsToast({ id: '', title: 'Олена Приклад' })));
  expect(h.toasts.map(x => x.channel)).toEqual([CHANNEL]);
});

test('a mention in the channel open in the active window: no card', async () => {
  mention();
  h.sight = CHANNEL;
  vi.useFakeTimers();
  await settle(fromTeamsToast(teamsToast({ id: '', title: 'Олена Приклад' })));
  expect(h.toasts).toHaveLength(0);
});
