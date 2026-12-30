// The user's own status, read and set by the command Teams' avatar menu and its «/» commands go by (Teams' code, 2026-12-30). Teams
// does it: no request and no token of Soroka's. The status schedule goes another way, through Teams' Duration panel (teams.ts
// setStatusUntil): it needs an end.
import { run } from './teams';
import { withServices, operation, wordless, type Services } from './teamsClient';
import { log, errorText } from './base';
import type { OwnStatus, StatusPick } from './shared/status';

const READ = operation('query', 'TbMyPresence', 'me', {}, ['id', ['presence', ['id', 'availability', 'activity']]]);
const SET = operation('mutation', 'TbSetPresence', 'setPresence', { setPresenceRequest: 'SetPresenceRequest' }, ['__typename']);
type Ask = { read: unknown; set?: unknown; request?: { availability: string } | null }; // request null: the reset
// Runs in Teams' page
const ask = async ({ read, set, request }: Ask, { client }: Services): Promise<OwnStatus | null> => {
  if (!client) throw new Error('no client in the page');
  if (set) {
    const said = (await client.mutate({ mutation: set, variables: { setPresenceRequest: request } })).data?.setPresence?.__typename;
    if (said !== 'PresenceSuccess') throw new Error(`Teams said ${said ?? 'nothing'}`);
  }
  const got = await client.query({ query: read, fetchPolicy: 'no-cache' }).catch((e: unknown) => { if (!set) throw e; }), p = got?.data?.me?.presence; // it is set all the same
  return p?.availability ? { availability: String(p.availability), activity: String(p.activity ?? '') } : null;
};

// what Teams said last: the panel shows it at once, the fresh one comes after
export let ownStatus: OwnStatus | null = null;
let picks = 0; // a read begun before a pick says the old one
export async function readStatus(): Promise<void> {
  const n = picks;
  const now: OwnStatus | null = await run(withServices(ask), { read: READ } satisfies Ask).catch(e => { log('own status: not read:', wordless(errorText(e))); return null; });
  if (n === picks) ownStatus = now;
}
export async function pickStatus(pick: StatusPick): Promise<void> {
  const began = Date.now();
  picks++;
  try {
    const now: OwnStatus | null = await run(withServices(ask), { read: READ, set: SET, request: pick === 'reset' ? null : { availability: pick } } satisfies Ask);
    // Teams' servers may answer the read before they have the new one
    ownStatus = pick === 'reset' || now?.availability === pick ? now : { availability: pick, activity: pick };
    log(`own status: ${pick}, ${Date.now() - began} ms`);
  } catch (e) { log(`own status: ${pick} not set:`, wordless(errorText(e))); throw e; }
}
