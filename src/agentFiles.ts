// The files an agent sends with its reply (POST /draft `files`, docs/superpowers/specs/2026-12-27-agent-files-design.md): looked at
// before the user is asked, and again before they go — what was shown is what goes. The errors are for the agent, in English.
import fs from 'node:fs/promises';
import path from 'node:path';
import type { SendFile } from './shared/drafts';

const MOST = 5, MB = 50;
const no = (why: string) => Object.assign(new Error(`files: ${why}`), { status: 400 });
// C:\… only. A network or a device path is turned down by its text alone: a look at \\server\… would give that server the user's
// Windows sign-in. No second colon (a file's hidden stream), no line break, right-to-left mark, character that is not drawn or space but the
// ordinary one, two in a row at most: the user would read another name, or not see its end.
const FULL = /^(?!.* {3})[a-z]:[\\/](?:[^:\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}\u2800\s]| )+$/iu;

// own: Soroka's data folder (the Teams session, the token): never sent
export async function lookAt(files: unknown, own: string): Promise<SendFile[]> {
  if (!Array.isArray(files) || !files.length || files.some(f => typeof f !== 'string' || !f)) throw no('a list of full paths, C:\\…');
  if (files.length > MOST) throw no(`at most ${MOST}`);
  const home = `${await fs.realpath(own).catch(() => own)}\\`.toLowerCase(), found = new Map<string, SendFile>();
  for (const f of files as string[]) {
    if (!FULL.test(f)) throw no(`not a full path on this computer: ${f}`);
    // the file a link leads to, which is what the user is shown and what goes; a mapped network drive ends as \\server\… here
    const real = await fs.realpath(path.win32.normalize(f)).catch(() => { throw no(`not there: ${f}`); });
    if (!FULL.test(real)) throw no(`not a full path on this computer: ${f}`);
    if (`${real}\\`.toLowerCase().startsWith(home)) throw no(`Soroka's own data is never sent: ${f}`);
    const s = await fs.stat(real).catch(() => { throw no(`not there: ${f}`); });
    if (!s.isFile()) throw no(`not a file: ${f}`);
    if (!s.size) throw no(`empty: ${f}`);
    if (s.size > MB * 1024 * 1024) throw no(`over ${MB} MB: ${f}`);
    found.set(real, { path: real, size: s.size, at: s.mtimeMs });
  }
  return [...found.values()];
}
