// The commands of «Доступ агентів до Сороки» (agentAccess.ts) run: the programs found, and how each takes its command. Node
// only, nothing of the app: `Soroka.exe --mcp-remove` (the uninstaller, mcpRemove.ts) runs it too.
import fs from 'node:fs';
import path from 'node:path';
import { onPath, run } from './ai';
import { execText } from './claude';
import { t } from './i18n';
import { codeCli, withoutSoroka, type AccessAgent } from './agentAccess';

const PROGRAM: Record<AccessAgent, string> = { claude: 'claude', codex: 'codex', gemini: 'gemini', vscode: 'code' };
export const accessFound = () => (Object.keys(PROGRAM) as AccessAgent[]).filter(a => onPath([PROGRAM[a]]));

// One command. VS Code: its removal is Soroka's own, in the user's mcp.json; its --add-mcp goes to Code.exe directly, as
// code.cmd starts it, so the JSON never passes through cmd.exe (ai.run refuses such an argument for a .cmd). The rest: ai.run
// (npm's .cmd runs as its node script).
export async function runAccess(agent: AccessAgent, args: string[]) {
  if (agent === 'vscode' && args[1] === 'remove') return removeFromVsCode();
  const exe = onPath([PROGRAM[agent]]);
  if (!exe) throw new Error(`${PROGRAM[agent]}: not found`);
  const cli = agent === 'vscode' && /\.cmd$/i.test(exe) ? codeCli(fs.readFileSync(exe, 'utf8')) : null;
  if (agent === 'vscode' && /\.cmd$/i.test(exe) && !cli) throw new Error(`${exe}: not VS Code's code.cmd`);
  if (cli) {
    const [code, script] = cli.map(p => path.resolve(path.dirname(exe), p));
    await execText(code, [script, ...args], { timeout: 30_000, env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } });
    return;
  }
  await run(exe, args, { timeout: 30_000 });
}

// Soroka's entry out of VS Code's user mcp.json; a file that does not parse (comments) stays as it is, and the row says where
export const vscodeFile = () => path.join(process.env.APPDATA ?? '', 'Code', 'User', 'mcp.json');
function removeFromVsCode() {
  const file = vscodeFile();
  if (!fs.existsSync(file)) return;
  let next: string | null;
  try { next = withoutSoroka(fs.readFileSync(file, 'utf8')); } catch { throw Object.assign(new Error(t('err.vscodeFile', { file })), { report: true }); }
  if (next !== null) fs.writeFileSync(file, next);
}
