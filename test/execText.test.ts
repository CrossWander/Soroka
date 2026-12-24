// One run of a program (src/claude.ts execText), real processes: an answer past its size stops the whole tree and says so. Node
// killed cmd.exe alone, the program under a .cmd ran on, and the half an answer it left read as broken JSON.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test, vi } from 'vitest';

vi.mock('../src/i18n', () => ({ t: (k: string) => k }));
const { execText } = await import('../src/claude');

test.runIf(process.platform === 'win32')('too long an answer: said so, and the program under cmd.exe goes with it', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'soroka-exec-')), js = path.join(dir, 'flood.cjs'), pid = path.join(dir, 'pid');
  fs.writeFileSync(js, `require('fs').writeFileSync(${JSON.stringify(pid)}, String(process.pid)); process.stdout.on('error', () => {});
    process.stdout.write('['.padEnd(200000, 'x')); setInterval(() => {}, 1000);`);
  const alive = () => { try { process.kill(Number(fs.readFileSync(pid, 'utf8')), 0); return true; } catch { return false; } };
  try {
    const e = await execText(`"${process.execPath}"`, [`"${js}"`], { timeout: 20_000, shell: true, maxBuffer: 1000, env: process.env }).then(() => null, x => x);
    expect([e?.message, e?.stdout]).toEqual(['err.aiLong', '']);
    await vi.waitFor(() => expect(alive()).toBe(false), 3_000);
  } finally {
    if (alive()) process.kill(Number(fs.readFileSync(pid, 'utf8')));
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  }
});
