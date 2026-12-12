// «Доступ агентів до Сороки»: Soroka's MCP server (`Soroka.exe --mcp`, mcpStdio.ts) added to the AI programs found, with
// their own commands, or taken out of them; nobody edits a config by hand. Claude Code at user scope covers its terminal and
// its VS Code extension. Node only: it loads in vitest; agentuse.ts runs the commands.
export type AccessAgent = 'claude' | 'codex';
export const ACCESS_AGENTS: AccessAgent[] = ['claude', 'codex'];

// The arguments after the program's name, in order: an old entry out first, so a moved Soroka.exe is not left behind.
export function accessCommands(agent: AccessAgent, on: boolean, launch: string[]): string[][] {
  const remove = agent === 'claude' ? ['mcp', 'remove', 'soroka', '-s', 'user'] : ['mcp', 'remove', 'soroka'];
  if (!on) return [remove];
  return [remove, agent === 'claude' ? ['mcp', 'add', '-s', 'user', 'soroka', '--', ...launch] : ['mcp', 'add', 'soroka', '--', ...launch]];
}

// A card asked through `Soroka.exe --mcp` (its requests say ?via=mcp, under the signature) while the switch is off: refused.
// An agent session started while it was on keeps its server process, and a failed remove leaves the entry: the setting decides.
export const agentRefused = (url: string, on: boolean) => !on && new URL(url, 'http://x').searchParams.get('via') === 'mcp';

// Each program found, one after another: '' when done, else why not — the program's last line, not the command it ran. A
// remove that fails had nothing to take out.
const why = (e: unknown) => String((e as { output?: string }).output || (e instanceof Error ? e.message : e)).trim().split('\n').filter(Boolean).pop() ?? '';
export async function applyAccess(on: boolean, { found, launch, run }: { found: AccessAgent[]; launch: string[]; run(agent: AccessAgent, args: string[]): Promise<void> }) {
  const result: Record<string, string> = {};
  for (const agent of found) {
    result[agent] = '';
    for (const args of accessCommands(agent, on, launch)) {
      try { await run(agent, args); } catch (e) { if (args[1] !== 'remove') result[agent] = why(e) || 'failed'; }
    }
  }
  return result;
}

// Whether the hand-off to this agent («↗», agents.ts) says how to use draft_reply: only with the switch on and the agent's
// program found and not failed — null is one added before this run of the app.
const PROGRAM: Record<string, AccessAgent> = { 'claude-terminal': 'claude', 'claude-vscode': 'claude', codex: 'codex' };
export const tellsAgent = (agentId: string, on: boolean, results: Record<string, string | null>) => {
  const p = PROGRAM[agentId];
  return on && !!p && p in results && !results[p];
};
