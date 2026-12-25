// Claude Code signed out says authMethod "none": it is not signed in, and not an API account either (ai.ts detect).
// Nothing else is found here: no program on the PATH.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test, vi } from 'vitest';

vi.mock('node:fs', async () => {
  const fs = await vi.importActual<typeof import('node:fs')>('node:fs');
  return { default: { ...fs, statSync: () => { throw new Error('none'); } } };
});
vi.mock('../src/i18n', () => ({ t: (k: string) => k }));
vi.mock('../src/claude', () => ({ find: () => 'claude.exe', usage: {}, execText: async () => '',
  info: async () => ({ version: '2.1.0', loggedIn: false, authMethod: 'none' }) }));
const { detect, setup } = await import('../src/ai');

test('Claude Code signed out: not signed in, not an API account', async () => {
  expect((await detect()).find(p => p.id === 'claude')).toMatchObject({ loggedIn: false, api: false, ready: false });
});
test('system texts a crash left behind go at the start: from the folder the AIs run in and, of old versions, from the app\'s own', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'soroka-ai-test-')), ls = () => fs.readdirSync(dir, { recursive: true }).map(String).sort();
  fs.mkdirSync(path.join(dir, 'ai'));
  for (const f of ['prompt-1793986747746-hoa4ev.txt', 'state.json', 'prompt-notes.md', path.join('ai', 'prompt-1-a.txt'), path.join('ai', 'x.txt')]) fs.writeFileSync(path.join(dir, f), 'x');
  setup(dir);
  expect(ls()).toEqual(['ai', path.join('ai', 'x.txt'), 'prompt-notes.md', 'state.json']);
  fs.rmSync(dir, { recursive: true });
});
