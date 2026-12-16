// The AIs looked for again (aiuse refreshAi) answer once they are found: an AI found for the first time lists its models
// after that, not before it (review of Q62: Codex's "debug models" took up to 60 s, and the settings' switch and the
// guide's «Далі» showed nothing meanwhile).
import { expect, test, vi } from 'vitest';

const h = vi.hoisted(() => ({ listed: 0 }));
vi.mock('electron', () => ({ clipboard: {}, shell: {} }));
vi.mock('../src/ai', () => ({ detect: async () => [{ id: 'codex', name: 'Codex', ready: true }], providerOf: (m: string) => m.split(':')[0],
  models: () => { h.listed++; return new Promise(() => {}); } })); // its list never comes
vi.mock('../src/base', () => ({ log() {}, errorText: String, saveState() {}, serial: (fn: () => unknown) => fn(), settings: { aiOff: false }, state: { models: {} } }));
vi.mock('../src/i18n', () => ({ t: (k: string) => k }));
vi.mock('../src/tray', () => ({ refreshTray() {} }));
vi.mock('../src/panel', () => ({ toPanel() {}, showSettings() {} }));
for (const m of ['teams', 'filters', 'toast', 'main', 'teamsWindow', 'store']) vi.doMock(`../src/${m}`, () => ({}));
const { refreshAi } = await import('../src/aiuse');

test('refreshAi: found, it answers; the new AI lists its models after', async () => {
  const found = await Promise.race([refreshAi(), new Promise(r => setTimeout(() => r('waited'), 200))]);
  expect(found).toEqual([{ id: 'codex', name: 'Codex', ready: true }]);
  expect(h.listed).toBe(1);
});
