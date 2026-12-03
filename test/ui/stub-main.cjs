// The harness's main side of the stub bridge: the fixture and the uk texts (the compiled dist/i18n.js), handed to
// stub-preload.cjs; T(key, vars) as the pages' t().
const { ipcMain } = require('electron');
const fs = require('fs');
const path = require('path');
const REPO = path.join(__dirname, '..', '..');
const i18n = require(path.join(REPO, 'dist', 'i18n.js'));
i18n.setLang('uk');
const strings = i18n.table();
const fixture = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixture.json'), 'utf8'));
ipcMain.on('stub:data', e => { e.returnValue = { fixture: structuredClone(fixture), strings }; });
const T = (key, vars = {}) => (strings[key] ?? key).replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
module.exports = { preload: path.join(__dirname, 'stub-preload.cjs'), T, fixture };
