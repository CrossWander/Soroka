// The harness's main side of the stub bridge: the fixture and the uk texts (the compiled dist/i18n.js), handed to
// stub-preload.cjs; T(key, vars) as the pages' t().
// A profile per working copy (checks of several copies may run at once), kept between runs: deleting it at quit failed
// while Chromium still held it (EPERM, an error box on the user's screen). No network: a page's pictures from the web
// (Teams' reactions) fail the same way every run.
const { app, ipcMain, session } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const REPO = path.join(__dirname, '..', '..');
app.setPath('userData', path.join(os.tmpdir(), `soroka-ui-${require('crypto').createHash('md5').update(REPO).digest('hex').slice(0, 8)}`));
app.whenReady().then(() => session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (_d, done) => done({ cancel: true })));
const i18n = require(path.join(REPO, 'dist', 'i18n.js'));
i18n.setLang('uk');
const strings = i18n.table();
const fixture = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixture.json'), 'utf8'));
ipcMain.on('stub:data', e => { e.returnValue = { fixture: structuredClone(fixture), strings }; });
const T = (key, vars = {}) => (strings[key] ?? key).replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
module.exports = { preload: path.join(__dirname, 'stub-preload.cjs'), T, fixture };
