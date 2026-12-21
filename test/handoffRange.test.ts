// «↗ Агент» on a card that answers an agent's message (2026-12-21): the chat from that message on, 5 s of clock drift
// before it; a period the user picked under ▾ stays theirs (undefined: the period's own range).
import { expect, test } from 'vitest';
import { sinceAgent } from '../src/handoff';

test('sinceAgent: from the agent\'s message, unless another period was picked', () => {
  expect(sinceAgent('q', 10_000)).toEqual({ since: 5_000 });
  expect(sinceAgent('d7', 10_000)).toBeUndefined();
  expect(sinceAgent('q')).toBeUndefined();
});
