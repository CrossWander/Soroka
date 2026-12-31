// A look at the chats with the window hidden (watcher tick): from Teams' local data it needs no chat list on screen, so the
// channel or Activity the user left open stays there; read on screen it brings the list back (2026-12-16: the channel the user
// had open turned into Chat every 30 s).
import { expect, test, vi } from 'vitest';

const h = vi.hoisted(() => ({ trimmedAt: Date.now(), trims: 0, inUse: false, store: 'ok', shown: 0, took: 0, chats: [] as object[], front: '', apart: [] as string[], cards: {} as Record<string, any>, added: [] as string[], logs: [] as string[], state: { aiKept: {}, drafts: {}, seen: {} as Record<string, unknown>, asked: {}, activitySeen: [] } }));
vi.mock('../src/base', () => ({ log: (...a: unknown[]) => { h.logs.push(a.join(' ')); }, errorText: String, saveState() {}, file: (n: string) => n,
  settings: { activity: false, aiSkip: '', muteFrom: '', onlyFrom: '', keywords: '', groups: false },
  state: h.state, waiting: () => Object.entries(h.cards).filter(([, d]) => d.status === 'pending') }));
vi.mock('../src/filters', async () => ({ ...(await vi.importActual<object>('../src/filters')), quiet: () => false, screenBusy: () => false, setDnd() {} }));
vi.mock('../src/notices', () => ({ keep() {}, dropNotices() {} }));
vi.mock('../src/i18n', () => ({ t: (k: string) => k }));
vi.mock('../src/handoff', () => ({ marksOf: () => [] }));
vi.mock('../src/toast', () => ({ toast() {}, ding() {}, carded: () => false, intoCard: () => false, toastQueue: [], toastWin: null, toastDraft: undefined }));
vi.mock('../src/memory', () => ({ get trimmedAt() { return h.trimmedAt; } }));
vi.mock('../src/aiuse', () => ({ mode: () => 'notify', aiReady: () => false }));
vi.mock('../src/agentuse', () => ({ pickAgent: () => null }));
vi.mock('../src/drafts', () => ({ quickReplies: () => [], draftsChanged() {}, addDraft: (d: { chatId: string }) => { h.added.push(d.chatId); return '1'; }, suggest: async () => {} }));
vi.mock('../src/teamsWindow', () => ({ teamsWin: { isVisible: () => false, isFocused: () => false }, windowInUse: () => h.inUse, tellHidden() {}, trimHidden: async () => { h.trims++; },
  inChat: (_id: unknown, fn: (open?: string) => unknown) => fn(undefined), readsChannel: () => false }));
vi.mock('../src/pageLoad', () => ({ status: 'ready', reloadIfNeeded: async () => false }));
vi.mock('../src/takes', () => ({ takeQuestions: () => { h.took++; return new Promise(() => {}); } })); // a look into the code takes minutes: the watcher does not wait
vi.mock('../src/callWindow', () => ({ chatInFront: () => h.front, hasWindow: (id: string) => h.apart.includes(id) }));
vi.mock('../src/network', () => ({ settledNow: () => true }));
vi.mock('../src/teams', () => ({ myStatus: async () => '', leftOff: async () => {}, showChats: async () => { h.shown++; } }));
vi.mock('../src/store', () => ({ places: () => ({}), readChats: async () => h.chats, state: () => h.store }));
for (const m of ['triage', 'summary', 'panel']) vi.doMock(`../src/${m}`, () => ({}));
const { tick } = await import('../src/watcher');

test('hidden, from the local data: the view the user left stays; read on screen: the chat list comes back', async () => {
  await tick();
  expect([h.shown, h.took]).toEqual([0, 1]); // the questions Soroka takes itself are looked for at each look (takes.ts)
  h.store = 'off';
  await tick();
  expect(h.shown).toBe(1);
});

// Hidden since the start, or for hours: the page's garbage was collected only as the user hid the window (2026-12-29)
test('ten minutes after its last trim a hidden Soroka gives its memory back again, the garbage too; one in sight does not', async () => {
  await tick();
  expect(h.trims).toBe(0);
  h.trimmedAt = Date.now() - 11 * 60_000;
  h.inUse = true; await tick(); h.inUse = false;
  expect(h.trims).toBe(0);
  await tick();
  h.trimmedAt = Date.now();
  expect(h.trims).toBe(1);
});

// A chat in a window of its own (callWindow.ts), the user in it: Teams counts its new message as read there a moment later
test('a new message in the chat whose own window is in front: no card, and it is seen; in another one a card', async () => {
  const chat = (id: string) => ({ id, title: 'Олена Приклад', type: 'direct', preview: 'Глянь макет', time: '10:00', unread: true, mention: false, muted: false, lastId: '1', members: 2 });
  h.store = 'ok'; h.front = '19:a'; h.chats = [chat('19:a')]; h.logs.length = 0;
  await tick();
  expect([h.added, Object.keys(h.state.seen), h.logs.some(l => /^no card: the direct chat/.test(l))]).toEqual([[], ['19:a'], true]);
  h.chats = [chat('19:b')];
  await tick();
  expect(h.added).toEqual(['19:b']);
});
// ...and behind other programs, or minimized: Teams reads its messages at once all the same, the user has not
test('a new message in the chat whose own window is behind: a card, though Teams has it read; the card stays until the user comes there', async () => {
  const chat = (preview: string) => ({ id: '19:c', title: 'Марко Тест', type: 'direct', preview, time: '11:00', unread: false, mention: false, muted: false, lastId: preview, members: 2 });
  h.apart = ['19:c']; h.front = ''; h.added.length = 0;
  h.chats = [chat('Було раніше')]; await tick();
  expect(h.added).toEqual([]); // open there at the last look? not known yet: no card
  h.chats = [chat('Глянь макет')]; await tick();
  expect(h.added).toEqual(['19:c']);
  h.cards = { 1: { chatId: '19:c', kind: 'incoming', status: 'pending', at: Date.now() } };
  await tick(); expect(h.cards[1].status).toBe('pending');
  h.front = '19:c'; await tick(); expect(h.cards[1].status).toBe('read');
  h.front = ''; h.apart = []; h.added.length = 0; h.chats = [chat('Прочитано в телефоні')]; await tick();
  expect(h.added).toEqual([]); // no window of its own: read is read
});
