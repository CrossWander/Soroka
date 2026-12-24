// «Доступ агентів до Сороки»: Soroka's MCP server (`Soroka.exe --mcp`, mcpStdio.ts) added to the AI programs found, with
// their own commands, or taken out of them; nobody edits a config by hand. Claude Code at user scope covers its terminal and
// its VS Code extension; vscode is Copilot in VS Code, which has a command to add a server and none to remove one: Soroka
// takes its own entry out of VS Code's mcp.json (withoutSoroka). Node only: it loads in vitest; accessRun.ts runs the commands.
import { t } from './i18n';
import { postKey } from './channelPost';

export type AccessAgent = 'claude' | 'codex' | 'gemini' | 'vscode';
export const ACCESS_AGENTS: AccessAgent[] = ['claude', 'codex', 'gemini', 'vscode'];

// The arguments after the program's name, in order: an old entry out first, so a moved Soroka.exe is not left behind.
// Gemini CLI: the server's arguments after "--", as its docs write them (yargs there takes "--mcp" for an argument either way).
// VS Code: ['mcp.json', 'remove'] is Soroka's own removal (accessRun.ts), args[1] 'remove' as for the others.
export function accessCommands(agent: AccessAgent, on: boolean, launch: string[]): string[][] {
  const remove = { claude: ['mcp', 'remove', 'soroka', '-s', 'user'], codex: ['mcp', 'remove', 'soroka'], gemini: ['mcp', 'remove', '-s', 'user', 'soroka'], vscode: ['mcp.json', 'remove'] }[agent];
  if (!on) return [remove];
  const [exe, ...args] = launch;
  const add = { claude: ['mcp', 'add', '-s', 'user', 'soroka', '--', ...launch], codex: ['mcp', 'add', 'soroka', '--', ...launch],
    gemini: ['mcp', 'add', '-s', 'user', 'soroka', exe, '--', ...args], vscode: ['--add-mcp', JSON.stringify({ name: 'soroka', command: exe, args })] }[agent];
  return [remove, add];
}

// VS Code's user mcp.json without Soroka's entry, indented and ended as it was; null when it has none. JSON with comments (VS Code
// allows them) throws: the file is the user's, left as it is rather than written back without their comments.
export function withoutSoroka(text: string): string | null {
  const json = JSON.parse(text) as { servers?: Record<string, unknown> };
  if (!json.servers || !('soroka' in json.servers)) return null;
  delete json.servers.soroka;
  const out = JSON.stringify(json, null, text.match(/\n([ \t]+)"/)?.[1] ?? '\t') + (text.endsWith('\n') ? '\n' : ''); // its last line as it was
  return text.includes('\r\n') ? out.replace(/\n/g, '\r\n') : out;
}

// Code.exe and its cli.js, relative to code.cmd's folder: run directly with ELECTRON_RUN_AS_NODE, as code.cmd does, so the
// JSON of --add-mcp never passes through cmd.exe
export function codeCli(cmdText: string): [string, string] | null {
  const m = cmdText.match(/"%~dp0([^"]*Code\.exe)"\s+"%~dp0([^"]*cli\.js)"/i);
  return m ? [m[1], m[2]] : null;
}

// A card asked through `Soroka.exe --mcp` (its requests say ?via=mcp, under the signature) while the switch is off: refused.
// An agent session started while it was on keeps its server process, and a failed remove leaves the entry: the setting decides.
export const agentRefused = (url: string, on: boolean) => !on && new URL(url, 'http://x').searchParams.get('via') === 'mcp';

// Each program found, one after another: '' when done, else why not — the program's last line, not the command it ran. A
// remove that fails had nothing to take out, unless it says so itself (report: VS Code's file it could not read); an add that
// worked after it wrote over the old entry.
const why = (e: unknown) => String((e as { output?: string }).output || (e instanceof Error ? e.message : e)).trim().split('\n').filter(Boolean).pop() ?? '';
export async function applyAccess(on: boolean, { found, launch, run }: { found: AccessAgent[]; launch: string[]; run(agent: AccessAgent, args: string[]): Promise<void> }) {
  const result: Record<string, string> = {};
  for (const agent of found) {
    result[agent] = '';
    for (const args of accessCommands(agent, on, launch)) {
      try { await run(agent, args); if (args[1] !== 'remove') result[agent] = ''; } catch (e) { if (args[1] !== 'remove' || (e as { report?: boolean }).report) result[agent] = why(e) || 'failed'; }
    }
  }
  return result;
}

// Whether the hand-off to this agent («↗», agents.ts) says how to use draft_reply: only with the switch on and the agent's
// program found and not failed — null is one added before this run of the app.
const PROGRAM: Record<string, AccessAgent> = { 'claude-terminal': 'claude', 'claude-vscode': 'claude', codex: 'codex', gemini: 'gemini' };
// chat: a chat or a channel post was handed over; a channel's card (from Teams' toast) is neither: no way back for a reply
export const tellsAgent = (agentId: string, on: boolean, results: Record<string, string | null>, chat: boolean) => {
  const p = PROGRAM[agentId];
  return chat && on && !!p && p in results && !results[p];
};
// How the reply comes back: into the chat (chat.md names it), or into a channel post's thread by the post's key, which
// Soroka makes from Teams' ids: no colleague's words in it (channelPost.ts, 2026-12-17)
export const replyBack = (post?: { conv: string; mid: string }) => (post ? t('agent.mcpPost', { key: postKey(post.conv, post.mid) }) : t('agent.mcp'));
