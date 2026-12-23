// A new message in a chat joins the card waiting there (watcher scan). An AI session's draft (MCP draft_reply) not sent yet
// keeps its text and its red mark then, and reading the chat does not close it: the agent's words were lost (2026-12-16).
import { expect, test, vi } from 'vitest';
import type { Draft } from '../src/shared/drafts';

const h = vi.hoisted(() => ({ chats: [] as any[], drafts: {} as Record<string, any>, list: [] as any[], quiet: false }));
vi.mock('../src/base', () => ({ log() {}, errorText: String, saveState() {}, file: (n: string) => n,
  settings: { activity: false, aiSkip: '', muteFrom: '', onlyFrom: '', keywords: '', groups: false },
  state: { drafts: h.drafts, seen: {}, asked: {}, activitySeen: [] },
  waiting: () => Object.entries(h.drafts).filter(([, d]) => d.status === 'pending') }));
vi.mock('../src/filters', async () => ({ ...(await vi.importActual<object>('../src/filters')), quiet: () => h.quiet, screenBusy: () => false, setDnd() {} }));
vi.mock('../src/i18n', () => ({ t: (k: string) => k }));
vi.mock('../src/handoff', () => ({ marksOf: () => [] }));
vi.mock('../src/toast', () => ({ toast() {}, ding() {}, carded: () => false, intoCard: () => false, toastQueue: [], toastWin: null, toastDraft: undefined }));
vi.mock('../src/memory', () => ({ trimRam() {}, trimmedAt: Date.now() }));
vi.mock('../src/aiuse', () => ({ mode: () => 'notify', aiReady: () => false }));
vi.mock('../src/agentuse', () => ({ pickAgent: () => null }));
vi.mock('../src/drafts', () => ({ addDraft: (d: object) => { h.drafts['9'] = { ...d, status: 'pending', at: Date.now() }; return '9'; }, quickReplies: () => [], draftsChanged() {}, suggest: async () => {} }));
vi.mock('../src/teamsWindow', () => ({ teamsWin: { isVisible: () => false, isFocused: () => false }, windowInUse: () => false, tellHidden() {},
  inChat: (_id: unknown, fn: (open?: string) => unknown) => fn(undefined), readsChannel: () => false }));
vi.mock('../src/pageLoad', () => ({ status: 'ready', reloadIfNeeded: async () => false }));
vi.mock('../src/network', () => ({ settledNow: () => true }));
vi.mock('../src/teams', () => ({ myStatus: async () => '', leftOff: async () => {}, showChats: async () => {} }));
vi.mock('../src/store', () => ({ readChats: async () => h.chats, state: () => 'off' }));
vi.mock('../src/notices', () => ({ keep: (n: unknown) => { h.list.push(n); } })); // the bell's list
for (const m of ['triage', 'summary', 'panel']) vi.doMock(`../src/${m}`, () => ({}));
const { tick } = await import('../src/watcher');

const chat = (preview: string, time: string, unread = true) => ({ id: 'c1', title: 'Олена Приклад', type: 'direct', unread, mention: false, time, preview });

test("an agent's draft: the other side's new message keeps its text and red mark; the chat read does not close it", async () => {
  const agent: Partial<Draft> = { chatId: 'c1', title: 'Олена Приклад', note: 'Олена Приклад', last: '', text: 'Так, гляну до обіду', kind: 'request',
    status: 'pending', at: Date.now(), from: 'ai', preview: 'Олена Приклад: Глянеш?' };
  h.drafts['1'] = agent;
  h.chats = [chat('?', '10:05')];
  await tick();
  expect(agent).toMatchObject({ kind: 'incoming', last: '?', text: 'Так, гляну до обіду', from: 'ai', status: 'pending' });
  h.chats = [chat('?', '10:05', false)]; // read in Teams
  await tick();
  expect(agent.status).toBe('pending');
  h.chats = [chat('Вы: зараз', '10:06', false)]; // the user wrote there before sending it (requestDone)
  await tick();
  expect(agent).toMatchObject({ status: 'pending', text: 'Так, гляну до обіду' });
});

// A card marked «No answer needed», the user typing in it (kept): a new message in its chat keeps the mark, so the card does
// not jump up from under their hands (review of Q11)
test('a marked card being typed in keeps its mark when a message joins it', async () => {
  const typed: Partial<Draft> = { chatId: 'c2', title: 'Марія Взірець', note: 'Марія Взірець', last: 'Дякую!', text: 'Будь ласка', kind: 'incoming',
    status: 'pending', at: Date.now(), kept: true, triage: { day: new Date().toDateString(), answer: false } };
  h.drafts['2'] = typed;
  h.chats = [{ ...chat('Ще одне', '10:07'), id: 'c2', title: 'Марія Взірець' }];
  await tick();
  expect(typed).toMatchObject({ last: 'Ще одне', text: 'Будь ласка', triage: { answer: false } });
});
test("the bell's list: a chat's message as it comes, in the quiet hours too, by the chat; once", async () => {
  h.list.length = 0;
  h.chats = [];
  await tick();
  h.chats = [{ ...chat('Глянеш задачу?', '12:01'), id: 'c9', title: 'Іван Петренко', lastAt: 1201 }]; // hours ago, if the computer slept
  await tick(); await tick();
  const line = (text: string, at?: number) => ({ key: 'chat:c9', kind: 'message', title: 'Іван Петренко', text, at, open: { chat: 'c9', text } }); // at: none where only the drawn list was read
  expect(h.list).toEqual([line('Глянеш задачу?', 1201)]);
  h.quiet = true;
  h.chats = [{ ...chat('Терміново', '12:02'), id: 'c9', title: 'Іван Петренко' }];
  await tick();
  expect(h.list).toEqual([line('Глянеш задачу?', 1201), line('Терміново')]);
  h.quiet = false;
  await tick(); // its card comes now: the line is there already
  expect(h.list.length).toBe(2);
});
