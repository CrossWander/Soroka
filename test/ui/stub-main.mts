// The harness's main side of the stub bridge: the fixture and the uk texts (the compiled dist/i18n.js), handed to
// stub-preload.cts; T(key, vars) as the pages' t().
// A profile per working copy (checks of several copies may run at once), kept between runs: deleting it at quit failed
// while Chromium still held it (EPERM, an error box on the user's screen). No network: a page's pictures from the web
// (Teams' reactions) fail the same way every run.
// The preload runs as plain JS: a sandboxed renderer does not strip types, so stub-preload.cts goes in stripped, as
// dist/ui-stub/preload.js (written when it differs: another run of this copy may be reading it).
import { app, ipcMain, session } from 'electron';
import crypto from 'crypto';
import fs from 'fs';
import { createRequire, stripTypeScriptTypes } from 'module';
import os from 'os';
import path from 'path';
const REPO = path.join(import.meta.dirname, '..', '..');
app.setPath('userData', path.join(os.tmpdir(), `soroka-ui-${crypto.createHash('md5').update(REPO).digest('hex').slice(0, 8)}`));
app.whenReady().then(() => session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (_d, done) => done({ cancel: true })));
const i18n = createRequire(import.meta.url)(path.join(REPO, 'dist', 'i18n.js')) as { setLang(lang: 'uk'): void; table(): Record<string, string> };
i18n.setLang('uk');
const strings = i18n.table();
export const fixture = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'fixture.json'), 'utf8'));
ipcMain.on('stub:data', e => { e.returnValue = { fixture: structuredClone(fixture), strings }; });
export const T = (key: string, vars: Record<string, unknown> = {}) => (strings[key] ?? key).replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ''));
export const preload = path.join(REPO, 'dist', 'ui-stub', 'preload.js');
const code = stripTypeScriptTypes(fs.readFileSync(path.join(import.meta.dirname, 'stub-preload.cts'), 'utf8'));
fs.mkdirSync(path.dirname(preload), { recursive: true });
if (!fs.existsSync(preload) || fs.readFileSync(preload, 'utf8') !== code) fs.writeFileSync(preload, code);
