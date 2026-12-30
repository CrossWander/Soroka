// Teams' own mode for a call's window (src/callMode.ts): what goes into its page before its scripts and comes out again, when
// the mode is asked for, and what is found of it once Teams has started.
import { beforeEach, expect, test, vi } from 'vitest';

const h = vi.hoisted(() => ({ settings: { teamsCallWindow: true, desktopKeys: false }, logs: [] as string[], asks: undefined as unknown as (e: any) => void, page: { id: 1 }, windowing: 'MultiWindowExperience', ready: true, low: false,
  store: {} as Record<string, string>, core: {} as Record<string, unknown> }));
vi.mock('electron', () => ({ ipcMain: { on: (_c: string, fn: (e: unknown) => void) => { h.asks = fn; } } }));
vi.mock('../src/base', () => ({ log: (...a: unknown[]) => { h.logs.push(a.join(' ')); }, settings: h.settings, get lowMemory() { return h.low; } }));
vi.mock('../src/teamsWindow', () => ({ get teamsPage() { return h.page; } }));
vi.mock('../src/teams', async () => ({ ...(await vi.importActual<object>('../src/teams')),
  run: async (fn: unknown, arg: unknown) => {
    const value = h.ready ? { client: { mutate() {}, query: async () => ({ data: { windowingMode: h.windowing } }) }, coreSettings: { get: (s: string) => h.core[s] } } : {};
    vi.stubGlobal('document', { querySelector: () => ({ __reactFiber$x: { memoizedProps: { value }, return: null } }) });
    return JSON.parse(JSON.stringify((await (0, eval)(`(${fn})(${JSON.stringify(arg)})`)) ?? null));
  } }));

let m: typeof import('../src/callMode');
const at = (host: string, stored?: string) => {
  h.store = stored === undefined ? {} : { 'tmp.settings': stored };
  vi.stubGlobal('location', { hostname: host });
  vi.stubGlobal('window', { documentPictureInPicture: {} });
  vi.stubGlobal('localStorage', { getItem: (k: string) => h.store[k] ?? null, setItem: (k: string, v: string) => { h.store[k] = v; }, removeItem: (k: string) => { delete h.store[k]; } });
};
const kept = () => (h.store['tmp.settings'] === undefined ? undefined : JSON.parse(h.store['tmp.settings']));
const load = () => { const e = { sender: h.page, returnValue: undefined as any }; h.asks(e); (0, eval)(e.returnValue); }; // as src/teamsPreload.ts
const TEAMS = 'teams.cloud.microsoft', OURS = { calling: { simplifiedCallingWindowingMode: 'MultiWindowExperience', enableContentPopout: true, enableScreenSharePauseResume: true }, host: { isNewContextSupportEnabled: true },
  chatList: { enablePopoutAction: true }, messaging: { enableChatPopoutInContextMenu: true, enableChatsPopout: true, enableThreadPopoutAction: true },
  chat: { enableNewChatPopOut: true }, autosuggest: { enablePopOutChat: true, enablePeoplePopOutChat: true } };
const KEYS = { shortcuts: { applyDesktopKeymappingStrategy: true }, core: { enableNavControl: true, enableNavControlHistoryMenu: true, enableMouseButtonNavigation: true } };

beforeEach(async () => {
  vi.resetModules(); vi.useFakeTimers();
  h.logs.length = 0; h.ready = true; h.low = false; h.windowing = 'MultiWindowExperience'; h.settings.teamsCallWindow = true; h.settings.desktopKeys = false; h.core = { calling: { ...OURS.calling, other: 1 }, host: OURS.host };
  m = await import('../src/callMode');
});

test("ours go in before Teams' scripts, beside what Teams keeps there itself", () => {
  at(TEAMS); load();
  expect(kept()).toEqual(OURS);
  at(TEAMS, JSON.stringify({ calling: { own: 5 }, chat: { a: true } })); load();
  expect(kept()).toEqual({ ...OURS, calling: { own: 5, ...OURS.calling }, chat: { a: true, ...OURS.chat } });
});

test("the desktop's keys go in with the windows or alone, and out again once Teams has started", async () => {
  h.settings.desktopKeys = true;
  at(TEAMS, JSON.stringify({ core: { own: 5 } })); load();
  expect(kept()).toEqual({ ...OURS, ...KEYS, core: { own: 5, ...KEYS.core } });
  await m.settled(); expect(kept()).toEqual({ core: { own: 5 } });
  h.settings.teamsCallWindow = false; at(TEAMS); load();
  expect(kept()).toEqual(KEYS);
  expect(await m.settled()).toBe(false); expect(kept()).toBeUndefined();
  expect([m.modeHolds(), m.windowsLetIn()]).toEqual([false, false]);
  h.settings.desktopKeys = false; expect(await m.settled()).toBe(true); // switched while the page was loading: it loads again
});

test("low on memory, Teams' economies go in too, whatever else is off, and out again", async () => {
  h.low = true; at(TEAMS); load();
  expect(kept()).toMatchObject({ ...OURS, core: { enableAppPreCaching: false, enableForcedOptimizedPerformanceExperience: true } });
  h.settings.teamsCallWindow = false; at(TEAMS, JSON.stringify({ files: { own: 5 } })); load();
  expect([kept().files, kept().calling, kept().chat]).toEqual([expect.objectContaining({ own: 5, preWarmFileBrowser: false }), { enablePrefetchCallingAppModules: false, enableTsCallingPackagePrefetch: false, enableCallDataPrefetch: false }, undefined]);
  expect(await m.settled()).toBe(false); expect(kept()).toEqual({ files: { own: 5 } });
});

test('what is no settings there is replaced', () => {
  for (const broken of ['{oops', '[1]', 'null', '7', '{"calling":3}']) { at(TEAMS, broken); load(); expect(kept()).toEqual(OURS); }
});

test('off: ours are taken out, and what Teams keeps itself stays', () => {
  h.settings.teamsCallWindow = false;
  at(TEAMS, JSON.stringify(OURS)); load();
  expect(kept()).toBeUndefined(); // no empty key left
  at(TEAMS, JSON.stringify({ calling: { own: 5, ...OURS.calling }, host: { isNewContextSupportEnabled: false } })); load();
  expect(kept()).toEqual({ calling: { own: 5 }, host: { isNewContextSupportEnabled: false } }); // Teams' own word on it, not ours
  at(TEAMS, '{oops'); load();
  expect(h.store['tmp.settings']).toBe('{oops');
});

test("the main page has no small window to put a call in, in either mode; another site's page is left alone", () => {
  for (const on of [true, false]) { h.settings.teamsCallWindow = on; at(TEAMS); load(); expect('documentPictureInPicture' in window).toBe(false); }
  h.settings.teamsCallWindow = true;
  for (const host of ['login.microsoftonline.com', 'teams.cloud.microsoft.example.test', 'myteams.live.com']) {
    at(host); load();
    expect(kept()).toBeUndefined(); expect('documentPictureInPicture' in window).toBe(true);
  }
  const e = { sender: { id: 2 }, returnValue: undefined as unknown }; // a page of Teams' in another window
  h.asks(e); expect(e.returnValue).toBe('');
});

test('two calls in a row without a window turn it off, one does not', () => {
  m.missed(); expect(m.modeOn()).toBe(true);
  m.came(); m.missed(); expect(m.modeOn()).toBe(true);
  m.missed(); expect(m.modeOn()).toBe(false);
  h.settings.teamsCallWindow = false; m.came(); expect(m.modeOn()).toBe(false);
});

test('once Teams has started, ours are out of its storage and the mode is known', async () => {
  at(TEAMS); load();
  expect(m.modeHolds()).toBe(true); expect(m.windowsLetIn()).toBe(true); // a call may come before the look: taken as asked for
  expect(await m.settled()).toBe(false);
  expect(kept()).toBeUndefined(); expect(m.modeHolds()).toBe(true);
  expect(h.logs).toEqual(['call window: mode on']);
  h.settings.teamsCallWindow = false; at(TEAMS); load(); expect(m.modeHolds()).toBe(false); // a new page
});

test('Teams that does not take it: the mode is off; one that never says keeps the page as it was started; nothing is left in its storage', async () => {
  at(TEAMS); load(); h.windowing = 'SingleWindowExperience';
  await m.settled();
  expect(m.modeHolds()).toBe(false); expect(kept()).toBeUndefined();
  expect(h.logs.at(-1)).toBe('call window: mode off: Teams has SingleWindowExperience, set MultiWindowExperience');
  at(TEAMS); load(); h.ready = false;
  const late = m.settled(); await vi.advanceTimersByTimeAsync(31_000); await late;
  expect([m.modeHolds(), m.windowsLetIn()]).toEqual([true, true]); expect(kept()).toBeUndefined(); // half in the mode, a call came both ways (2026-12-29 review)
  expect(h.logs.at(-1)).toBe('call window: mode on, Teams did not say in 30 s');
});

test('a look overtaken by a newer load says nothing: that load\'s own look does', async () => {
  at(TEAMS); load(); h.ready = false;
  const first = m.settled(); await vi.advanceTimersByTimeAsync(1000);
  load(); h.ready = true; const second = m.settled(); await vi.advanceTimersByTimeAsync(1000);
  expect([await first, await second]).toEqual([undefined, false]);
});

test('Teams slow to start is waited for', async () => {
  at(TEAMS); load(); h.ready = false;
  const wait = m.settled(); await vi.advanceTimersByTimeAsync(5000); h.ready = true; await vi.advanceTimersByTimeAsync(1000); await wait;
  expect(m.modeHolds()).toBe(true);
});

test('off by the setting or by two misses: said why, Teams not asked', async () => {
  h.settings.teamsCallWindow = false; at(TEAMS); load(); await m.settled();
  h.settings.teamsCallWindow = true; m.missed(); m.missed(); at(TEAMS); load(); await m.settled();
  expect(h.logs).toEqual(['call window: mode off: the setting', 'call window: mode off: two calls in a row had no window']);
  expect(m.modeHolds()).toBe(false); expect(m.windowsLetIn()).toBe(false);
});

test('the setting changed while the page was loading, or away in a call: the page is to load again', async () => {
  at(TEAMS); load(); h.settings.teamsCallWindow = false;
  expect(await m.settled()).toBe(true);
  expect(m.windowsLetIn()).toBe(true); // this page still asks for windows
  load(); expect(await m.settled()).toBe(false);
});
