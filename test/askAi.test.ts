// An AI past its plan's limit in the middle of an answer (aiuse askAi): the next one ready takes over, and a card says so;
// the mark on a card does not (watcher.ts triage: only on its own model), it just stays unmarked.
import { expect, test, vi } from 'vitest';

const h = vi.hoisted(() => ({ asked: [] as string[], toasts: [] as string[],
  settings: { aiOff: false, draftModel: 'claude:a', summaryModel: 'claude:a', triageModel: 'claude:a' }, models: { 'claude:a': 'ok', 'codex:b': 'ok' } as Record<string, string> }));
vi.mock('electron', () => ({ clipboard: {}, shell: {} }));
vi.mock('../src/ai', () => ({ SEALED: ['claude', 'codex'], detect: async () => ['claude', 'codex'].map(id => ({ id, name: id, ready: true })),
  providerOf: (m: string) => m.split(':')[0], models: async () => ({}),
  ask: async (_s: string, _p: string, model: string) => { h.asked.push(model); if (model.startsWith('claude')) throw Object.assign(new Error('limit'), { ai: 'limit' }); return 'так'; } }));
vi.mock('../src/base', () => ({ log() {}, errorText: String, saveState() {}, serial: (fn: () => unknown) => fn(), settings: h.settings, state: { models: h.models, toolsOk: [] } }));
vi.mock('../src/i18n', () => ({ t: (k: string) => k }));
vi.mock('../src/tray', () => ({ refreshTray() {} }));
vi.mock('../src/panel', () => ({ toPanel() {}, showSettings() {} }));
vi.mock('../src/toast', () => ({ toast: (o: { title: string }) => { h.toasts.push(o.title); } }));
for (const m of ['teams', 'filters', 'main', 'teamsWindow', 'store']) vi.doMock(`../src/${m}`, () => ({}));

test.each([['triageModel', ['claude:a'], []], ['draftModel', ['claude:a', 'codex:b'], ['toast.aiLimit']]] as const)('a limit reached mid-answer: %s', async (key, asked, toasts) => {
  vi.resetModules();
  h.asked.length = h.toasts.length = 0;
  const { askAi, refreshAi } = await import('../src/aiuse');
  await refreshAi();
  const got = await askAi({ system: '', prompt: '' }, key, undefined, true).catch(e => e.message);
  expect([got, h.asked, h.toasts]).toEqual([key === 'draftModel' ? 'так' : 'limit', asked, toasts]);
});
// The defaults move on with a new version of Soroka: another model must not come in place of the user's unsaid
test('before Claude Code is asked for its models: the newest ones, and the user\'s own pick from an older list', async () => {
  vi.resetModules();
  delete h.models['claude:a'];
  Object.assign(h.settings, { draftModel: 'claude:claude-sonnet-5-5', summaryModel: 'claude:claude-opus-5-6', triageModel: 'codex:c' });
  const { refreshAi, models, modelFor } = await import('../src/aiuse');
  await refreshAi();
  expect(Object.keys(models())).toEqual(['claude:claude-opus-5-6', 'claude:claude-sonnet-5-6', 'claude:claude-haiku-5-5', 'claude:claude-sonnet-5-5', 'codex:b']);
  expect(modelFor('draftModel')).toBe('claude:claude-sonnet-5-5');
});
