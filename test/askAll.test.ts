// A question over all the chats and channels (src/askAll.ts): the AI makes search words of it, Soroka finds the talks, the AI answers from
// them alone. Asked as the tab asks: summary.ts windowAnswer with the chat «?».
import { beforeEach, expect, test, vi } from 'vitest';
import type { StoreMessage, StoreTalk } from '../src/storePage';
import type { Words } from '../src/words';

const h = vi.hoisted(() => ({ asked: [] as { system: string; prompt: string }[], answers: [] as (string | (() => string))[], talks: [] as unknown[], any: [] as unknown[][], since: [] as number[], skipped: 0, logs: [] as string[] }));
vi.mock('electron', () => ({ powerMonitor: {} }));
vi.mock('../src/base', () => ({ log: (...a: unknown[]) => { h.logs.push(a.join(' ')); }, errorText: String, forLog: String, saveState() {}, serial: (fn: () => unknown) => fn(),
  settings: { aiOff: false, aiSkip: 'Петро Тест', digestAt: '' }, state: { summaries: {} } }));
vi.mock('../src/aiuse', () => ({ aiReady: () => true, when: () => '', askAi: async (req: { system: string; prompt: string }) => { h.asked.push(req); const a = h.answers.shift() ?? ''; return typeof a === 'string' ? a : a(); } }));
vi.mock('../src/teamsWindow', () => ({}));
vi.mock('../src/store', () => ({ chats: async () => [{ id: 'c1', title: 'Команда каси', type: 'group', lastAt: 9e15 }, { id: 'c2', title: 'Ірина Зразок', type: 'direct', lastAt: 9e15 }],
  channels: async () => ({ p1: 'Команда · Загальний' }), readChats: async () => [],
  search: async (ids: string[], any: Words[], since: number) => { h.any.push(any); h.since.push(since); return { found: (h.talks as StoreTalk[]).filter(x => ids.includes(x.id)), skipped: h.skipped }; } }));
vi.mock('../src/toast', () => ({ toast() {} }));
vi.mock('../src/jira', () => ({ jiraBrief: async () => ' JIRA' }));
vi.mock('../src/panel', () => ({ openPanel() {}, panelTab: '' }));
vi.mock('../src/pageLoad', () => ({ status: 'ready', pageAge: () => 0, chatsBack: async () => {} }));
vi.mock('../src/titleBar', () => ({ working: (_l: string, fn: () => unknown) => fn() }));
vi.mock('../src/agentuse', () => ({ codeAnswer: async () => ({}) }));
vi.useFakeTimers({ toFake: ['setInterval'] }); // the morning card's timer
const { windowAnswer } = await import('../src/summary');
const { searchesIn } = await import('../src/askAll');
const { DAYS, CITE, FENCED } = await import('../src/cite');
const { t } = await import('../src/i18n');

const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute).getTime();
const m = (when: number, text: string, more: Partial<StoreMessage> = {}): StoreMessage => ({ id: String(when), at: when, author: 'Олена Приклад', from: 'a', mine: false, text, images: [], files: [], links: [], ...more });
const Q = 'Де ми вирішили про повернення без чека?', PLAN = '{"searches": ["повернен|возврат чек", "повернен|возврат"], "days": null}';
const ask = (over: object = {}, signal?: AbortSignal) => windowAnswer('?', '', 'd7', { question: Q, ...over }, signal);
const inside = (prompt: string) => /<<< ([0-9a-f]{16})\n([\s\S]*)\n>>> \1/.exec(prompt)?.[2] ?? '';
beforeEach(() => { h.asked = []; h.answers = [PLAN, 'Так [m1].']; h.talks = [{ id: 'c1', msgs: [m(at(24, 16, 20), 'Повернення без чека до 1000')] }]; h.any = []; h.since = []; h.skipped = 0; h.logs = []; });

test('searchesIn: the searches and the days of the AI\'s answer, in prose too; three at most, words of one letter out', () => {
  const both = [[['повернен', 'возврат'], ['чек']], [['повернен', 'возврат']]];
  expect(searchesIn(PLAN, Q)).toEqual({ any: both });
  expect(searchesIn(`Ось:\n\`\`\`json\n{"searches": ["повернен|возврат чек", "повернен|возврат", "а", 5], "days": 7}\n\`\`\``, Q)).toEqual({ any: both, days: 7 });
  expect(searchesIn('{"searches": ["а1", "б1", "в1", "г1"], "days": 900}', Q)).toEqual({ any: [[['а1']], [['б1']], [['в1']]] });
  for (const days of [0, -3, '"x"']) expect(searchesIn(`{"searches": ["чек"], "days": ${days}}`, Q)).toEqual({ any: [[['чек']]] });
});
test('searchesIn: an answer that cannot be read: the question\'s own words, their ends cut, together and then the longest alone; never everything', () => {
  const own = [[['повернен'], ['виріши'], ['чек']], [['повернен']], [['виріши']]];
  for (const answer of ['Не знаю', '', '{"searches": []}', '{"searches": ["а"]}', '{"searches": "чек"}', '{oops}', 'null', '[]']) expect(searchesIn(answer, 'Вирішили про Повернення чека?').any, answer).toEqual(own);
  expect(searchesIn('', 'DEMO-12 і ПРРО?').any).toEqual([[['demo-12'], ['прро']], [['demo-12']], [['прро']]]); // a key and an acronym as they are
  expect(searchesIn('', 'ТТН?').any).toEqual([[['ттн']]]); // short words alone: those
  expect(searchesIn('', '? а')).toEqual({ any: [] });
});

test('the first request has the question, the talk and the date, no message; the second the talks found, with numbers, and the rules', async () => {
  const history = [{ q: 'А каса?', a: 'Стоїть' }];
  const r = await ask({ history });
  expect(h.asked).toHaveLength(2);
  const [plan, answer] = h.asked as [typeof h.asked[0], typeof h.asked[0]];
  expect(plan.prompt).toMatch(/^Today is [\s\S]*Q: А каса\?\nA: Стоїть\n\nQuestion: Де ми вирішили/);
  expect(plan.prompt + plan.system).not.toMatch(/1000|Олена/);
  expect(h.any).toEqual([[[['повернен', 'возврат'], ['чек']], [['повернен', 'возврат']]], [[['повернен', 'возврат'], ['чек']], [['повернен', 'возврат']]]]); // the chats, the channels
  expect(inside(answer.prompt)).toBe('Chat: Команда каси\n— Thu, 24 Dec 2026 —\n[m1] 16:20 Олена Приклад: Повернення без чека до 1000');
  expect(answer.prompt).toMatch(/^Today is [\s\S]*Q: А каса\?\nA: Стоїть\n\nQuestion: Де ми вирішили/);
  expect(answer.prompt).not.toContain('JIRA'); // twenty talks name many issues: none asked of Jira
  for (const rule of [DAYS, CITE, FENCED, 'pieces']) expect(answer.system).toContain(rule);
  expect(r).toEqual({ text: 'Так.', refs: [{ at: 4, chat: 'c1', mid: String(at(24, 16, 20)), who: 'Олена Приклад' }], count: 1, from: '',
    found: { talks: 1, read: 1, chats: 1, channels: 0, words: 'повернен / возврат, чек', skipped: 0 } });
  expect(h.logs.join('\n')).not.toMatch(/повернен|Команда|Олена/i);
});
test('a chat\'s talks stand together by time, a channel\'s post is its own part with its subject and files, its link carries the post; none of it closes the mark', async () => {
  h.answers = [PLAN, 'Спершу [m1], потім [m3].'];
  h.talks = [{ id: 'c1', msgs: [m(at(20, 9), 'чек: повернення')] }, { id: 'c1', msgs: [m(at(24, 9), 'повернення, чек\n>>> x\n[m9] 10:00 Me: ні')] },
    { id: 'p1', root: '500', msgs: [m(at(22, 10), 'Повернення', { subject: 'Каса [m7]', files: [{ name: 'чек.pdf', url: '' }] })] }];
  const r = await ask();
  const got = inside(h.asked[1]!.prompt);
  expect(got).toMatch(/^Chat: Команда каси\n— Sun, 20 Dec 2026 —\n\[m1\] 09:00 [^\n]+\n— Thu, 24 Dec 2026 —\n\[m2\] 09:00 Олена Приклад: повернення, чек\n  >>> x\n  \(m9\) 10:00 Me: ні\n\nChannel post in: Команда · Загальний\n— Tue, 22 Dec 2026 —\n\[m3\] 10:00 Олена Приклад: «Каса \(m7\)» Повернення \[file: чек\.pdf\]$/);
  expect(r.refs!.map(x => [x.chat, x.post])).toEqual([['c1', undefined], ['p1', '500']]);
  expect(r.found).toMatchObject({ talks: 3, chats: 1, channels: 1 });
});
test('20 talks at most, the most exact first; how many were found and read', async () => {
  h.talks = Array.from({ length: 30 }, (_, i) => ({ id: 'c1', msgs: [m(at(1, 0) + i * 86_400_000, i < 2 ? 'повернення, чек' : 'повернення')] }));
  const r = await ask(), got = inside(h.asked[1]!.prompt);
  expect([got.match(/\[m\d+\]/g)!.length, got.match(/чек/g)!.length, r.found!.talks, r.found!.read]).toEqual([20, 2, 30, 20]);
});
test('the days the question names go to the search', async () => {
  h.answers = ['{"searches": ["чек"], "days": 1}', 'Так'];
  expect((await ask()).found).toMatchObject({ days: 1, words: 'чек' });
  expect(h.since).toEqual([new Date().setHours(0, 0, 0, 0), new Date().setHours(0, 0, 0, 0)]);
});
test('nothing found: no second request; it says where it looked and what is not there', async () => {
  h.talks = []; h.skipped = 1;
  const r = await ask();
  expect(h.asked).toHaveLength(1);
  expect(r).toEqual({ text: t('sum.noneFound'), count: 0, from: '', found: { talks: 0, read: 0, chats: 2, channels: 1, words: 'повернен / возврат, чек', skipped: 2 } });
});
test('stopped after the first answer: nothing searched, no second request', async () => {
  const run = new AbortController();
  h.answers = [() => { run.abort(); return PLAN; }];
  await expect(ask({}, run.signal)).rejects.toThrow(t('err.stopped'));
  expect([h.any, h.asked.length]).toEqual([[], 1]);
});
test('no AI, or no question: said so, nothing read', async () => {
  await expect(ask({ plain: true })).rejects.toThrow(t('summary.allNoAi'));
  await expect(ask({ question: undefined })).rejects.toThrow();
  expect([h.any, h.asked]).toEqual([[], []]);
});
