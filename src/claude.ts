// Claude Code found on this computer: no API keys, every call counts against the plan of whoever signed in to Claude Code.
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { t } from './i18n';

export type ClaudeInfo = { path?: string; version?: string; loggedIn?: boolean; expiresAt?: string; authMethod?: string; plan?: string; error?: string };

function candidates() {
  const home = os.homedir();
  const names = process.platform === 'win32' ? ['claude.exe', 'claude.cmd'] : ['claude'];
  const dirs = [
    path.join(home, '.local', 'bin'), // native installer
    ...(process.env.PATH ?? '').split(path.delimiter),
    ...(process.platform === 'win32' ? [path.join(process.env.APPDATA ?? '', 'npm')] : ['/opt/homebrew/bin', '/usr/local/bin', path.join(home, '.claude', 'local')]),
    ...desktop(),
  ];
  return dirs.filter(d => path.isAbsolute(d)).flatMap(d => names.map(n => path.join(d, n))); // «.» on PATH would be whatever folder the app was started in
}
// Claude Desktop brings its own Claude Code, signed in with the same account: <app data>/Claude/claude-code/<version>/, newest first
function desktop() {
  const dir = process.platform === 'win32' ? path.join(process.env.APPDATA ?? '', 'Claude', 'claude-code') : path.join(os.homedir(), 'Library', 'Application Support', 'Claude', 'claude-code');
  try { return fs.readdirSync(dir).sort((a, b) => b.localeCompare(a, undefined, { numeric: true })).map(v => path.join(dir, v)); } catch { return []; }
}
export const find = () =>candidates().find(p => { try { return fs.statSync(p).isFile(); } catch { return false; } });

// Never the API: with one of these set, Claude Code would bill an API key or a cloud account instead of the signed-in plan.
const API_VARS = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX'];
// NoDefault…: cmd.exe looks for a program in the current folder first. npm's claude.cmd calls plain «node», and a code question runs in
// the user's project: a node.cmd lying there was started instead (seen 2026-12-30).
const env = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !API_VARS.includes(k.toUpperCase()))), NoDefaultCurrentDirectoryInExePath: '1' };

// «@path» in a request is a command to the program, not text for the model: Claude Code reads that file and adds it to the request, even with
// no tools (seen 2026-12-30), and other programs have such a command too. Chats are full of what others write, so no «@» of a request stays one.
const AT = '@\u2060'; // a word joiner: nothing is seen of it
export const noFiles = (s: string) => s.replaceAll('@', AT);
export const plainAt = (s: string) => s.replaceAll(AT, '@'); // the answer may repeat it

// One run of a program, its output as text; a failure carries what it printed (output, stdout). Past its time or stopped,
// its whole process tree goes: a .cmd runs under cmd.exe, and killing cmd.exe alone left the program itself running. So too past
// maxBuffer (characters), which Node's own limit does not do.
const TASKKILL = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'taskkill.exe'); // by its full path, as reg.exe in linkHandler.ts
type ExecOptions = { input?: string; timeout: number; signal?: AbortSignal; cwd?: string; shell?: boolean; maxBuffer?: number; env: NodeJS.ProcessEnv };
export function execText(file: string, args: string[], o: ExecOptions) {
  return new Promise<{ out: string; errOut: string }>((ok, no) => {
    let why = '';
    const p = execFile(file, args, { cwd: o.cwd ?? os.tmpdir(), maxBuffer: Infinity, windowsHide: true, shell: o.shell, env: o.env }, (err, out, errOut) => {
      clearTimeout(timer); o.signal?.removeEventListener('abort', abort);
      if (why) return no(Object.assign(new Error(why), { output: why, stdout: '' })); // cut short: half an answer is no answer
      if (err) return no(Object.assign(err, { output: `${out}\n${errOut}`, stdout: out }));
      ok({ out, errOut });
    });
    const stop = (reason: string) => {
      if (why) return;
      why = reason;
      if (process.platform === 'win32' && p.pid) spawn(TASKKILL, ['/PID', String(p.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }).on('error', () => p.kill());
      else p.kill();
    };
    const timer = setTimeout(() => stop(t('err.aiTimeout', { s: Math.round(o.timeout / 1000) })), o.timeout);
    const abort = () => stop(t('err.stopped'));
    let size = 0;
    for (const s of [p.stdout, p.stderr]) s?.on('data', (d: string) => { if ((size += d.length) > (o.maxBuffer ?? 1 << 23)) stop(t('err.aiLong')); });
    if (o.signal?.aborted) abort(); else o.signal?.addEventListener('abort', abort, { once: true });
    p.stdin?.on('error', () => {}); // a program that exits before reading its input
    p.stdin?.end(o.input ?? '');
  });
}
// npm installs a .cmd wrapper, which Node can start only through cmd.exe: then every argument needs quotes.
function exec(exe: string, args: string[], input: string | undefined, timeout: number, signal?: AbortSignal, cwd?: string, maxBuffer = 1 << 21) {
  const shell = exe.endsWith('.cmd');
  return execText(shell ? `"${exe}"` : exe, shell ? args.map(a => `"${a}"`) : args, { input, timeout, signal, cwd, shell, env, maxBuffer }).then(r => r.out.trim());
}

export async function info(): Promise<ClaudeInfo> {
  const exe = find();
  if (!exe) return {};
  try {
    const version = (await exec(exe, ['--version'], undefined, 20_000)).split(' ')[0];
    // signed out, it exits with 1 and still prints its JSON (2026-12-16): «Увійти», not an error
    const auth = JSON.parse(await exec(exe, ['auth', 'status'], undefined, 20_000).catch(events()));
    return { path: exe, version, loggedIn: !!auth.loggedIn, expiresAt: auth.loginExpiresAt, authMethod: auth.authMethod, plan: auth.subscriptionType };
  } catch (e) { return { path: exe, error: (e as Error).message.split('\n')[0] }; }
}

// Tokens each answer took (input, cache and output), as Claude Code reports them: the app shows the day's total.
export const usage = { onSpent: (_tokens: number) => {} };
export type Result = { result?: string; is_error?: boolean; usage?: Record<string, number>; session_id?: string };
export const isSessionId = (s: string) => /^[0-9a-f-]{36}$/i.test(s); // a session id as Claude Code prints it: the one text of a run that reaches a cmd line (agents.resume)

// a run that exits with 1 still prints its JSON events (an error answer); stopped, it has none
const events = (signal?: AbortSignal) => (e: unknown) => { const json = (e as { stdout?: string }).stdout?.trim(); if (json && /^[[{]/.test(json) && !signal?.aborted) return json; throw e; };
// the answer's last event: its tokens counted, an error answer thrown
export function result(out: string): Result {
  const r: Result = [JSON.parse(out)].flat().at(-1) ?? {}; // a list of events in current versions, one object in older ones
  const u = r.usage ?? {};
  usage.onSpent((u.input_tokens ?? 0) + (u.output_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0));
  if (r.is_error) throw Object.assign(new Error(`Claude Code: ${r.result}`), { output: r.result });
  return r;
}

// One answer, no tools, no MCP, no project settings: only the text the app passes in.
export async function ask(system: string, prompt: string, model: string, dataDir: string, signal?: AbortSignal) {
  const exe = find();
  if (!exe) throw Object.assign(new Error(t('err.claudeMissing')), { claude: 'missing' });
  const systemFile = path.join(dataDir, `prompt-${Date.now()}-${Math.random().toString(36).slice(2)}.txt`); // calls may overlap
  fs.writeFileSync(systemFile, system);
  try {
    return String(result(await exec(exe, ['-p', '--model', model, '--tools', '', '--system-prompt-file', systemFile, '--no-session-persistence',
      '--strict-mcp-config', '--setting-sources', '', '--output-format', 'json'], prompt, 180_000, signal, dataDir) // in the app's empty folder, never the user's projects
      .catch(events(signal))).result ?? '').trim();
  } catch (e) {
    if (signal?.aborted) throw new Error(t('err.stopped'));
    throw failure(e);
  } finally { fs.rmSync(systemFile, { force: true }); }
}

// "Look at the code" (the summary tab): Claude Code answers about a chat handed over in `handoff` (chat.md) with the code of
// `cwd`, reading only — Read, Grep, Glob; no commands, edits, web or MCP; none of the user's settings (hooks, permission rules).
// The session is kept for "Carry on in Claude" (agents.resume). 5 minutes at most. sealed: a look with no click of the user's (takeLook.ts).
export const CODE_TOOLS = 'Read,Grep,Glob';
// Closed to a look Soroka starts itself (takeLook.ts): the files that usually hold settings and passwords, for reading and for searching
export const DENIED = ['.env*', '*.env', 'appsettings*.json', 'local.settings.json', 'launchSettings.json', '.mcp.json', '*.config', '*.yml', '*.yaml', '.npmrc', '*.pubxml',
  '*secret*', '*credential*', '*.pem', '*.pfx', '*.p12', '*.key', '.git/**'].map(n => `Read(**/${n})`);
export const codeArgs = (model: string, handoff: string, systemFile: string, sealed = false) => ['-p', ...(model ? ['--model', model] : []), '--tools', CODE_TOOLS,
  '--add-dir', handoff, '--append-system-prompt-file', systemFile, ...(sealed ? ['--disallowedTools', ...DENIED, '--no-session-persistence'] : []),
  '--strict-mcp-config', '--setting-sources', '', '--output-format', 'json'];
export async function askCode(system: string, prompt: string, model: string, cwd: string, handoff: string, signal?: AbortSignal, sealed = false) {
  const exe = find();
  if (!exe) throw Object.assign(new Error(t('err.claudeMissing')), { claude: 'missing' });
  const systemFile = path.join(handoff, 'prompt.txt'); // goes with the hand-off folder
  fs.writeFileSync(systemFile, system);
  try {
    // ponytail: 32 MB of JSON events, every file read among them; raise for a project of huge files
    const r = result(await exec(exe, codeArgs(model, handoff, systemFile, sealed), prompt, 300_000, signal, cwd, 1 << 25).catch(events(signal)));
    return { text: String(r.result ?? '').trim(), session: String(r.session_id ?? '') };
  } catch (e) {
    if (signal?.aborted) throw new Error(t('err.stopped'));
    throw failure(e);
  }
}
// A failed run in a few words: sign-in, or the last line Claude Code printed
function failure(e: unknown) {
  const out = (e as { output?: string }).output ?? '';
  if (!(e as { stdout?: string }).stdout && out === (e as Error).message) return e as Error; // timed out or stopped: already in the user's words
  if (/log ?in|logged out|authenticat|\/login|expired/i.test(out)) return Object.assign(new Error(t('err.claudeLogin')), { claude: 'login' });
  return new Error(`Claude Code: ${out.trim().split('\n').pop() || (e as Error).message}`);
}

// An alias means the newest model this version knows, and Claude Code updates itself only when run in a terminal. Its own command does
// it, whatever way it was installed; the last line it prints. Claude Desktop's copy is the desktop app's to update.
export async function update() {
  const exe = find();
  if (!exe || desktop().includes(path.dirname(exe))) return;
  return (await exec(exe, ['update'], undefined, 600_000)).split('\n').pop(); // some 300 MB to download
}

// The model an alias ("opus") stands for today and whether the plan includes it: the CLI names the model in its
// first JSON event and reports "requires usage credits" and the like in the last one.
export async function probe(alias: string): Promise<{ id: string; error?: string }> {
  const exe = find();
  if (!exe) throw Object.assign(new Error(t('err.claudeMissing')), { claude: 'missing' });
  const out = await exec(exe, ['-p', '--model', alias, '--tools', '', '--system-prompt', 'Reply with one word.', '--no-session-persistence',
    '--strict-mcp-config', '--setting-sources', '', '--output-format', 'json'], 'OK', 60_000)
    .catch(e => { const json = (e as { stdout?: string }).stdout?.trim(); if (json && /^[[{]/.test(json)) return json; throw failure(e); }); // a model the plan lacks exits with 1
  const events = [JSON.parse(out)].flat();
  const result = events.at(-1);
  return { id: events.find(e => e.type === 'system')?.model || alias, error: result?.is_error ? String(result.result) : undefined };
}
