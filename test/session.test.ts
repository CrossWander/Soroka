// What a page may do in Teams' session (src/session.ts): who gets the microphone, and whose links may start Office
import { expect, test, vi } from 'vitest';
import os from 'node:os';
import path from 'node:path';

type Ask = (wc: object, permission: string, done: (ok: boolean) => void, details: object) => void;
const h = vi.hoisted(() => ({ asks: undefined as undefined | ((...a: any[]) => void), call: { theCallWindow: true } }));
vi.mock('electron', () => {
  const any: any = new Proxy(() => {}, { get: (_t, k) => (k === 'setPermissionRequestHandler' ? (f: typeof h.asks) => { h.asks = f; } : k === Symbol.toPrimitive ? () => '' : any), apply: () => any });
  return { app: any, session: any, BaseWindow: any, BrowserWindow: any, Menu: any, dialog: any, shell: any };
});
vi.mock('../src/base', () => ({ data: path.join(os.tmpdir(), 'soroka-no-such-folder'), ownPage: () => false, log() {}, errorText: String, settings: {}, APP_ICON: undefined }));
vi.mock('../src/teams', async () => { const { TEAMS_PAGE, DESKTOP_LINK } = await vi.importActual<typeof import('../src/teams')>('../src/teams'); return { TEAMS_PAGE, DESKTOP_LINK }; });
vi.mock('../src/calls', () => ({ pickShare() {} }));
vi.mock('../src/teamsWindow', () => ({ teamsPage: {}, teamsWin: {} }));
vi.mock('../src/callWindow', () => ({ letIn: () => false, takeWindow() {}, teamsOwn: (wc: object) => wc === h.call, windowOf() {} }));
vi.mock('../src/i18n', () => ({ t: (k: string) => k }));
vi.mock('../src/failPage', () => ({ failPage() {} }));
vi.mock('../src/icon', () => ({ magpiePicture() {} }));
Object.defineProperty(process, 'versions', { value: { ...process.versions, chrome: '1.0' } }); // Electron's
const { teamsSession, whose } = await import('../src/session');
teamsSession();

const TEAMS = 'https://teams.cloud.microsoft/v2/', BLANK = 'about:blank?minHeight=360', SITE = 'https://app.example.test/';
const may = (permission: string, requestingUrl: string, isMainFrame: boolean, wc: object = h.call, externalURL?: string) => {
  let got: boolean | undefined;
  (h.asks as Ask)(wc, permission, ok => { got = ok; }, { requestingUrl, isMainFrame, ...(externalURL ? { externalURL } : {}) });
  return got;
};

// Electron gives a hidden frame's Office link as the page's own (isMainFrame true), and an empty frame inside a site as about:blank,
// isMainFrame false (tried 2026-12-29)
test('the microphone: Teams\' page and its own call window; no site, nor an empty frame a site puts into that window', () => {
  expect([may('media', TEAMS, true, {}), may('media', BLANK, true)]).toEqual([true, true]);
  expect([may('media', SITE, false), may('media', 'about:blank', false), may('media', BLANK, true, {})]).toEqual([false, false, false]);
});
test('Office\'s links start it from the call window too, none from a site\'s frame there', () => {
  const doc = 'ms-word:ofe|u|https://x.example.test/a.docx';
  expect([may('openExternal', BLANK, true, h.call, doc), may('openExternal', 'about:blank', false, h.call, doc), may('openExternal', BLANK, true, h.call, 'calc:')]).toEqual([true, false, false]);
});
// The scan of 2026-12-30: the title is the only sign of whose page a window shows
test('whose page it is: by its address, an empty page or a blob: by the site that made it; one that hides it is «?»; the app\'s own have no such word', () => {
  expect([whose('https://evil.example.test/x', 'https://evil.example.test'), whose('https://teams.microsoft.com@evil.example.test/', 'null'), whose('about:blank', 'https://evil.example.test'),
    whose('blob:https://evil.example.test/1', 'https://evil.example.test'), whose('about:blank', 'null'), whose('', '')]).toEqual([...Array(4).fill('evil.example.test'), '?', '?']);
  expect([whose('file:///C:/app/dist/ui/toast/index.html', 'file://'), whose('data:text/html,x', 'null')]).toEqual(['', '']);
});
