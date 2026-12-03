import { expect, test } from 'vitest';
import type { Status } from '../src/shared/ipc';

// the page's store asks for its texts through the preload's bridge as it loads: a stand-in that never answers
Object.assign(globalThis, { window: { bridge: { invoke: () => new Promise(() => {}), on: () => {} } } });
const { state, names } = await import('../web/settings/store');

test('the AI names stay the same object while the AIs do not change', () => {
  const status = (): Status => ({ ai: [{ id: 'claude', name: 'Claude' }] } as Status); // a new answer every 3 s
  state.status = status();
  const first = names.value;
  state.status = status();
  expect(names.value).toBe(first);
  state.status = { ai: [{ id: 'codex', name: 'Codex' }] } as Status;
  expect(names.value).toEqual({ codex: 'Codex' });
});
