// Claude Code signed out says authMethod "none": it is not signed in, and not an API account either (ai.ts detect).
// Nothing else is found here: no program on the PATH.
import { expect, test, vi } from 'vitest';

vi.mock('node:fs', async () => {
  const fs = await vi.importActual<typeof import('node:fs')>('node:fs');
  return { default: { ...fs, statSync: () => { throw new Error('none'); } } };
});
vi.mock('../src/i18n', () => ({ t: (k: string) => k }));
vi.mock('../src/claude', () => ({ find: () => 'claude.exe', usage: {}, execText: async () => '',
  info: async () => ({ version: '2.1.0', loggedIn: false, authMethod: 'none' }) }));
const { detect } = await import('../src/ai');

test('Claude Code signed out: not signed in, not an API account', async () => {
  expect((await detect()).find(p => p.id === 'claude')).toMatchObject({ loggedIn: false, api: false, ready: false });
});
