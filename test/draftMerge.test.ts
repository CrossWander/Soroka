// A new message in a chat joins the card waiting there (watcher scan). An AI session's draft (MCP draft_reply) not sent yet
// keeps its text and its red mark then, and reading the chat does not close it: the agent's words were lost (2026-12-16).
import { expect, test, vi } from 'vitest';
import type { Draft } from '../src/shared/drafts';

const h = vi.hoisted(() => ({ chats: [] as any[], drafts: {} as Record<string, any>, toasts: [] as any[], cards: [] as string[], added: [] as string[], ended: [] as string[], sending: '' }));
vi.mock('../src/base', () => ({ log() {}, errorText: String, saveState() {}, file: (n: string) => n,
  settings: { activity: false, aiSkip: '', muteFrom: '', onlyFrom: '', keywords: '', groups: false },
  state: { aiKept: {}, drafts: h.drafts, seen: {}, asked: {}, activitySeen: [] },
  waiting: () => Object.entries(h.drafts).filter(([, d]) => d.status === 'pending') }));
vi.mock('../src/filters', async () => ({ ...(await vi.importActual<object>('../src/filters')), quiet: () => false, screenBusy: () => false, setDnd() {} }));
vi.mock('../src/i18n', () => ({ t: (k: string) => k }));
vi.mock('../src/handoff', () => ({ marksOf: () => [] }));
vi.mock('../src/toast', () => ({ toast: (x: unknown) => { h.toasts.push(x); }, ding() {}, carded: () => false, intoCard: () => false, toastQueue: [], toastWin: null, toastDraft: undefined }));
vi.mock('../src/memory', () => ({ trimmedAt: Date.now() }));
vi.mock('../src/aiuse', () => ({ mode: () => 'notify', aiReady: () => false }));
vi.mock('../src/agentuse', () => ({ pickAgent: () => null }));
vi.mock('../src/drafts', () => ({ quickReplies: () => [], agentCard: (n: string) => { h.cards.push(n); }, addDraft: (d: { last: string }) => { h.added.push(d.last); return 'new'; }, draftsChanged() {}, suggest: async () => {}, isSending: (n: string) => n === h.sending }));
vi.mock('../src/teamsWindow', () => ({ teamsWin: { isVisible: () => false, isFocused: () => false }, windowInUse: () => false, tellHidden() {},
  inChat: (_id: unknown, fn: (open?: string) => unknown) => fn(undefined), readsChannel: () => false }));
vi.mock('../src/pageLoad', () => ({ status: 'ready', reloadIfNeeded: async () => false }));
vi.mock('../src/network', () => ({ settledNow: () => true }));
vi.mock('../src/teams', () => ({ myStatus: async () => '', leftOff: async () => {}, showChats: async () => {}, plain: (s: string) => s }));
vi.mock('../src/store', () => ({ places: () => ({}), readChats: async () => h.chats, state: () => 'off' }));
vi.mock('../src/takes', () => ({ takeQuestions: async () => {}, takeEnded: (_d: unknown, how: string) => { h.ended.push(how); } }));
vi.mock('../src/callWindow', () => ({ chatInFront() {}, hasWindow() {} }));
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

test("a group's card keeps who wrote, by the id too: «Не в ШІ» knows them after a new name; one the preview does not name has none", async () => {
  const group = (preview: string, time: string) => ({ ...chat(preview, time), id: 'g1', title: 'Каса', type: 'group', mention: true, lastAuthor: 'Марко Тест', lastFrom: '8:m' });
  const card: Partial<Draft> = { chatId: 'g1', title: 'Каса', note: '', last: '', text: '', kind: 'incoming', status: 'pending', at: Date.now() };
  h.drafts['9'] = card;
  h.chats = [group('Марко: де чек?', '10:05')];
  await tick();
  expect(card.msgs!.at(-1)).toMatchObject({ who: 'Марко', from: '8:m', text: 'де чек?' });
  h.chats = [group('Олена: ось', '10:06')];
  await tick();
  expect([card.msgs!.at(-1)!.who, card.msgs!.at(-1)!.from]).toEqual(['Олена', undefined]);
  delete h.drafts['9'];
});

// The trial counts how each ended (takes.ts); its own send makes the user's message the chat's last before the card is «sent»
test('an answer Soroka prepared: gone once the user wrote there themselves, or after a day, and counted; not while it is being sent', async () => {
  const card = (n: string, over: object = {}) => h.drafts[n] = { chatId: 'c4', title: 'Олена Приклад', note: '', last: 'Чому 0?', text: 'Так задумано', kind: 'request', status: 'pending', at: Date.now(), from: 'ai',
    preview: 'Чому 0?', take: { files: [], branch: '' }, ...over };
  const wrote = card('4');
  h.chats = [{ ...chat('Вы: так задумано', '10:09', false), id: 'c4' }];
  h.sending = '4';
  await tick();
  expect([wrote.status, h.ended]).toEqual(['pending', []]);
  h.sending = '';
  await tick();
  expect([wrote.status, h.ended]).toEqual(['answered', ['answered']]);
  const old = card('5', { preview: 'Вы: так задумано', at: Date.now() - 2 * 86_400_000 });
  await tick();
  expect([old.status, h.ended]).toEqual(['rejected', ['answered', 'dismissed']]);
  delete h.drafts['4']; delete h.drafts['5'];
});

// takes.ts writes there by itself, in the user's name: the user has not
test('Soroka\'s own «taken» mark or answer as the chat\'s last message closes neither the card of its answer nor one of a colleague\'s message; the user\'s word does', async () => {
  const card = (n: string, over: object) => h.drafts[n] = { chatId: 'c5', title: 'Команда каси', note: '', last: 'Чому 0?', text: '', status: 'pending', at: Date.now(), preview: 'Олена: Чому 0?', ...over };
  const prepared = card('5', { kind: 'request', from: 'ai', take: { files: [], branch: '' } }), theirs = card('6', { kind: 'incoming' });
  const last = async (lastText: string, time: string, unread = true) => { h.chats = [{ ...chat(`Вы: ${lastText}`, time, unread), id: 'c5', type: 'group', lastMine: true, lastText }]; await tick(); return [prepared.status, theirs.status]; };
  expect(await last('chat.taken', '10:10')).toEqual(['pending', 'pending']);
  expect(await last('take.head (master)\n\nТак задумано', '10:11')).toEqual(['pending', 'pending']);
  expect(await last('chat.taken', '10:11', false), 'Teams takes the chat for read as Soroka writes there').toEqual(['pending', 'pending']);
  // the same with the last words known by the list alone; the user's own question there still waits for its answer
  const asked = card('7', { kind: 'nudge' });
  h.chats = [{ ...chat('Вы: chat.taken', '10:12', true), id: 'c5', type: 'group', lastMine: true }];
  await tick();
  expect([prepared.status, theirs.status, asked.status]).toEqual(['pending', 'pending', 'pending']);
  expect(await last('Гляну', '10:13')).toEqual(['answered', 'answered']);
  for (const n of ['5', '6', '7']) delete h.drafts[n];
});

// A toast's Reply shows no files: from there one left the computer unseen (review of 2026-12-27)
test("an agent's draft with files: a new message in its chat gets a card of its own; back from a snooze it is the agent's card again (drafts.ts agentCard), as a reply without files is till a message joins it", async () => {
  const files = [{ path: 'C:\\Звіти\\каса.log', size: 12, at: 1 }];
  const agent: Partial<Draft> = { chatId: 'c3', title: 'Ірина Зразок', note: 'Ірина Зразок', last: '', text: 'Ось лог', kind: 'request', status: 'pending', at: Date.now(), from: 'ai', files };
  h.drafts['3'] = agent;
  h.chats = [{ ...chat('Є лог?', '10:08'), id: 'c3', title: 'Ірина Зразок' }];
  await tick();
  expect([agent.last, agent.kind]).toEqual(['', 'request']);
  h.chats = [];
  const back = async (over: Partial<Draft> = {}) => {
    h.toasts.length = h.cards.length = 0; Object.assign(agent, { remindAt: Date.now() - 1 }, over);
    await tick();
    return [h.cards.slice(), h.toasts.length];
  };
  expect(await back()).toEqual([['3'], 0]);
  delete agent.files;
  expect(await back()).toEqual([['3'], 0]);
  expect(await back({ kind: 'incoming', last: 'Є лог?' })).toEqual([[], 1]);
  // put off for longer than a card's day: back, it has a day again, not gone from under its own card (requestDone)
  h.chats = [{ ...chat('Є лог?', '10:08', false), id: 'c3', title: 'Ірина Зразок' }];
  expect([await back({ kind: 'request', last: '', at: Date.now() - 2 * 86_400_000 }), agent.status]).toEqual([[['3'], 0], 'pending']);
  delete h.drafts['3'];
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

// Teams' own notes («the meeting is over», someone added) come after the last read message, so the local data has the chat
// unread; the drawn list does not. Once the chat was not drawn, a card said the meeting was over, 1.5 hours on (2026-12-29).
test("a note of Teams' own, no one's message, brings no card; the next message does", async () => {
  const { settings } = await import('../src/base');
  settings.groups = true;
  const group = { ...chat('Собрание завершено.', '13:42'), id: 'g1', title: 'Команда каси', type: 'group', lastId: '1000', lastKind: 'Event/Call' };
  h.added.length = 0;
  h.chats = [group, { ...group, id: 'g2', type: 'direct', lastKind: 'ThreadActivity/AddMember' }];
  await tick();
  expect(h.added).toEqual([]);
  h.chats = [{ ...group, preview: 'Олена Приклад: готово', lastId: '2000', lastKind: 'RichText/Html' }];
  await tick();
  expect(h.added).toEqual(['Олена Приклад: готово']);
  settings.groups = false;
});
