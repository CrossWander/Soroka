// The AIs looked for again (aiuse refreshAi) answer once they are found: an AI found for the first time lists its models
// after that, not before it (review of Q62: Codex's "debug models" took up to 60 s, and the settings' switch and the
// guide's «Далі» showed nothing meanwhile).
import { expect, test, vi } from 'vitest';

const h = vi.hoisted(() => ({ listed: 0, claude: undefined as { ready: boolean } | undefined, steps: [] as string[], fail: false }));
vi.mock('electron', () => ({ clipboard: {}, shell: {} }));
vi.mock('../src/ai', () => ({ detect: async () => { h.steps.push('detect'); return h.claude ? [{ id: 'claude', name: 'Claude Code', ...h.claude }] : [{ id: 'codex', name: 'Codex', ready: true }]; }, providerOf: (m: string) => m.split(':')[0],
  models: async (ids: string[]) => { h.listed++; h.steps.push(`models ${ids}`); return ids[0] === 'codex' ? new Promise(() => {}) : { 'claude:claude-opus-5-6': 'ok' }; } })); // Codex's list never comes
vi.mock('../src/claude', () => ({ update: async () => { h.steps.push('update'); if (h.fail) throw new Error('no network'); return 'up to date'; } }));
vi.mock('../src/base', () => ({ log: (...x: unknown[]) => { h.steps.push(x.join(' ')); }, errorText: String, saveState() {}, serial: (fn: () => unknown) => fn(), settings: { aiOff: false, draftModel: '', summaryModel: '', triageModel: '' }, state: { models: {} } }));
vi.mock('../src/i18n', () => ({ t: (k: string) => k }));
vi.mock('../src/tray', () => ({ refreshTray() {} }));
vi.mock('../src/panel', () => ({ toPanel() {}, showSettings() {} }));
for (const m of ['teams', 'filters', 'toast', 'main', 'teamsWindow', 'store']) vi.doMock(`../src/${m}`, () => ({}));
const { refreshAi, refreshModels } = await import('../src/aiuse');

test('refreshAi: found, it answers; the new AI lists its models after', async () => {
  const found = await Promise.race([refreshAi(), new Promise(r => setTimeout(() => r('waited'), 200))]);
  expect(found).toEqual([{ id: 'codex', name: 'Codex', ready: true }]);
  expect(h.listed).toBe(1);
});

// Claude Code names the newest models its version knows, and only a terminal's updates itself: 2.1.347 said Opus 5.5 two weeks on (2026-12-28)
test('refreshModels: Claude Code in use is updated first, then looked for and asked; not updated, it is asked all the same', async () => {
  const run = async () => { h.steps = []; const found = await refreshModels(); return [found, h.steps]; };
  h.claude = { ready: true }; await refreshAi();
  expect(await run()).toEqual([{ 'claude:claude-opus-5-6': 'ok' }, ['update', 'claude update: up to date', 'detect', 'models claude']]);
  h.fail = true;
  expect(await run()).toEqual([{ 'claude:claude-opus-5-6': 'ok' }, ['update', 'claude update: Error: no network', 'detect', 'models claude']]);
  h.claude = { ready: false }; await refreshAi();
  expect(await run(), 'signed out: its program is not touched').toEqual([{}, ['detect', 'models ']]);
});
