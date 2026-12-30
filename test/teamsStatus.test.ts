// The user's own status (teamsStatus.ts): the page's script runs here against a stand-in of Teams' client.
import { beforeEach, expect, test, vi } from 'vitest';
import { statusLook } from '../src/shared/status';

const h = vi.hoisted(() => ({ logs: [] as string[], asked: [] as unknown[], said: 'PresenceSuccess', now: { availability: 'Available', activity: 'Available' } as object | null, lost: false, unread: false, hold: null as Promise<void> | null }));
vi.mock('../src/base', () => ({ log: (...a: unknown[]) => { h.logs.push(a.join(' ')); }, errorText: (e: Error) => e.message }));
vi.mock('../src/teams', () => ({ run: async (fn: unknown, arg: unknown) => {
  const field = (o: any) => o.definitions[0].selectionSet.selections[0].name.value;
  const client = { query: async (o: { query: unknown }) => { if (h.unread) throw new Error('Network error'); return {  data: { [field(o.query)]: { id: 'u', presence: h.now } } }; },
    mutate: async ({ mutation, variables }: { mutation: unknown; variables: unknown }) => { h.asked.push([field(mutation), variables]); return { data: { setPresence: { __typename: h.said } } }; } };
  vi.stubGlobal('document', { querySelector: () => (h.lost ? null : { __reactFiber$x: { memoizedProps: { value: { client } }, return: null } }) });
  const hold = h.hold, said = JSON.parse(JSON.stringify(await (0, eval)(`(${fn})(${JSON.stringify(arg)})`)));
  await hold;
  return said;
} }));
const m = await import('../src/teamsStatus');
beforeEach(() => { h.logs.length = h.asked.length = 0; h.said = 'PresenceSuccess'; h.lost = h.unread = false; h.hold = null; h.now = { availability: 'Available', activity: 'Available' }; });

test('read: what Teams says; not known where it says nothing or its client is not in the page', async () => {
  h.now = { availability: 'Busy', activity: 'InACall' };
  await m.readStatus(); expect(m.ownStatus).toEqual({ availability: 'Busy', activity: 'InACall' });
  h.now = null; await m.readStatus(); expect(m.ownStatus).toBeNull();
  h.now = { availability: 'Away', activity: 'Away' }; await m.readStatus(); h.lost = true; await m.readStatus();
  expect(m.ownStatus).toBeNull(); expect(h.logs).toEqual(['own status: not read: no client in the page']);
});
test('picked: Teams\' own command, shown though its servers still answer with the old one; a reset sends no status', async () => {
  await m.pickStatus('DoNotDisturb');
  expect(m.ownStatus).toEqual({ availability: 'DoNotDisturb', activity: 'DoNotDisturb' });
  await m.pickStatus('reset');
  expect(m.ownStatus).toEqual({ availability: 'Available', activity: 'Available' });
  expect(h.asked).toEqual([['setPresence', { setPresenceRequest: { availability: 'DoNotDisturb' } }], ['setPresence', { setPresenceRequest: null }]]);
});
// Review of 2026-12-30: Teams had set it, and the panel said it had not
test('set, and only the look after it failed: it is set', async () => {
  h.unread = true; await m.pickStatus('Away'); expect(m.ownStatus).toEqual({ availability: 'Away', activity: 'Away' });
  await m.pickStatus('reset'); expect(m.ownStatus).toBeNull(); // which one Teams went back to is not known
  h.logs.length = 0; await m.readStatus(); expect(h.logs).toEqual(['own status: not read: Network error']);
});
test('a look begun before a pick does not bring the old status back', async () => {
  let go!: () => void; h.hold = new Promise<void>(r => { go = r; });
  const look = m.readStatus(); h.hold = null; await m.pickStatus('Busy'); go(); await look;
  expect(m.ownStatus?.availability).toBe('Busy');
});
test('refused by Teams: an error for the panel, the status shown stays', async () => {
  await m.readStatus(); h.said = 'PresenceErrorNetworkOffline';
  await expect(m.pickStatus('Away')).rejects.toThrow('PresenceErrorNetworkOffline');
  expect(m.ownStatus?.availability).toBe('Available'); expect(h.logs.at(-1)).toBe('own status: Away not set: Teams said PresenceErrorNetworkOffline');
});
test('its look: what the user is doing where Teams knows it, the idle ones as the plain ones', () => {
  const look = (availability: string, activity = availability) => statusLook({ availability, activity });
  expect(look('Busy', 'InAConferenceCall')).toEqual({ dot: 'Busy', key: 'set.status.InACall' });
  expect(look('DoNotDisturb', 'Presenting')).toEqual({ dot: 'DoNotDisturb', key: 'set.status.Presenting' });
  expect(look('AvailableIdle')).toEqual({ dot: 'Available', key: 'set.status.Available' });
  expect(look('Away', 'InACall')).toEqual({ dot: 'Away', key: 'set.status.Away' }); // set by hand during a call
  expect(look('PresenceUnknown')).toBeNull(); expect(statusLook(null)).toBeNull();
});
