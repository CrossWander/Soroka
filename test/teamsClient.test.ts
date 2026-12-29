// Teams' own data asked through its client (src/teamsClient.ts), with a stand-in of its React context: the calls it has
// (src/teamsCalls.ts callStates).
import { beforeEach, expect, test, vi } from 'vitest';

const h = vi.hoisted(() => ({ asked: [] as any[], answer: undefined as unknown as () => unknown, client: true }));
vi.mock('../src/teams', async () => ({ ...(await vi.importActual<object>('../src/teams')),
  run: async (fn: unknown, arg: unknown) => {
    const value = h.client ? { client: { mutate() {}, query: async (o: unknown) => { h.asked.push(o); return h.answer(); } } } : {};
    vi.stubGlobal('document', { querySelector: () => ({ __reactFiber$x: { memoizedProps: { value }, return: null } }) });
    return JSON.parse(JSON.stringify(await (0, eval)(`(${fn})(${JSON.stringify(arg)})`)));
  } }));
const { operation } = await import('../src/teamsClient');
const { callStates } = await import('../src/teamsCalls');

beforeEach(() => { h.asked.length = 0; h.client = true; });

test('a field with nothing under it is asked for without a selection', () => {
  const field = (o: any) => o.definitions[0].selectionSet.selections[0];
  expect('selectionSet' in field(operation('query', 'A', 'windowingMode', {}, []))).toBe(false);
  expect(field(operation('query', 'A', 'getAllCalls', {}, ['id'])).selectionSet.selections).toHaveLength(1);
});

test('the calls Teams has: their states, one being left or over is none', async () => {
  h.answer = () => ({ data: { getAllCalls: [{ id: '1', state: 3 }, { id: '2', state: 6 }, { id: '3', state: 7 }, { id: '4', state: 10 }] } });
  expect(await callStates()).toEqual([3, 10]);
  expect(h.asked[0].fetchPolicy).toBe('no-cache'); // the calls of now, not of its last answer
  h.answer = () => ({ data: { getAllCalls: [] } });
  expect(await callStates()).toEqual([]);
});

test('Teams not saying is not "no calls"', async () => {
  h.answer = () => { throw new Error('no such field'); };
  expect(await callStates()).toBe(null);
  h.answer = () => ({ data: {} });
  expect(await callStates()).toBe(null);
  h.client = false;
  expect(await callStates()).toBe(null);
});
