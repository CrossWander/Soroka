// store.calls: Teams' call history for missed-call cards. Its own failures never turn the store off (the chats go on being
// read from Teams' data) and are logged once each; records none of which can be read are said once too.
import { beforeEach, expect, test, vi } from 'vitest';

const h = vi.hoisted(() => ({ logs: [] as string[], ops: [] as string[], history: (): unknown => [] }));
vi.mock('../src/base', () => ({ log: (...a: unknown[]) => h.logs.push(a.join(' ')), errorText: (e: Error) => e.message }));
vi.mock('../src/teams', () => ({
  storeRun: async (arg: { op: string }) => {
    h.ops.push(arg.op);
    if (arg.op === 'callHistory') return h.history();
    return { suffix: 's', me: 'me', chats: [{ id: '19:g@thread.v2', type: 'Chat', title: 'G', preview: '', memberIds: [], lastId: '1', lastAt: Date.now(),
      lastFrom: 'me', lastFromName: '', lastText: '', lastKind: 'Text', horizon: 1, mentionsMe: false }], places: {} };
  },
}));
const store = await import('../src/store');
const lines = () => h.logs.filter(l => l.startsWith('store calls'));

beforeEach(() => { store.reset(); h.logs.length = 0; h.ops.length = 0; h.history = () => []; });

test('store.calls: none before the store answers; a failure is logged once per new error and leaves the store on', async () => {
  expect(await store.calls()).toBeNull();
  expect(h.ops).not.toContain('callHistory');
  await store.chats();
  h.history = () => { throw new Error('no store call-history'); };
  expect([await store.calls(), await store.calls()]).toEqual([null, null]);
  expect(store.state()).toBe('ok');
  expect(lines()).toEqual(['store calls: no store call-history']);
  h.history = () => { throw new Error('other'); };
  await store.calls();
  expect(lines()).toHaveLength(2);
});

test('store.calls: records with no id or readable time are logged once', async () => {
  await store.chats();
  h.history = () => [{ id: '', at: '' }, { id: '', at: '' }];
  const got = [await store.calls(), await store.calls()];
  expect(got.map(g => g?.calls.length)).toEqual([2, 2]);
  expect(lines()).toEqual(['store calls: records there, none readable']);
});
