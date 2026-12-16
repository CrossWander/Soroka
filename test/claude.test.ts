// A code question (claude.askCode) may only read: Claude Code's arguments for it, the session id that may reach a cmd line
// (agents.resume), and the answer's last event every AI call reads (claude.result).
import { expect, test, vi } from 'vitest';
import { codeArgs, info, isSessionId, result, usage } from '../src/claude';

// info(): Claude Code found at its first place, and what it prints for each command; a failure exits with 1
const printed: Record<string, { code: number; out: string }> = {};
vi.mock('node:fs', async orig => {
  const fs = (await orig()) as typeof import('node:fs');
  const statSync = () => ({ isFile: () => true });
  return { ...fs, statSync, default: { ...fs, statSync } };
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
