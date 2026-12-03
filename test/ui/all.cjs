// node test/ui/all.cjs: every page's checks — test/ui/<page>.cjs for each web/<page>/ — one Electron run each, against the
// built pages; exits 1 if any failed. A page without checks is named, not failed.
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const electron = require('electron'); // in Node: the path of electron.exe

const root = path.join(__dirname, '..', '..');
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE; // VS Code's terminal sets it: Electron would start as plain Node
let failed = 0;
for (const page of fs.readdirSync(path.join(root, 'web'))) {
  if (!fs.existsSync(path.join(root, 'web', page, 'index.html'))) continue;
  const checks = path.join(__dirname, `${page}.cjs`);
  if (!fs.existsSync(checks)) { console.log(`— ${page}: no checks`); continue; }
  console.log(`— ${page}`);
  if (spawnSync(electron, [checks], { cwd: root, env, stdio: 'inherit' }).status !== 0) failed++;
}
console.log(failed ? `${failed} page(s) failed` : 'every page passed');
process.exit(failed ? 1 : 0);
