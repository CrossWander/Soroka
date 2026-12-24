// `Soroka.exe --mcp-remove` (entry.ts): the uninstaller takes Soroka out of every AI program it was added to — Claude Code,
// Codex, Gemini CLI, VS Code's mcp.json — and exits. Nothing of the app loads: no window, no single-instance lock.
import fs from 'node:fs';
import path from 'node:path';
import { applyAccess } from './agentAccess';
import { accessFound, runAccess } from './accessRun';

export async function removeAll() {
  const { app } = require('electron') as typeof import('electron'); // here, not at the top: as mcpStdio.ts
  app.disableHardwareAcceleration(); // no GPU process that outlives it and keeps Soroka.exe from the uninstaller
  app.setPath('userData', path.join(app.getPath('temp'), 'soroka-mcp')); // the live profile untouched, as mcpStdio.ts
  const log = (s: string) => { try { fs.writeSync(2, `soroka mcp-remove: ${s}\n`); } catch { /* no stderr */ } };
  try {
    const r = await applyAccess(false, { found: accessFound(), launch: [], run: runAccess });
    log(Object.entries(r).map(([a, e]) => `${a} ${e || 'ok'}`).join(', ') || 'no program');
  } catch (e) { log(e instanceof Error ? e.message : String(e)); }
  app.exit(0);
}
