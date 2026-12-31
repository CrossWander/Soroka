// A code question (claude.askCode) may only read: Claude Code's arguments for it, the session id that may reach a cmd line
// (agents.resume), and the answer's last event every AI call reads (claude.result).
import path from 'node:path';
import { execFile } from 'node:child_process';
import { expect, test, vi } from 'vitest';
import { codeArgs, DENIED, info, isSessionId, noFiles, plainAt, result, update, usage } from '../src/claude';

// info(): Claude Code found at its first place, and what it prints for each command; a failure exits with 1
const printed: Record<string, { code: number; out: string }> = {};
const disk = { is: (_p: string) => true, desktop: [] as string[] }; // the files there are; Claude Desktop's folder of its own copies
vi.mock('node:fs', async orig => {
  const fs = (await orig()) as typeof import('node:fs');
  const statSync = (p: string) => ({ isFile: () => disk.is(p) }), readdirSync = () => disk.desktop;
  return { ...fs, statSync, readdirSync, default: { ...fs, statSync, readdirSync } };
});
vi.mock('node:child_process', () => ({ spawn: vi.fn(), execFile: vi.fn((_f: string, args: string[], _o: unknown, cb: (e: Error | null, out: string, err: string) => void) => {
  const p = printed[args.join(' ')] ?? { code: 0, out: '' };
  queueMicrotask(() => cb(p.code ? Object.assign(new Error(`Command failed: claude.exe ${args.join(' ')}`), { code: p.code }) : null, p.out, ''));
  return { stdin: { on() {}, end() {} }, kill() {} };
}) }));

test('a code question reads only: exactly Read, Grep, Glob and the hand-off folder; no MCP, none of the user\'s settings; its session kept', () => {
  expect(codeArgs('claude-opus-5-5', 'C:\\Temp\\Soroka-handoff\\x', 'C:\\Temp\\Soroka-handoff\\x\\prompt.txt')).toEqual(['-p', '--model', 'claude-opus-5-5',
    '--tools', 'Read,Grep,Glob', '--add-dir', 'C:\\Temp\\Soroka-handoff\\x', '--append-system-prompt-file', 'C:\\Temp\\Soroka-handoff\\x\\prompt.txt',
    '--strict-mcp-config', '--setting-sources', '', '--output-format', 'json']);
  expect(codeArgs('', 'h', 'f')).toEqual(['-p', '--tools', 'Read,Grep,Glob', '--add-dir', 'h', '--append-system-prompt-file', 'f',
    '--strict-mcp-config', '--setting-sources', '', '--output-format', 'json']); // no Claude summary model: Claude Code's own
});

test('a look Soroka starts itself: the same, with the files of settings and passwords closed and no session kept', () => {
  const args = codeArgs('m', 'h', 'f', true), at = args.indexOf('--disallowedTools');
  expect(args.slice(at + 1, at + 1 + DENIED.length)).toEqual(DENIED);
  expect(args[at + 1 + DENIED.length]).toMatch(/^--/); // the option takes every word after it
  for (const n of ['.env*', '*.env', 'appsettings*.json', 'local.settings.json', 'launchSettings.json', '.mcp.json', '*.config', '*.yml', '*.yaml', '.npmrc', '*.pubxml', '*secret*', '*credential*', '*.pem', '*.pfx', '*.p12', '*.key', '.git/**'])
    expect(DENIED).toContain(`Read(**/${n})`);
  expect(args).toContain('--no-session-persistence');
  expect(args.filter((a, i) => !(i >= at && i <= at + DENIED.length) && a !== '--no-session-persistence')).toEqual(codeArgs('m', 'h', 'f')); // and nothing else is another
});

test('noFiles: no @path of a chat reaches the program as one, which would read that file into the request; plainAt gives the answer its «@» back', () => {
  for (const s of ['see @~/.ssh/config', '@"C:\\x y.txt"', '(@./a) @@b x@y.ua']) {
    expect(noFiles(s)).not.toMatch(/@(?!\u2060)/);
    expect(plainAt(noFiles(s))).toBe(s);
  }
});
test('every program runs with the current folder out of the search: a node.cmd in the user\'s project is not the node npm\'s launcher calls', async () => {
  await info();
  expect((vi.mocked(execFile).mock.lastCall![2] as { env: NodeJS.ProcessEnv }).env.NoDefaultCurrentDirectoryInExePath).toBe('1');
});

test('isSessionId: only a session id as Claude Code prints it', () => {
  expect(isSessionId('0b1c2d3e-0000-4000-8000-000000000001')).toBe(true);
  for (const s of ['x" & calc & "', '', '0b1c2d3e-0000-4000-8000-000000000001\n']) expect(isSessionId(s), JSON.stringify(s)).toBe(false);
});

test('result: the last event of a list, or the one object; its tokens counted; an error answer throws its text', () => {
  let spent = 0;
  const was = usage.onSpent;
  usage.onSpent = n => { spent += n; };
  try {
    expect(result('{"result":"ok","session_id":"s1"}')).toMatchObject({ result: 'ok', session_id: 's1' });
    expect(result('[{"type":"system"},{"type":"result","result":"done","session_id":"s2","usage":{"input_tokens":3,"output_tokens":2}}]'))
      .toMatchObject({ result: 'done', session_id: 's2' });
    expect(spent).toBe(5);
    expect(() => result('{"is_error":true,"result":"Credit balance is too low"}')).toThrow('Claude Code: Credit balance is too low');
  } finally { usage.onSpent = was; }
});

test('info: signed out, `auth status` exits with 1 and still prints its JSON: not signed in, not an error (2026-12-16)', async () => {
  printed['--version'] = { code: 0, out: '2.1.0 (Claude Code)\n' };
  printed['auth status'] = { code: 1, out: '{"loggedIn":false,"authMethod":"none"}\n' };
  const out = await info();
  expect(out).toMatchObject({ version: '2.1.0', loggedIn: false });
  expect(out.error).toBeUndefined();
  printed['auth status'] = { code: 1, out: 'something broke\n' }; // no JSON: the error it was
  expect((await info()).error).toContain('Command failed');
});

test('update: Claude Code updates itself, asked by its own command; a failure is told; the copy inside Claude Desktop, or none, is left alone', async () => {
  const runs = vi.mocked(execFile).mock.calls, from = runs.length, ran = () => runs.slice(from).map(c => [path.basename(String(c[0])), (c[1] as string[]).join(' ')]);
  printed.update = { code: 0, out: 'Current version: 2.1.0\nChecking for updates to latest version…\nClaude Code is up to date (2.1.0)\n' };
  expect(await update()).toBe('Claude Code is up to date (2.1.0)');
  printed.update = { code: 1, out: 'Current version: 2.1.0\nno network\n' };
  await expect(update()).rejects.toThrow('Command failed');
  expect(ran()).toEqual([['claude.exe', 'update'], ['claude.exe', 'update']]);
  try {
    disk.desktop = ['2.1.0']; disk.is = p => p.includes(path.join('Claude', 'claude-code', '2.1.0'));
    expect(await update()).toBeUndefined();
    disk.is = () => false;
    expect(await update()).toBeUndefined();
  } finally { disk.is = () => true; disk.desktop = []; }
  expect(ran()).toHaveLength(2);
});
