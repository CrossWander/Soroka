// The computer locked in the middle of a call (callLock.ts): the page's script runs here against a stand-in of Teams' client.
import { beforeEach, expect, test, vi } from 'vitest';

type Call = { id: string; callId: string; state: number; isMuted: boolean; isVideoOn: boolean; isScreenSharingOn: boolean };
const h = vi.hoisted(() => ({ on: {} as Record<string, () => unknown>, settings: { lockMedia: true }, logs: [] as string[], toasts: [] as { title: string; message: string; click?: () => void }[],
  pages: { main: 'main', old: undefined as string | undefined }, calls: {} as Record<string, any[]>, did: [] as unknown[][], fails: '', deaf: '', lost: 0, callOn: 0, shown: 0 }));
vi.mock('electron', () => ({ app: { whenReady: async () => {} }, powerMonitor: { on: (ev: string, fn: () => unknown) => { h.on[ev] = fn; } } }));
vi.mock('../src/base', () => ({ log: (...a: unknown[]) => { h.logs.push(a.join(' ')); }, errorText: (e: Error) => e.message, settings: h.settings }));
vi.mock('../src/i18n', () => ({ t: (k: string) => k }));
vi.mock('../src/toast', () => ({ toast: (o: never) => { h.toasts.push(o); } }));
vi.mock('../src/calls', () => ({ showCall: () => { h.shown++; }, callOn: () => h.callOn }));
vi.mock('../src/callWindow', () => ({ oldPage: () => h.pages.old }));
vi.mock('../src/teamsWindow', () => ({ get teamsPage() { return h.pages.main; } }));
vi.mock('../src/teams', () => ({ run: async (fn: unknown, arg: unknown, page: string) => {
  const list = h.calls[page];
  if (!list) throw new Error('Teams page not loaded yet');
  const field = (o: any) => o.definitions[0].selectionSet.selections[0].name.value;
  const client = { query: async (o: { query: unknown }) => { if (h.lost && !--h.lost) throw new Error('no answer'); return { data: { [field(o.query)]: structuredClone(list) } }; },
    mutate: async ({ mutation, variables: v }: { mutation: unknown; variables: any }) => {
      const what = field(mutation), c = list.find(c => (what === 'stopSharing' ? c.callId === v.callId : c.id === v.teamsCallId));
      if (h.fails === what || !c) throw new Error('$id got invalid value "i1"; no such call');
      h.did.push([page, what, v]);
      if (h.deaf !== what) Object.assign(c, what === 'toggleMuteWithState' ? { isMuted: v.muteCall } : what === 'toggleVideoWithState' ? { isVideoOn: v.videoOn } : { isScreenSharingOn: false });
      return {};
    } };
  vi.stubGlobal('document', { querySelector: () => ({ __reactFiber$x: { memoizedProps: { value: { client } }, return: null } }) });
  return JSON.parse(JSON.stringify(await (0, eval)(`(${fn})(${JSON.stringify(arg)})`)));
} }));
await import('../src/callLock');
await Promise.resolve();
const call = (more: Partial<Call> = {}): Call => ({ id: 'i1', callId: 'c1', state: 3, isMuted: false, isVideoOn: true, isScreenSharingOn: true, ...more });
const lockAndBack = async () => { h.on['lock-screen'](); await h.on['unlock-screen'](); };
beforeEach(() => { h.settings.lockMedia = true; h.logs.length = h.toasts.length = h.did.length = h.shown = h.lost = h.callOn = 0; h.fails = h.deaf = ''; h.pages.old = undefined; h.calls = { main: [] }; });

test('locked in a call: the microphone, the camera and the shared screen go off, and the card after says so', async () => {
  h.calls = { main: [call()] };
  await lockAndBack();
  expect(h.did).toEqual([['main', 'toggleMuteWithState', { teamsCallId: 'i1', muteCall: true, context: 'lock' }], ['main', 'toggleVideoWithState', { teamsCallId: 'i1', videoOn: false, context: 'lock' }], ['main', 'stopSharing', { callId: 'c1' }]]);
  expect(h.toasts).toMatchObject([{ title: 'lock.title', message: 'Lock.mic, lock.video, lock.share. lock.on' }]);
  h.toasts[0].click!();
  expect(h.shown).toBe(1);
  await h.on['unlock-screen'](); // told once
  expect(h.toasts).toHaveLength(1);
});
test('only what is on is turned off: a camera off already must not go on', async () => {
  h.calls = { main: [call({ isVideoOn: false, isScreenSharingOn: false }), call({ id: 'i2', callId: 'c2', isMuted: true, isVideoOn: false, isScreenSharingOn: false })] };
  await lockAndBack();
  expect(h.did).toEqual([['main', 'toggleMuteWithState', { teamsCallId: 'i1', muteCall: true, context: 'lock' }]]);
  expect(h.toasts[0].message).toBe('Lock.mic. lock.on');
});
test('all off already, no call, one only ringing or over: nothing done, no card', async () => {
  for (const calls of [[], [call({ isMuted: true, isVideoOn: false, isScreenSharingOn: false })], [call({ state: 1 })], [call({ state: 7 })]]) { h.calls = { main: calls }; await lockAndBack(); }
  expect([h.did, h.toasts]).toEqual([[], []]);
});
test('the setting off: a call goes on as it was', async () => {
  h.settings.lockMedia = false; h.calls = { main: [call()] };
  await lockAndBack();
  expect([h.did, h.toasts]).toEqual([[], []]);
});
test('the call over while the computer was locked: no card', async () => {
  h.calls = { main: [call()] };
  h.on['lock-screen'](); await new Promise(r => setTimeout(r, 300));
  h.calls = { main: [] };
  await h.on['unlock-screen']();
  expect([h.did.length, h.toasts]).toEqual([3, []]);
});
// A call gone the old way has a Teams of its own (calls.ts popOutCall), the main window's may be unloaded
test('a call in a page of its own is looked for there too', async () => {
  h.pages.old = 'call'; h.calls = { call: [call()] };
  await lockAndBack();
  expect([h.did.map(d => d[0]), h.toasts.length]).toEqual([['call', 'call', 'call'], 1]);
});
// Teams changed, or its page is loading: nobody knows what is on, and the user must not count on it
test('the call cannot be read: the card says nothing went off, if Soroka has a call; the log says why in any case', async () => {
  h.calls = {};
  await lockAndBack();
  expect([h.toasts, h.logs]).toEqual([[], ['computer locked: the calls not read (Teams page not loaded yet)']]);
  h.callOn = 1;
  await lockAndBack();
  expect(h.toasts).toMatchObject([{ title: 'lock.failed', message: 'Lock.mic, lock.video, lock.share. lock.on' }]);
});
test('one look that fails, during the turning off or after unlocking, loses no card', async () => {
  h.calls = { main: [call()] }; h.lost = 2;
  await lockAndBack();
  expect(h.toasts.pop()).toMatchObject({ title: 'lock.title', message: 'Lock.mic, lock.video, lock.share. lock.on' });
  h.calls = { main: [call()] }; h.callOn = 1;
  h.on['lock-screen'](); await new Promise(r => setTimeout(r, 300));
  h.lost = 1; await h.on['unlock-screen']();
  expect(h.toasts.pop()).toMatchObject({ title: 'lock.title' });
});
// Teams answers that it is done and the microphone stays on: said, or the user counts on it
test('Teams refuses one, or only says it is done: the others go off all the same, the card and the log name the one still on', async () => {
  for (const [how, why] of [['fails', 'video: $id got invalid value …; no such call'], ['deaf', 'Teams gave no reason']] as const) {
    h.calls = { main: [call()] }; h.fails = h.deaf = ''; h[how] = 'toggleVideoWithState';
    await lockAndBack();
    expect(h.toasts.pop()).toMatchObject({ title: 'lock.failed', message: 'Lock.video. lock.on' });
    expect(h.logs.pop()).toBe(`computer locked in a call: mic, share turned off; still on: video (${why})`);
  }
}, 15_000);
