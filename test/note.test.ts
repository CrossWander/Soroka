// An agent's note into the user's own chat (asks.ts note): sent without opening it (sendDirect.ts), 20 an hour at most; one Teams did
// not confirm goes to the agent as an error and does not count
import { beforeEach, expect, test, vi } from 'vitest';

const h = vi.hoisted(() => ({ sent: [] as unknown[][], fail: undefined as Error | undefined }));
vi.mock('../src/base', () => ({ log() {}, errorText: String, saveState() {}, serial: (fn: () => unknown) => fn(), state: { drafts: {} } }));
vi.mock('../src/i18n', () => ({ t: (k: string, p?: { project: string; text: string }) => (p ? `${p.project}: ${p.text}` : k) }));
vi.mock('../src/store', () => ({ state: () => 'ok', chats: async () => [{ id: 'c1', type: 'direct' }, { id: '48:notes', title: 'Я', type: 'self' }] }));
vi.mock('../src/sendDirect', () => ({ sendTo: async (c: { id: string }, text: string) => { if (h.fail) throw h.fail; h.sent.push([c.id, text]); } }));
vi.mock('../src/pageLoad', () => ({ status: 'ready' }));
for (const m of ['teams', 'teamsWindow', 'filters', 'toast', 'drafts', 'panel']) vi.doMock(`../src/${m}`, () => ({}));
vi.useFakeTimers();
const { note } = await import('../src/asks');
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
