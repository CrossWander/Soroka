// The user's own AI agent (Claude Code, Codex, …), opened in a project folder with a request about a chat: the card's
// "Look into it in the agent". now: the agent starts on the request at once, in its cautious mode (it asks before it acts);
// else the request waits in the agent's field for the user to send.
import { app, shell } from 'electron';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { onPath } from './ai';
import { find, isSessionId } from './claude';

export type AgentId = 'claude-vscode' | 'claude-terminal' | 'claude-desktop' | 'codex' | 'gemini' | 'copilot' | 'cursor';
export type Agent = { id: AgentId; name: string; now: boolean };

const extension = (prefix: string) => {
  try { return fs.readdirSync(path.join(os.homedir(), '.vscode', 'extensions')).some(d => d.startsWith(prefix)); } catch { return false; }
};

// The agents of this computer: a program on PATH, a VS Code extension, the handler of a link. Looked up once a minute:
// every message card asks (its "↗ Agent"), and a look walks PATH.
let known: { at: number; list: Agent[] } | undefined;
export function detectAgents(): Agent[] {
  if (known && Date.now() - known.at < 60_000) return known.list;
  const code = !!onPath(['code']);
  const all: [AgentId, string, boolean, boolean][] = [
    ['claude-vscode', 'Claude Code · VS Code', false, code && extension('anthropic.claude-code-')],
    ['claude-terminal', 'Claude Code · terminal', true, !!onPath(['claude'])],
    ['claude-desktop', 'Claude Desktop', false, !!app.getApplicationNameForProtocol('claude://')],
    ['codex', 'Codex CLI', true, !!onPath(['codex'])],
    ['gemini', 'Gemini CLI', true, !!onPath(['gemini'])],
    ['copilot', 'GitHub Copilot · VS Code', false, code && extension('github.copilot-chat-')],
    ['cursor', 'Cursor', false, !!onPath(['cursor'])],
  ];
  known = { at: Date.now(), list: all.filter(a => a[3]).map(([id, name, now]) => ({ id, name, now })) };
  return known.list;
}

// The terminal agents and their cautious mode: they start on the request at once. Claude Code plans: it only reads until the
// user approves the plan — the user's allow rules would let it act unasked in "default".
const TERMINAL: Partial<Record<AgentId, [string, string[]]>> = {
  'claude-terminal': ['claude', ['--permission-mode', 'plan']],
  codex: ['codex', ['--sandbox', 'read-only', '-a', 'on-request']],
  gemini: ['gemini', ['--approval-mode', 'default', '-i']],
};

// cmd.exe starts them: the `.cmd` launchers need it, and `start` gives a terminal agent a window of its own (Windows
// Terminal's where that is the default terminal). No argument holds a `"`: Windows paths cannot, agentPrompt swaps it out.
// ponytail: cmd expands a %NAME% of an existing variable in the request; a question naming one is rare. "!" it does not (/v:off).
// A trailing "\" is doubled: `"C:\"` would read as an escaped quote.
const q = (s: string) => `"${s.replace(/\\+$/, m => m + m)}"`;
const cmd = (line: string) => new Promise<void>((ok, no) => {
  spawn(process.env.ComSpec ?? 'cmd.exe', ['/d', '/v:off', '/s', '/c', `"${line}"`], { windowsVerbatimArguments: true, windowsHide: true, stdio: 'ignore' })
    .on('error', no).on('exit', code => (code ? no(new Error(`cmd: exit code ${code}`)) : ok())); // a folder gone: start fails
});
const link = (base: string, params: Record<string, string>) => `${base}?${Object.entries(params).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&')}`;

export async function launch(id: AgentId, dir: string, prompt: string, images: string[]) {
  const term = TERMINAL[id];
  if (term) {
    const exe = onPath([term[0]]);
    if (!exe) throw new Error(`${term[0]}: not found`);
    // Codex takes the pictures itself; the others read them from the folder chat.md names
    const args = [...term[1], ...(id === 'codex' ? [...images.flatMap(i => ['-i', i]), '-C', dir] : []), prompt];
    return cmd(`start "Soroka" /D ${q(dir)} ${[exe, ...args].map(q).join(' ')}`);
  }
  if (id === 'claude-desktop') return shell.openExternal(link('claude://code/new', { folder: dir, q: prompt }));
  if (id === 'copilot') return shell.openExternal(link('vscode://agents/new', { prompt, workspace: dir }));
  // The folder's window first; the request then goes to the editor's window in front.
  // ponytail: a fixed 2 s; wait for the window if the request lands in another one
  const editor = id === 'cursor' ? 'cursor' : 'code';
  await cmd(`${q(onPath([editor]) ?? editor)} ${q(dir)}`);
  await new Promise(r => setTimeout(r, 2000));
  await shell.openExternal(id === 'cursor' ? link('cursor://anysphere.cursor-deeplink/prompt', { text: prompt }) : link('vscode://anthropic.claude-code/open', { prompt }));
}

// "Carry on in Claude" (the summary tab): the session a code question ran, in a terminal of its own in its folder, in plan mode as
// the terminal agent starts — it read colleagues' messages, so it acts only once the user approves its plan. The id goes into a
// cmd line: only a session id passes.
export function resume(dir: string, session: string) {
  if (!isSessionId(session)) throw new Error('bad session');
  const exe = find();
  if (!exe) throw new Error('claude: not found');
  return cmd(`start "Soroka" /D ${q(dir)} ${[exe, ...TERMINAL['claude-terminal']![1], '--resume', session].map(q).join(' ')}`);
}
