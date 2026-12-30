// The user's leave for an agent to write into a one-on-one by itself until the day ends (src/autoSend.ts): per chat and per
// agent, gone at midnight, 10 a rolling hour a chat.
import { expect, test } from 'vitest';
import { allow, allowedFor, live, revoke, takeSlot } from '../src/autoSend';

const at = (h: number, m = 0) => new Date(2027, 0, 5, h, m).getTime();
const leave = { chatId: 'c1', title: 'Олена Приклад', project: 'soroka', agent: 'c:\\work\\soroka' };

test('given at 10:00, it holds for that chat and that agent until midnight', () => {
  const list = allow([], leave, at(10));
  expect(allowedFor(list, 'c1', leave.agent, at(23, 59))).toBeTruthy();
  expect(allowedFor(list, 'c1', 'd:\\clones\\soroka', at(11))).toBeUndefined();
  expect(allowedFor(list, 'c2', leave.agent, at(11))).toBeUndefined();
  expect(allowedFor(list, 'c1', leave.agent, at(24, 1))).toBeUndefined();
  expect(live(list, at(24, 1))).toEqual([]);
});

test('given again, one leave, not two; taken back, none', () => {
  const list = allow(allow([], leave, at(10)), leave, at(12));
  expect(list).toHaveLength(1);
  expect(revoke(list, 'c1', 'soroka')).toEqual([]);
});

test('10 messages a rolling hour, then the card again', () => {
  const [a] = allow([], leave, at(10));
  for (let i = 0; i < 10; i++) expect(takeSlot(a, at(10, i))).toBe(true);
  expect(takeSlot(a, at(10, 30))).toBe(false);
  expect(takeSlot(a, at(11, 1))).toBe(true); // the first one's hour is over
});
