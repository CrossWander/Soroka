// What is nobody else's, on the disk: encrypted by Windows for the user's account on this computer (safeStorage: DPAPI), each in a
// file of its own; never in plain text instead. Only once the app is ready.
import { safeStorage } from 'electron';
import fs from 'node:fs';

export const readSealed = (file: string) => JSON.parse(safeStorage.decryptString(fs.readFileSync(file))); // throws: none there, or not given back
export function writeSealed(file: string, value: unknown) {
  const bin = safeStorage.encryptString(JSON.stringify(value)), tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, bin, { mode: 0o600 });
  // the disk full or a crash in the middle leaves the old one whole; that one held open by another program is written over (base.ts writeJson)
  try { fs.renameSync(tmp, file); } catch { fs.writeFileSync(file, bin, { mode: 0o600 }); fs.rmSync(tmp, { force: true }); }
}
