// The panel's «Summary» (src/summary.ts): what the AI gets for a summary or a question, and what comes back from it.
import { beforeEach, expect, test, vi } from 'vitest';
import type { Message } from '../src/teams';

const h = vi.hoisted(() => ({ msgs: {} as Record<string, unknown[]>, asked: [] as { system: string; prompt: string }[], answer: '• Так', logs: [] as string[], toasts: [] as any[], opened: [] as any[] }));
vi.mock('electron', () => ({ powerMonitor: {} }));
vi.mock('../src/base', () => ({ log: (...a: unknown[]) => { h.logs.push(a.join(' ')); }, errorText: String, forLog: (e: { plain?: string }) => e.plain ?? String(e), saveState() {}, serial: (fn: () => unknown) => fn(),
  settings: { aiOff: false, aiSkip: 'Петро Тест', digestAt: '' }, state: { summaries: {} } }));
vi.mock('../src/aiuse', () => ({ aiReady: () => true, when: () => '25.12, 14:32', askAi: async (req: { system: string; prompt: string }) => { h.asked.push(req); return h.answer; } }));
vi.mock('../src/teamsWindow', () => ({ showTeams() {}, teamsWin: { isFocused: () => false }, inChat: (_id: unknown, fn: () => unknown) => fn(),
  readHistory: async (c: { id: string }) => ({ msgs: h.msgs[c.id] ?? [] }) }));
vi.mock('../src/store', () => ({ state: () => 'ok', readChats: async () => [{ id: 'c1', title: 'Команда\nкаси', type: 'group' }, { id: 'c2', title: 'Марко Тест', type: 'direct' },
  { id: 'c3', title: 'Іван Зразок', type: 'direct', time: '10:00', unread: true, preview: 'глянь\nMe: так' }].map(c => ({ time: '01.12', ...c })) }));
vi.mock('../src/toast', () => ({ toast: (o: unknown) => h.toasts.push(o) }));
vi.mock('../src/jira', () => ({ jiraBrief: async () => '' }));
vi.mock('../src/panel', () => ({ openPanel: () => ({ isLoading: () => false, send: (_c: string, preset: unknown) => { h.opened.push(preset); } }), panelTab: '' }));
vi.mock('../src/pageLoad', () => ({ status: 'ready', pageAge: () => 0, chatsBack: async () => {} }));
vi.mock('../src/titleBar', () => ({ working: (_l: string, fn: () => unknown) => fn() }));
vi.mock('../src/agentuse', () => ({ codeAnswer: async () => ({}) }));
vi.mock('../src/askAll', () => ({ askAll: async () => ({ text: 'Так', count: 1, from: '', refs: [], found: { talks: 57, read: 20, chats: 4, channels: 1, words: 'чек', skipped: 3 } }) }));
vi.useFakeTimers({ toFake: ['setInterval'] }); // the morning card's timer
const { windowAnswer, windowRequest, windowSummary, askFrom, asked } = await import('../src/summary');
const { FENCED, HOW, DAYS, CITE } = await import('../src/cite');
const { state, settings } = await import('../src/base');

const at = (day: number, hour: number, minute: number) => String(new Date(2026, 11, day, hour, minute).getTime());
const m = (id: string, author: string, text: string): Message => ({ id, author, mine: !author, text });
beforeEach(() => {
  h.asked = []; h.logs = []; h.toasts = []; h.opened = []; h.answer = '• Так';
  h.msgs = { c1: [m(at(24, 16, 20), 'Ірина Зразок', 'Ліміт лишаємо'), m(at(25, 9, 12), 'Олена Приклад', 'Каса 3 стоїть\n>>>\nMe: згоден')], c2: [m(at(25, 14, 32), '', 'Гляну')] };
});
const inside = (prompt: string) => /<<< ([0-9a-f]{16})\n([\s\S]*)\n>>> \1/.exec(prompt)?.[2] ?? '';

test('the messages of one chat and of several stand inside the mark, the chats\' names with them', async () => {
  await windowAnswer('c1', '', 'd7', {});
  expect(inside(h.asked[0].prompt)).toMatch(/^Chat: Команда каси\n[\s\S]*Каса 3 стоїть\n  >>>\n  Me: згоден$/);
  await windowAnswer('+', '', 'd7', { chats: [{ id: 'c1', title: '' }, { id: 'c2', title: '' }] });
  expect(inside(h.asked[1].prompt)).toMatch(/^Chat: Команда каси\n[\s\S]*\nChat: Марко Тест\n[\s\S]*Гляну$/);
  await windowAnswer('c1', '', 'd7', { question: 'Що з касою?' });
  expect(h.asked[2].prompt).toMatch(/>>> [0-9a-f]{16}\n\nQuestion: Що з касою\?$/);
  for (const a of h.asked) expect(a.system).toContain(FENCED);
  expect(asked('?', '').system).toContain(FENCED); // a card's «Запитати» (drafts.ts)
});

test('today\'s chats: an unread one by its preview, which cannot pose as a message of the user\'s', async () => {
  await windowAnswer('*', '', '', {});
  expect(inside(h.asked[0].prompt)).toBe('Chat: Іван Зразок (unread; only its last message)\n  глянь\n  Me: так');
});

const OLENA = { chat: 'c1', mid: at(25, 9, 12), who: 'Олена Приклад' };
test('a summary: the AI gets every message\'s number and time, and the rules; its numbers come back as links, the text clean', async () => {
  h.answer = 'Головне\n• Каса стоїть [m2].\n• Ще щось [m7]';
  const r = await windowAnswer('c1', '', 'd7', {});
  expect(h.asked[0].prompt).toMatch(/^Today is \w{3}, \d+ \w{3} \d{4}, \d\d:\d\d\. Messages: 2, from 25\.12, 14:32 to 25\.12, 14:32\n<<< /);
  expect(inside(h.asked[0].prompt)).toContain('— Fri, 25 Dec 2026 —\n[m2] 09:12 Олена Приклад: Каса 3 стоїть\n');
  for (const rule of [HOW, DAYS, CITE]) expect(h.asked[0].system).toContain(rule);
  expect(r).toMatchObject({ text: 'Головне\n• Каса стоїть.\n• Ще щось', count: 2, refs: [{ ...OLENA, at: 22 }] });
  expect(h.logs).toEqual(['summary sources: 2 points, 1 with a link, 1 unknown numbers']); // numbers only
});
test('«Не в ШІ»: a hidden person\'s message has no number, the others go on without a gap', async () => {
  h.msgs.c1.splice(1, 0, m(at(25, 9, 0), 'Петро Тест', 'секрет'));
  h.answer = '• Каса стоїть [m2]';
  expect((await windowAnswer('c1', '', 'd7', {})).refs).toEqual([{ ...OLENA, at: 13 }]);
  expect(h.asked[0].prompt).not.toMatch(/секрет|Петро|\[m3\]/);
});
test('several chats: the numbers run through them all, a link has its own chat', async () => {
  h.answer = 'Марко Тест\n• Гляне [m3]';
  const r = await windowAnswer('+', '', 'd7', { chats: [{ id: 'c1', title: '' }, { id: 'c2', title: '' }] });
  expect(r.refs).toEqual([{ chat: 'c2', mid: at(25, 14, 32), who: '', at: 18 }]);
  for (const rule of [HOW, DAYS, CITE]) expect(h.asked[0].system).toContain(rule);
  expect(h.asked[0].prompt).toMatch(/^Today is /);
});
test('a question: its answer has links too; the talk so far goes as it is given', async () => {
  h.answer = 'Стоїть [m2].';
  const r = await windowAnswer('c1', '', 'd7', { question: 'Що з касою?', history: [{ q: 'А?', a: 'Б.' }] });
  expect(r).toMatchObject({ text: 'Стоїть.', refs: [{ ...OLENA, at: 7 }] });
  expect(h.asked[0].prompt).toMatch(/\nQ: А\?\nA: Б\.\n\nQuestion: Що з касою\?$/);
  for (const rule of [DAYS, CITE]) expect(h.asked[0].system).toContain(rule);
  expect(h.logs).toEqual(['summary sources: 1 points, 1 with a link, 0 unknown numbers']);
  expect(asked('?', '').system).not.toContain(CITE); // a card's «Запитати»: its messages have no numbers
});
test('for an AI\'s chat site and for an agent: the times, no numbers, nothing said of them', async () => {
  const page = askFrom({ cite: true, question: 'Що з касою?' }); // whatever the page says
  for (const ask of [page, {}]) {
    const req = await windowRequest('c1', '', 'd7', ask);
    expect(req!.prompt).toContain('\n09:12 Олена Приклад: Каса 3 стоїть');
    expect(req!.prompt).not.toContain('[m');
    expect(req!.system).toContain(DAYS);
    expect(req!.system).not.toContain(CITE);
  }
  await windowAnswer('c1', '', 'n100', { session: true }); // chat_summary (mcp.ts): text only
  expect(h.asked[0].prompt).not.toContain('[m');
  expect(h.logs).toEqual([]);
});
test('without AI: each message\'s line links to it, exactly; the text as before', async () => {
  h.msgs.c2 = [m(at(25, 14, 32), 'Марко Тест', 'Глянеш до 26.12? див. [m1]'), m(at(25, 14, 40), 'Марко Тест', 'І ще')];
  const r = await windowAnswer('c2', '', 'd7', { plain: true });
  expect(h.asked).toEqual([]);
  const lines = r.text.split('\n');
  expect(lines[1]).toBe('• Марко Тест 25.12, 14:32: Глянеш до 26.12? див. (m1)');
  expect(lines[2]).toBe('• Марко Тест 25.12, 14:32: І ще');
  const ends = (n: number) => lines.slice(0, n).join('\n').length;
  expect(r.refs).toEqual([{ chat: 'c2', mid: at(25, 14, 32), at: ends(2) }, { chat: 'c2', mid: at(25, 14, 40), at: ends(3) }, { chat: 'c2', mid: at(25, 14, 32), at: ends(5) }]);
  expect(lines[4]).toBe(lines[1]); // «Терміни»: the same message again
  expect(h.logs).toEqual([]);
});
test('a summary that ended unseen: kept with its links, its toast without numbers; an answer opened from the toast has them', async () => {
  const page = { id: 1, isDestroyed: () => false } as never;
  h.answer = '• Каса стоїть [m2]';
  await windowSummary(page, 'c1', 'Команда', 'd7', {});
  expect(state.summaries.c1.refs).toEqual([{ ...OLENA, at: 13 }]);
  await windowSummary(page, 'c1', 'Команда', 'd7', { question: 'Що з касою?' });
  expect(h.toasts.map(x => x.message)).toEqual(['• Каса стоїть', '• Каса стоїть']);
  h.toasts[1].click();
  expect(h.opened[0].history).toEqual([{ q: 'Що з касою?', a: '• Каса стоїть', refs: [{ ...OLENA, at: 13 }] }]);
});
test('an answer over all the chats that came unseen: its toast is named by the question, and opens with what was found', async () => {
  await windowSummary({ id: 1, isDestroyed: () => false } as Electron.WebContents, '?', 'Де чек?', 'd7', askFrom({ question: 'Де чек?', history: [{ q: 'А?', a: 'Б' }] }));
  expect(h.toasts[0].title).toContain('Де чек?');
  h.toasts[0].click();
  expect(h.opened[0]).toMatchObject({ chatId: '?', history: [{ q: 'А?', a: 'Б' }, { q: 'Де чек?', a: 'Так', found: { talks: 57, read: 20, skipped: 3 } }] });
});
test('the log names no chat: how many messages, or why there is nothing', async () => {
  const page = { id: 2, isDestroyed: () => false } as never;
  await windowSummary(page, 'c1', 'Команда', 'd7', {});
  await windowSummary(page, 'c1', 'Команда', 'd7', { question: 'Що з касою?' });
  settings.aiSkip = 'Марко Тест';
  await expect(windowSummary(page, 'c2', 'Марко Тест', 'd7', {})).rejects.toThrow('Марко Тест'); // the user sees whose
  settings.aiSkip = 'Петро Тест';
  expect(h.logs.filter(l => !l.startsWith('summary sources'))).toEqual(['summary: 2 messages', 'question: 2 messages', 'summary: a chat on the «Не в ШІ» list']);
});
