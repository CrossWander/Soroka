// settings:set (src/main.ts): the AI switched back on is answered once the AIs are looked for again; meanwhile the guide
// and the settings read «none found» and the guide's «Next» skipped its step «Where the AI is».
import { expect, test, vi } from 'vitest';

const h = vi.hoisted(() => ({ handlers: {} as Record<string, (...a: unknown[]) => unknown>, look: null as null | (() => void), app: {} as Record<string, (...a: unknown[]) => void>, did: [] as unknown[][], took: 0, settings: { aiOff: true } as Record<string, unknown> }));
vi.mock('electron', () => ({ app: { on(e: string, fn: () => void) { h.app[e] = fn; }, whenReady: () => new Promise(() => {}) }, BrowserWindow: { getAllWindows: () => [] }, clipboard: {}, nativeTheme: {}, net: {}, shell: {} }));
vi.mock('../src/base', () => ({
  log() {}, writeJson() {}, errorText: String, handle: (c: string, fn: (...a: unknown[]) => unknown) => { h.handlers[c] = fn; }, logged: (_w: string, fn: unknown) => fn,
  firstRun: false, state: { drafts: {} }, pending: () => [], serial: (fn: () => unknown) => fn(), settings: h.settings, lowMemory: false,
}));
vi.mock('../src/aiuse', () => ({ refreshAi: () => new Promise<void>(r => { h.look = r; }), usable: () => [], models: () => ({}), aiInfo: [], aiReady: () => false }));
for (const m of ['teams', 'store', 'storeMap', 'ai', 'agents', 'i18n', 'jira', 'api', 'toast', 'session', 'summary', 'drafts', 'triage', 'watcher', 
  'network', 'panel', 'pageLoad', 'calls', 'update', 'guide', 'agentuse', 'presence', 'mail', 'letters', 'calendar', 'callLock']) vi.doMock(`../src/${m}`, () => ({}));
vi.mock('../src/takes', () => ({ takeQuestions: async () => { h.took++; } }));
vi.mock('../src/tray', () => ({ refreshTray() {} }));
vi.mock('../src/linkHandler', () => ({ takeLink: (l: string) => { h.did.push(['link', l]); } }));
vi.mock('../src/teamsWindow', () => ({ openPlace: (p: string) => { h.did.push(['place', p]); }, showTeams: () => { h.did.push(['window']); } }));
await import('../src/main');

test('settings:set: AI switched on, answered after the AIs are looked for', async () => {
  let done = false;
  const set = Promise.resolve(h.handlers['settings:set']({}, { aiOff: false })).then(() => { done = true; });
  await new Promise(r => setTimeout(r, 10));
  expect(done).toBe(false);
  h.look!();
  await set;
  expect(done).toBe(true);
});

test('settings:set: anything else answered at once', async () => {
  h.look = null;
  h.took = 0;
  await h.handlers['settings:set']({}, { quietDnd: false });
  expect([h.look, h.took]).toEqual([null, 0]);
});

test('the list of «Сама береться за питання», or the AI, changed: told at once, so that it counts from then and a look going on stops', async () => {
  void h.handlers['settings:set']({}, { aiOff: true });
  expect(h.took).toBe(1);
  const takeChannels = [{ id: '19:kasa@thread.tacv2', title: 'Команда каси' }];
  await h.handlers['settings:set']({}, { takeChannels });
  await h.handlers['settings:set']({}, { takeChannels: structuredClone(takeChannels) }); // the same list again
  expect(h.took).toBe(2);
  await h.handlers['settings:set']({}, { takeChannels: [{ ...takeChannels[0], does: 'mark' }] });
  expect(h.took).toBe(3);
});

test('started again: a Teams link, a task of the taskbar\'s menu, or the window', () => {
  for (const a of [['msteams:/l/chat/0/0'], ['--open=calendar'], []]) h.app['second-instance']({}, ['Soroka.exe', ...a]);
  expect(h.did).toEqual([['link', 'msteams:/l/chat/0/0'], ['place', 'calendar'], ['window']]);
});
