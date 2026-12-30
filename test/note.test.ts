// An agent's note into the user's own chat (asks.ts note): sent without opening it (sendDirect.ts), 20 an hour at most; one Teams did
// not confirm goes to the agent as an error and does not count
import { beforeEach, expect, test, vi } from 'vitest';

const h = vi.hoisted(() => ({ added: [] as object[], sent: [] as unknown[][], fail: undefined as Error | undefined }));
vi.mock('../src/base', () => ({ log() {}, errorText: String, saveState() {}, serial: (fn: () => unknown) => fn(), state: { drafts: {} } }));
vi.mock('../src/i18n', () => ({ t: (k: string, p?: { project: string; text: string }) => (p ? `${p.project}: ${p.text}` : k) }));
vi.mock('../src/store', () => ({ state: () => 'ok', chats: async () => [{ id: 'c1', type: 'direct' }, { id: '48:notes', title: 'Я', type: 'self' }] }));
vi.mock('../src/sendDirect', () => ({ sendTo: async (c: { id: string }, text: string) => { if (h.fail) throw h.fail; h.sent.push([c.id, text]); } }));
vi.mock('../src/pageLoad', () => ({ status: 'ready' }));
vi.mock('../src/drafts', () => ({ addDraft: (d: object) => { h.added.push(d); return '5'; }, agentCard: (n: string) => { h.added.push([n]); } }));
for (const m of ['teams', 'teamsWindow', 'filters', 'toast', 'panel']) vi.doMock(`../src/${m}`, () => ({}));
vi.useFakeTimers();
const { ask, note } = await import('../src/asks');
beforeEach(() => { h.sent.length = 0; h.fail = undefined; vi.advanceTimersByTime(3_600_001); });

test('a note goes into the user\'s own chat, signed with its project', async () => {
  await note('готово', 'soroka');
  expect(h.sent).toEqual([['48:notes', 'soroka: готово']]);
});

test('20 an hour; one not confirmed is told to the agent and does not count', async () => {
  h.fail = new Error('unsure');
  await expect(note('готово', 'soroka')).rejects.toThrow('unsure');
  h.fail = undefined;
  for (let i = 0; i < 20; i++) await note(`${i}`, 'soroka');
  await expect(note('21', 'soroka')).rejects.toThrow('err.noteLimit');
  expect(h.sent).toHaveLength(20);
});

// Its «Надіслати» looks at the chat first, as an agent's reply does (drafts.ts sendDraft): what came since the question was made holds it
test('a question to a colleague: a card of its own, from now on, with the line that tells its chat from one titled alike', () => {
  expect(ask({ id: 'c1', title: 'Олена Приклад', preview: 'ок' } as Parameters<typeof ask>[0], 'Коли реліз?', 'soroka', 'Особистий чат: Олена Приклад', 'Чатів із такою назвою 2')).toBe('5');
  expect(h.added).toEqual([expect.objectContaining({ chatId: 'c1', text: 'Коли реліз?', since: Date.now(), to: 'Особистий чат: Олена Приклад', alike: 'Чатів із такою назвою 2', ask: { project: 'soroka', question: 'Коли реліз?', at: Date.now() } }), ['5']]);
});
