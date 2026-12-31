// «↗ Агент» on a card that answers an agent's message (2026-12-21): the chat from that message on, 5 s of clock drift
// before it; a period the user picked under ▾ stays theirs (undefined: the period's own range).
import { expect, test } from 'vitest';
import fs from 'node:fs';
import { findMarks, renderChat, sinceAgent, writeHandoff } from '../src/handoff';

test('sinceAgent: from the agent\'s message, unless another period was picked', () => {
  expect(sinceAgent('q', 10_000)).toEqual({ since: 5_000 });
  expect(sinceAgent('d7', 10_000)).toBeUndefined();
  expect(sinceAgent('q')).toBeUndefined();
});

// 2026-12-29: the agent quotes a message by its number (draft_reply)
test('renderChat: a message\'s number beside its time, where the agent was given one', () => {
  const line = { author: 'Олена', mine: false, time: '29.12 17:02', text: 'коли?', images: [] };
  const md = renderChat({ header: 'H', title: 'T', period: '', lines: [{ ...line, id: '1766000000001' }, line], marks: findMarks([]), talk: [], fence: 'F', noImage: '' });
  expect(md).toContain('\n[29.12 17:02 #1766000000001] Олена: коли?\n[29.12 17:02] Олена: коли?\n');
});

// 2026-12-24: a receipt's number with a Cyrillic letter in front went to the agent as an issue key
test('findMarks: an issue key stands on its own; a document\'s number (a letter before it, zeros in front) is none', () => {
  expect(findMarks(['Чек ЧYUB1-0021, накладна AB12-0007, див. POS-123, https://jira.example.test/browse/DK-1156, гілка DK-77-print', 'POS-123Ж']).jira)
    .toEqual(['POS-123', 'DK-1156', 'DK-77']);
});

test('writeHandoff: the folder by its full name — Windows gives the temp folder by a short one (USERNA~1), which Claude Code opens for nobody', () => {
  const dir = writeHandoff([{ name: 'chat.md', data: 'x' }]);
  try { expect(dir).toBe(fs.realpathSync.native(dir)); } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
