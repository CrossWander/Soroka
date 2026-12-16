// Where the call window's page is (teamsCalls.callPlace), for the log: a person's tile is named by their address, which goes
// there as (person) in every field; a chat's or a meeting's id stays.
import { expect, test } from 'vitest';
import { callPlace } from '../src/teamsCalls';

const tids = ['calling-stage-tile-olena.pryklad@example.com', 'meeting-stage-19:abc@thread.v2', 'chat-list'];
Object.assign(globalThis, {
  window: {}, location: { pathname: '/', hash: '' }, history: { length: 3 },
  document: { addEventListener() {}, querySelector: () => null,
    querySelectorAll: (s: string) => (s === '[data-tid]' ? tids.map(t => ({ getAttribute: (a: string) => (a === 'data-tid' ? t : null), id: '' })) : []) },
});
const page = { executeJavaScript: (code: string) => Promise.resolve((0, eval)(code)) };

test('callPlace: people\'s addresses in Teams\' parts masked, a meeting\'s id kept', async () => {
  const p = await callPlace(page as never);
  expect(p.tids).toBe('(person) meeting-stage-19:abc@thread.v2'); // the mask takes the whole tid with the address
});
