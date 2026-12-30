// node test/ui/all.mts: every page's checks — test/ui/<page>.mts for each web/<page>/, and calendar.mts, the second tab of web/notices, and callwindow.mts and clearwindow.mts, no pages of ours — one
// Electron run each, against the built pages; exits 1 if any failed. A page without checks is named, not failed.
import { spawnSync } from 'child_process';
import fs from 'fs';
import { createRequire } from 'module';
import path from 'path';
const electron = createRequire(import.meta.url)('electron') as string; // in Node: the path of electron.exe

const root = path.join(import.meta.dirname, '..', '..');
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE; // VS Code's terminal sets it: Electron would start as plain Node
let failed = 0;
for (const page of [...fs.readdirSync(path.join(root, 'web')).filter(p => fs.existsSync(path.join(root, 'web', p, 'index.html'))), 'calendar', 'callwindow', 'clearwindow']) {
  const checks = path.join(import.meta.dirname, `${page}.mts`);
  if (!fs.existsSync(checks)) { console.log(`— ${page}: no checks`); continue; }
  console.log(`— ${page}`);
  if (spawnSync(electron, [checks], { cwd: root, env, stdio: 'inherit' }).status !== 0) failed++;
}
console.log(failed ? `${failed} page(s) failed` : 'every page passed');
process.exit(failed ? 1 : 0);
