// «↗ Агент» on a channel post (src/agentuse.ts postToAgent): «Взяв у роботу» goes into its thread at once, with no question (the
// user, 2026-12-24: «если нажал на кнопку агенту - сразу отправляй»), unless someone took the post or the hand-off failed.
import { beforeEach, expect, test, vi } from 'vitest';

type M = { id: string; author: string; mine: boolean; text: string };
const h = vi.hoisted(() => ({ thread: null as M[] | null, did: [] as unknown[][], launch: null as Error | null, send: null as Error | null,
  files: [] as { name: string; data: string }[], prompt: '', access: false, agent: 'a', settings: { projectDir: '.', agent: 'a', workStyle: '', takenText: '' } }));
vi.mock('electron', () => ({ app: { isPackaged: true }, dialog: {} }));
vi.mock('../src/base', () => ({ log() {}, errorText: (e: Error) => e.message, handle() {}, logged: (_n: string, f: unknown) => f, saveState() {}, serial: (f: () => unknown) => f(),
  state: { aiKept: {} }, settings: h.settings }));
vi.mock('../src/i18n', () => ({ t: (k: string, p: Record<string, string> = {}) => [k, ...Object.values(p)].join(' ') }));
vi.mock('../src/store', () => ({ place: async () => 'Команда · Загальний', postThread: async () => h.thread, state: () => 'ok' }));
vi.mock('../src/teams', () => ({ postPictures: async () => [], imageData: async () => [], history: async () => h.thread }));
vi.mock('../src/sendDirect', () => ({ sendTo: async (c: { id: string }, text: string, _files?: unknown, _quote?: unknown, post?: string) => { if (h.send) throw h.send; h.did.push(['reply', c.id, post, text]); } }));
vi.mock('../src/filters', () => ({ notToAi() {}, forAi: (m: unknown) => m, skippedAuthor: () => false }));
vi.mock('../src/toast', () => ({ toast: (o: { title: string; message: string; actions?: unknown }) => { h.did.push(['toast', o.title, o.message, ...(o.actions ? ['asks'] : [])]); }, keepCard() {} }));
vi.mock('../src/agents', () => ({ detectAgents: () => [{ id: h.agent, name: 'Claude' }], launch: async (_id: string, _dir: string, prompt: string) => { if (h.launch) throw h.launch; h.prompt = prompt; h.did.push(['launch']); } }));
vi.mock('../src/handoff', () => ({ cleanHandoffs() {}, findMarks: () => ({}), markNames: () => [], renderChat: () => 'the chat', sinceAgent: () => ({}),
  writeHandoff: (files: { name: string; data: string }[]) => { h.files = files; return 'no-such-folder'; }, agentPrompt: (...a: unknown[]) => a.join(' ') }));
vi.mock('../src/agentAccess', () => ({ applyAccess: async () => ({}), replyBack: () => 'draft_reply', tellsAgent: () => h.access }));
vi.mock('../src/accessRun', () => ({ accessFound: () => [], runAccess() {} }));
vi.mock('../src/teamsWindow', () => ({ inChat: async (_id: unknown, f: () => unknown) => f() }));
vi.mock('../src/titleBar', () => ({ working: async (_t: string, f: () => unknown) => f() }));
vi.mock('../src/aiuse', () => ({ cardToAi() {}, when: () => '' }));
for (const m of ['claude', 'teamsUi', 'summary', 'main']) vi.doMock(`../src/${m}`, () => ({}));
const { postToAgent, toAgent } = await import('../src/agentuse');
const { isHanded, sinceFor } = await import('../src/later');

const CONV = '19:c@thread.tacv2', ref = { conv: CONV, mid: '1000', total: 0 }, post: M = { id: '1000', author: 'Олена', mine: false, text: 'Ціна 0 грн' };
beforeEach(() => { h.thread = [post]; h.did = []; h.launch = h.send = null; h.access = false; h.agent = 'a'; h.settings.workStyle = h.settings.takenText = ''; });

test('a post nobody took: handed over, then the mark into its thread, no question asked', async () => {
  await postToAgent(ref);
  expect(h.did).toEqual([['launch'], ['toast', 'card.agentDone Claude', 'Команда · Загальний'], ['reply', CONV, '1000', 'post.taken'], ['toast', 'toast.sent', 'Команда · Загальний: post.taken']]);
});
// 2026-12-24: «добавил текст и возможность выбора эмодзи … чтобы можно было задавать кастомно»
test('the mark in the user\'s own words', async () => {
  h.settings.takenText = '💪 Беру, до вечора відпишу';
  await postToAgent(ref);
  expect(h.did.slice(2)).toEqual([['reply', CONV, '1000', '💪 Беру, до вечора відпишу'], ['toast', 'toast.sent', 'Команда · Загальний: 💪 Беру, до вечора відпишу']]);
});
test('pressed twice at once: one hand-off, one mark', async () => {
  await Promise.all([postToAgent(ref), postToAgent(ref)]);
  expect(h.did.filter(d => d[0] !== 'toast')).toEqual([['launch'], ['reply', CONV, '1000', 'post.taken']]);
});
test('taken by a colleague or by the user, or not handed over: no mark', async () => {
  for (const r of [{ author: 'Марко Тест', mine: false, text: 'Взяв у роботу' }, { author: 'Я', mine: true, text: 'Дивлюсь' }]) {
    h.thread = [post, { id: '1001', ...r }];
    await postToAgent(ref);
  }
  h.thread = [post]; h.launch = new Error('no editor');
  await postToAgent(ref);
  expect(h.did.filter(d => d[0] === 'reply')).toEqual([]);
  expect(h.did.at(-1)).toEqual(['toast', 'Команда · Загальний', 'no editor']);
});
test('from a card of Soroka\'s own look (quiet): what kept it goes back to the card, no toast', async () => {
  h.launch = new Error('no editor');
  await expect(postToAgent(ref, true)).rejects.toThrow('no editor');
  expect(h.did.filter(d => d[0] === 'toast')).toEqual([]);
  h.launch = null; h.did = [];
  await postToAgent(ref, true); // the failed one holds nothing up
  expect(h.did[0]).toEqual(['launch']);
});
test('the mark not sent: said so, the hand-off stands; what comes from the press on is news to the agent\'s reply', async () => {
  vi.useFakeTimers({ now: 5_000_000 });
  h.send = new Error('the box is taken');
  const done = postToAgent(ref);
  vi.setSystemTime(5_010_000); // the agent took 10 s to open
  await done;
  vi.useRealTimers();
  expect(h.did.at(-1)).toEqual(['toast', 'Команда · Загальний', 'post.takenFailed: the box is taken']);
  expect(sinceFor(`post:${CONV}/1000`)).toBe(5_000_000);
});
// 2026-12-24: the request went in a link of ~2048 characters, a Cyrillic letter 6 of them: a question past some 60 letters did not fit
test('a question to the agent goes whole into task.md next to the chat, not into the request; nothing to say, no file', async () => {
  const question = 'Чому ціна нуль? '.repeat(30).trim(), chat = { chatId: 'c1', title: 'Олена', period: 'q' };
  await toAgent({ ...chat, question });
  expect(h.files).toEqual([{ name: 'chat.md', data: 'the chat' }, { name: 'task.md', data: `agent.taskAsk\n${question}\n` }]);
  expect(h.prompt).toContain('agent.promptTask');
  expect(h.prompt).not.toContain('Чому');
  await toAgent(chat);
  expect(h.files.map(f => f.name)).toEqual(['chat.md']);
  expect(h.prompt).not.toContain('agent.promptTask');
});
// 2026-12-24: «анализировать ответы пользователя чтобы примерно ориентироваться в каком стиле отвечать через агента»
test('an agent that can answer gets how to, and the way the user answers at work, in task.md', async () => {
  h.access = true;
  await postToAgent(ref);
  expect(h.files[1]).toEqual({ name: 'task.md', data: expect.stringMatching(/^agent\.taskReply\n/) });
  h.settings.workStyle = '- Починає з причини';
  await toAgent({ chatId: 'c1', title: 'Олена', period: 'q', question: 'Чому?' });
  expect(h.files[1].data).toBe('agent.taskAsk\nЧому?\n\nagent.taskReply\n\nagent.taskStyle\n- Починає з причини\n');
  expect(h.prompt).toMatch(/agent\.promptTask.*draft_reply/);
});
// 2026-12-25: «смотреть что происходит в посте, какие комментарии оставляются и сообщать сразу в чате пока работаешь»
test('an agent with Soroka\'s tools follows the post it was given: Claude Code by a command, another by reading it again; a chat it does not', async () => {
  h.access = true;
  await postToAgent(ref);
  expect(h.files[1].data).toBe(`agent.taskReply\n\nagent.taskLook post:${CONV}/1000\n`);
  for (h.agent of ['claude-vscode', 'claude-terminal']) {
    await postToAgent(ref);
    expect(h.files[1].data).toMatch(/^agent\.taskReply\n\nagent\.taskWatch "[^"\\]*node[^"\\]*" --mcp --watch-post "post:19:c@thread\.tacv2\/1000"\n$/); // quotes and forward slashes: Bash runs it
  }
  await toAgent({ chatId: 'c1', title: 'Олена', period: 'q' });
  expect(h.files[1].data).toBe('agent.taskReply\n');
  h.access = false;
  await postToAgent(ref);
  expect(h.files.map(f => f.name)).toEqual(['chat.md']);
});
test('the reply told to go is asked about in the agent\'s session only where the hand-off went through', async () => {
  h.launch = new Error('no editor');
  await postToAgent({ ...ref, mid: '2000' });
  expect(isHanded(`post:${CONV}/2000`)).toBe(false);
  h.launch = null;
  await postToAgent({ ...ref, mid: '2000' });
  expect(isHanded(`post:${CONV}/2000`)).toBe(true);
});
