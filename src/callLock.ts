// The computer locked (Win+L) in the middle of a call: the user's microphone, camera and shared screen go off by Teams' own commands,
// as its desktop app does, and a card says so once they are back. Its web page never learns of the lock. By the setting, off at first:
// one may lock the computer and go on talking in a headset.
import { app, powerMonitor } from 'electron';
import { log, errorText, settings } from './base';
import { t } from './i18n';
import { run } from './teams';
import { operation, withServices, wordless } from './teamsClient';
import { oldPage } from './callWindow';
import { callOn, showCall } from './calls';
import { teamsPage } from './teamsWindow';
import { toast } from './toast';

const CALLS = operation('query', 'TbCallMedia', 'getAllCalls', {}, ['id', 'callId', 'state', 'isMuted', 'isVideoOn', 'isScreenSharingOn']);
const COMMANDS = { // toggleMuteSpeaker is the loudspeaker's, not the microphone's (tried 2026-12-29)
  mic: operation('mutation', 'toggleMuteWithState', 'toggleMuteWithState', { teamsCallId: 'ID!', muteCall: 'Boolean!', context: 'String!' }, ['id']),
  video: operation('mutation', 'toggleVideoWithState', 'toggleVideoWithState', { teamsCallId: 'ID!', videoOn: 'Boolean!', context: 'String' }, ['id']),
  share: operation('mutation', 'stopSharing', 'stopSharing', { callId: 'ID!' }, ['id', 'callId', 'isScreenSharingOn']),
};
type What = keyof typeof COMMANDS;
type Call = { id: string; callId: string; state: number; isMuted: boolean; isVideoOn: boolean; isScreenSharingOn: boolean };
type Found = { calls: number; off: What[]; left: What[]; failed: string[] };
// In Teams' page. commands null: only how many calls there are. Not one ringing (1), being left or over (6, 7), or only made ready (8, 11, 12).
// Off is what the calls say is off afterwards (5 s at most), not what was asked for: Teams answers a refusal as if it were done
const media = async ({ list, commands }: { list: unknown; commands: typeof COMMANDS | null }, { client }: { client?: any }): Promise<Found> => {
  if (!client) throw new Error('no client in the page');
  const now = async (): Promise<Call[]> => (await client.query({ query: list, fetchPolicy: 'no-cache' })).data.getAllCalls.filter((c: Call) => (c.state >= 2 && c.state <= 5) || c.state === 9 || c.state === 10 || c.state >= 1000);
  const on = (c: Call) => (['mic', 'video', 'share'] as What[]).filter(what => (what === 'mic' ? !c.isMuted : what === 'video' ? c.isVideoOn : c.isScreenSharingOn));
  let calls = await now();
  if (!commands) return { calls: calls.length, off: [], left: [], failed: [] };
  const were = [...new Set(calls.flatMap(on))], failed: string[] = [], till = Date.now() + 5000;
  for (const c of calls) for (const what of on(c))
    client.mutate({ mutation: commands[what], variables: what === 'share' ? { callId: c.callId } : { teamsCallId: c.id, context: 'lock', ...(what === 'mic' ? { muteCall: true } : { videoOn: false }) } })
      .catch((e: Error) => failed.push(`${what}: ${e?.message}`));
  while (calls.some(c => on(c).length) && Date.now() < till) { await new Promise(r => setTimeout(r, 200)); calls = await now().catch(() => calls); }
  const left = new Set(calls.flatMap(on));
  return { calls: calls.length, off: were.filter(x => !left.has(x)), left: [...left], failed };
};
// Every page with Teams in it: the main one, and a call's gone the old way
const everywhere = async (commands: typeof COMMANDS | null): Promise<Found> => {
  const all = await Promise.all([teamsPage, oldPage()].filter(p => !!p).map(page => run(withServices(media), { list: CALLS, commands }, page).catch((e): Found => ({ calls: 0, off: [], left: [], failed: [errorText(e)] }))));
  const each = (k: 'off' | 'left') => [...new Set(all.flatMap(x => x[k]))];
  return { calls: all.reduce((n, x) => n + x.calls, 0), off: each('off'), left: each('left'), failed: all.flatMap(x => x.failed) };
};

let locked: Promise<Found> | null = null; // what the lock turned off, until it is told
async function lock(): Promise<Found> {
  const found = await everywhere(COMMANDS), { calls, off, left, failed } = found, why = wordless(failed.join('; '));
  if (!calls && failed.length) { // Teams changed, or its page is loading: what is on is not known, and nothing went off
    log(`computer locked: the calls not read (${why})`);
    return { ...found, left: ['mic', 'video', 'share'] }; // told if there is a call (unlock)
  }
  if (calls) log(`computer locked in a call: ${off.length ? `${off.join(', ')} turned off` : left.length ? 'nothing turned off' : 'nothing to turn off'}${left.length ? `; still on: ${left.join(', ')} (${why || 'Teams gave no reason'})` : ''}`);
  return found;
}
async function unlock() {
  const lockedAs = locked; locked = null;
  const was = await lockedAs;
  if (!was || !(was.off.length || was.left.length)) return;
  const now = await everywhere(null);
  if (!now.calls && !(now.failed.length && callOn())) return; // the call over meanwhile; not read, Soroka's own word on it
  const names = (was.left.length ? was.left : was.off).map(x => t(`lock.${x}`)).join(', ');
  toast({ title: t(was.left.length ? 'lock.failed' : 'lock.title'), message: `${names[0].toUpperCase()}${names.slice(1)}. ${t('lock.on')}`, long: true, click: showCall });
}
void app.whenReady().then(() => { // powerMonitor only once the app is ready
  powerMonitor.on('lock-screen', () => { if (settings.lockMedia) locked = lock(); });
  powerMonitor.on('unlock-screen', unlock);
});
