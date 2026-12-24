// «↗ Агент» on a card that answers an agent's message (2026-12-21): the chat from that message on, 5 s of clock drift
// before it; a period the user picked under ▾ stays theirs (undefined: the period's own range).
import { expect, test } from 'vitest';
import { findMarks, sinceAgent } from '../src/handoff';

test('sinceAgent: from the agent\'s message, unless another period was picked', () => {
  expect(sinceAgent('q', 10_000)).toEqual({ since: 5_000 });
  expect(sinceAgent('d7', 10_000)).toBeUndefined();
  expect(sinceAgent('q')).toBeUndefined();
});

// 2026-12-24: a receipt's number with a Cyrillic letter in front went to the agent as an issue key
test('findMarks: an issue key stands on its own; a document\'s number (a letter before it, zeros in front) is none', () => {
  expect(findMarks(['Чек ЧYUB1-0021, накладна AB12-0007, див. POS-123, https://jira.example.test/browse/DK-1156, гілка DK-77-print', 'POS-123Ж']).jira)
    .toEqual(['POS-123', 'DK-1156', 'DK-77']);
});
