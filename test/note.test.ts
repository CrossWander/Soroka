// An agent's note into the user's own chat (asks.ts note): by Teams' own command, no chat opened (sendDirect.ts); typed as
// before when that command is not there; never typed after a send Teams did not confirm.
import { beforeEach, expect, test, vi } from 'vitest';

const h = vi.hoisted(() => ({ did: [] as unknown[][], direct: (async () => true) as () => Promise<boolean> }));
vi.mock('../src/base', () => ({ log() {}, errorText: String, saveState() {}, serial: (fn: () => unknown) => fn(), state: { drafts: {} } }));
vi.mock('../src/i18n', () => ({ t: (k: string, p?: { project: string; text: string }) => (p ? `${p.project}: ${p.text}` : k) }));
vi.mock('../src/store', () => ({ state: () => 'ok', chats: async () => [{ id: 'c1', type: 'direct' }, { id: '48:notes', title: 'Я', type: 'self' }] }));
vi.mock('../src/teamsWindow', () => ({ openInTeams() {}, readsChat() {}, readHistory() {}, inChat: (id: string, fn: () => unknown) => { h.did.push(['opened', id]); return fn(); } }));
vi.mock('../src/teamsSend', () => ({ send: async (c: { id: string }, text: string) => { h.did.push(['typed', c.id, text]); } }));
vi.mock('../src/sendDirect', () => ({ sendDirect: (c: { id: string }, text: string) => { h.did.push(['direct', c.id, text]); return h.direct(); } }));
vi.mock('../src/filters', () => ({}));
vi.mock('../src/pageLoad', () => ({ status: 'ready' }));
vi.mock('../src/toast', () => ({}));
for (const m of ['teams', 'drafts', 'panel']) vi.doMock(`../src/${m}`, () => ({}));
vi.useFakeTimers();
const { note } = await import('../src/asks');
beforeEach(() => { h.did.length = 0; h.direct = async () => true; });

test('a note goes by Teams\' own command, no chat opened', async () => {
  await note('готово', 'soroka');
  expect(h.did).toEqual([['direct', '48:notes', 'soroka: готово']]);
});

test('without that command it is typed as before', async () => {
  h.direct = async () => false;
  await note('готово', 'soroka');
  expect(h.did).toEqual([['direct', '48:notes', 'soroka: готово'], ['opened', '48:notes'], ['typed', '48:notes', 'soroka: готово']]);
});

test('a send Teams did not confirm goes to the agent as an error, nothing typed', async () => {
  h.direct = async () => { throw new Error('unsure'); };
  await expect(note('готово', 'soroka')).rejects.toThrow('unsure');
  expect(h.did).toHaveLength(1);
});
