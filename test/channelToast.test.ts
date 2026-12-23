// A channel's post that Teams toasted but its local data did not have in time: Soroka's card from the toast's own lines
// (watcher fromTeamsToast) hands it to the agent too, as the card from Activity does. One card a toast, though two Teams
// (the call's and the chats') show it; none for the channel the user reads in the active window.
import { afterEach, expect, test, vi } from 'vitest';

const h = vi.hoisted(() => ({ toasts: [] as any[], list: [] as any[], handed: [] as any[], posted: [] as any[], aiOff: false, sight: '', items: [] as any[], n: 0, quiet: false,
  filters: { muteFrom: '', onlyFrom: '', keywords: '' } }));
vi.mock('../src/base', () => ({ log() {}, errorText: String, saveState() {}, file: (n: string) => n, waiting: () => [],
  settings: { activity: true, get aiOff() { return h.aiOff; }, get muteFrom() { return h.filters.muteFrom; }, get onlyFrom() { return h.filters.onlyFrom; },
    get keywords() { return h.filters.keywords; } }, state: { activitySeen: [] as string[], asked: {} } }));
vi.mock('../src/storeMap', () => ({ lastIsMine: () => false }));
vi.mock('../src/i18n', () => ({ t: (k: string) => k }));
vi.mock('../src/store', () => ({ state: () => 'off', activity: async () => h.items }));
vi.mock('../src/teams', () => ({ activityBadge: async () => false, myStatus: async () => '', leftOff: async () => {} }));
// the chat filters as they are: "Never from", "Only from", keywords
vi.mock('../src/filters', async () => ({ ...(await vi.importActual<object>('../src/filters')), quiet: () => h.quiet, screenBusy: () => false,
  hhmm: (at = Date.now()) => new Date(at).toTimeString().slice(0, 5) }));
vi.mock('../src/toast', () => ({ toast: (o: unknown) => h.toasts.push(o), ding() {}, carded: () => false, intoCard: () => false }));
vi.mock('../src/agentuse', () => ({ pickAgent: () => ({ id: 'claude' }), toAgent: async (s: unknown) => { h.handed.push(s); return 'Claude'; },
  postToAgent: async (r: unknown) => { h.posted.push(r); } }));
vi.mock('../src/teamsWindow', () => ({ windowInUse: () => false, showTeams() {}, openActivity() {}, tellHidden() {}, inChat: async () => [],
  readsChannel: (id?: string) => !!id && id === h.sight, noteChannel() {} }));
// a look at the chat list (tick) with no chats in it: its reminders alone
vi.mock('../src/pageLoad', () => ({ status: 'ready', reloadIfNeeded: async () => false }));
vi.mock('../src/network', () => ({ settledNow: () => true }));
vi.mock('../src/aiuse', () => ({ mode: () => 'notify' }));
vi.mock('../src/notices', () => ({ keep: (n: unknown) => { h.list.push(n); } })); // the bell's list
for (const m of ['handoff', 'askAnswers', 'memory', 'triage', 'summary', 'drafts', 'panel']) vi.doMock(`../src/${m}`, () => ({}));
const { fromTeamsToast, tick } = await import('../src/watcher');
const { state } = await import('../src/base');

afterEach(() => { vi.useRealTimers(); h.toasts.length = h.list.length = h.handed.length = h.posted.length = h.items.length = 0; h.aiOff = h.quiet = false; h.sight = ''; state.activitySeen.length = 0;
  Object.assign(h.filters, { muteFrom: '', onlyFrom: '', keywords: '' }); });
const CHANNEL = '19:c1@thread.tacv2', toastId = JSON.stringify({ channelId: CHANNEL, replyChainId: '1765' });
// each test its own toast (a repeat within a minute is one card): the post's text numbered
const teamsToast = (over: object = {}) =>
  ({ kind: 'normal-notification', title: 'Загальний', outline: '', id: toastId, lines: ['Загальний', 'Олена Приклад', `Сервіс не відповідає ${++h.n}`], ...over });
const settle = async (...done: Promise<void>[]) => { await vi.advanceTimersByTimeAsync(5000); await Promise.all(done); };
const toasted = async (over: object = {}) => {
  vi.useFakeTimers({ now: new Date(2027, 0, 5, 10, 0) });
  await settle(fromTeamsToast(teamsToast(over)));
  return h.toasts[0];
};

// 2026-12-17: ↗ on the card of a new post handed only its text — no thread, no reply back into it, no «taken» mark. The toast's
// id names the post (replyChainId): ↗ goes as ↗ under the post does
test('the card from a post\'s toast hands the post itself, as ↗ under it', async () => {
  const card = await toasted();
  card.actions.find((a: { label: string }) => a.label === 'card.agent').run();
  await vi.waitFor(() => expect(h.posted).toHaveLength(1));
  expect([h.posted[0], h.handed]).toEqual([{ conv: CHANNEL, mid: '1765', total: 0 }, []]);
});

test('the card from the toast hands its lines to the agent', async () => {
  const card = await toasted({ id: JSON.stringify({ channelId: CHANNEL }) }); // no post named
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
  h.items.push({ id: `a${++h.n}`, kind: 'iconsMention', title: 'Олена Приклад', text: 'глянь', where: 'Команда · Загальний', thread: CHANNEL, at: 1000 + h.n });
};
test('a mention in Activity on a post: ↗ hands the post; one with no post found hands its text', async () => {
  mention();
  h.items[0].post = '1766';
  mention();
  vi.useFakeTimers();
  await settle(fromTeamsToast(teamsToast({ id: '', title: 'Олена Приклад' })));
  for (const c of h.toasts) c.actions.find((a: { label: string }) => a.label === 'card.agent').run();
  await vi.waitFor(() => expect(h.posted.length + h.handed.length).toBe(2));
  expect([h.posted, h.handed.map(x => x.msgs[0].text)]).toEqual([[{ conv: CHANNEL, mid: '1766', total: 0 }], ['глянь']]);
});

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
  expect([h.toasts, h.list]).toEqual([[], []]);
});
// the bell's list: one channel, one line while it is new (its key); a post by the time Teams showed it
test('a mention and a post in the bell\'s list: who, where, what, and what a click opens', async () => {
  mention(); mention();
  const [newer, older] = [...h.items]; // as Teams lists them
  vi.useFakeTimers({ now: new Date(2027, 0, 5, 10, 0) });
  await settle(fromTeamsToast(teamsToast({ id: '', title: 'Олена Приклад' })));
  const line = (a: { id: string; at: number }) => ({ key: `chan:${CHANNEL}`, kind: 'message', title: 'Команда · Загальний', text: 'Олена Приклад: глянь', at: a.at, open: { activity: a.id } });
  expect(h.list).toEqual([line(older), line(newer)]);
  h.list.length = h.items.length = 0;
  vi.setSystemTime(new Date(2027, 0, 5, 10, 5));
  await settle(fromTeamsToast(teamsToast()));
  expect(h.list).toEqual([{ key: `chan:${CHANNEL}`, kind: 'message', title: 'Загальний', text: `Олена Приклад: Сервіс не відповідає ${h.n}`, at: new Date(2027, 0, 5, 10, 5).getTime(), open: 'teams' }]);
});

test('a mention whose message is not in the local data yet: no «: » alone; read on screen, no time: now, by its place', async () => {
  mention();
  Object.assign(h.items[0], { title: '', text: '', at: 0, thread: undefined });
  vi.useFakeTimers();
  await settle(fromTeamsToast(teamsToast({ id: '', title: 'Олена Приклад' })));
  expect(h.list[0]).toEqual({ key: 'chan:Команда · Загальний', kind: 'message', title: 'Команда · Загальний', text: '', at: undefined, open: { activity: h.items[0].id } });
});
// "Never from" and "Only from" by the toast's lines but its last, the post's text: the channel and the author (2026-12-16:
// the card from the toast came for a muted channel or author, and from everyone with "Only from" set)
test('a toast of a channel or an author on "Never from": no card; a name in the post\'s text does not count', async () => {
  for (const muted of ['Загальний', 'Олена Приклад']) {
    h.filters.muteFrom = muted;
    await toasted();
  }
  expect(h.toasts).toHaveLength(0);
  h.filters.muteFrom = 'Сервіс';
  await toasted();
  expect(h.toasts).toHaveLength(1);
});

test('"Only from": a toast of someone else brings no card, of a listed one or with a keyword it does', async () => {
  h.filters.onlyFrom = 'Петро';
  await toasted();
  expect(h.toasts).toHaveLength(0);
  h.filters.keywords = 'не відповідає';
  await toasted();
  h.filters.keywords = ''; h.filters.onlyFrom = 'Олена';
  await toasted();
  expect(h.toasts).toHaveLength(2);
});

// 2026-12-16: one toasted in the quiet hours was lost — the Activity read after them announces mentions, not posts
test('a post toasted in the quiet hours: its card once they are over, once', async () => {
  h.quiet = true;
  vi.useFakeTimers();
  await settle(fromTeamsToast(teamsToast()));
  await tick();
  expect(h.toasts).toHaveLength(0);
  h.quiet = false;
  await tick();
  await settle();
  await tick();
  await settle();
  expect(h.toasts.map(x => x.message)).toEqual([`Олена Приклад\nСервіс не відповідає ${h.n}`]);
});

// the toast held, the mention it was for in Activity by then: the card from Activity alone, not that and the toast's
test('a mention toasted in the quiet hours: one card once they are over', async () => {
  h.quiet = true;
  vi.useFakeTimers();
  await settle(fromTeamsToast(teamsToast({ id: '', title: 'Олена Приклад' })));
  mention();
  h.quiet = false;
  await tick();
  await settle();
  expect(h.toasts).toHaveLength(1);
});

// held through the quiet hours, the post keeps the time it came at, not the morning's (review of Q60)
test('a post held through the quiet hours keeps the time it came at', async () => {
  h.quiet = true;
  vi.useFakeTimers({ now: new Date(2027, 0, 5, 7, 40) });
  await settle(fromTeamsToast(teamsToast({ id: JSON.stringify({ channelId: CHANNEL }) }))); // no post named: its lines go, with their time
  vi.setSystemTime(new Date(2027, 0, 5, 9, 0));
  h.quiet = false;
  await tick();
  await settle();
  h.toasts.at(-1).actions.find((a: { label: string }) => a.label === 'card.agent').run();
  await vi.waitFor(() => expect(h.handed).toHaveLength(1));
  expect(h.handed[0].msgs[0].time).toBe('07:40');
});
