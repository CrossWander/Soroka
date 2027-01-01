// requestDone(): when a card made on request (✨ a reply, ✍ improve, a Claude session's draft) is done by itself.
import { expect, test, vi } from 'vitest';

vi.mock('../src/base', () => ({ settings: {}, state: {}, log: () => {} }));
const { requestDone } = await import('../src/filters');

const now = 1_000_000_000_000, hour = 3_600_000;
const asked = { preview: 'Олена: коли?', at: now - hour };

test('requestDone: a reply asked for is answered once the user wrote in its chat; not by the other side, not before', () => {
  expect(requestDone(asked, 'Вы: завтра', true, now)).toBe('answered');
  expect(requestDone(asked, 'Олена: ще?', false, now)).toBeUndefined();
  expect(requestDone(asked, asked.preview, true, now)).toBeUndefined();
});

test("requestDone: a Claude session's draft outlives the user's own words in its chat — it waits to be sent or turned down (2026-12-10)", () => {
  expect(requestDone({ ...asked, from: 'ai' }, 'Вы: не бойся сейчас', true, now)).toBeUndefined();
});
test('requestDone: an answer Soroka prepared by itself is over once the user has written there: nobody asked for it', () => {
  const take = { files: [], branch: '' };
  expect(requestDone({ ...asked, from: 'ai', take }, 'Вы: гляну', true, now)).toBe('answered');
  expect(requestDone({ ...asked, from: 'ai', take }, 'Олена: ще?', false, now)).toBeUndefined();
});

test('requestDone: either goes after a day untouched, unless a reminder is set on it', () => {
  const old = { ...asked, at: now - 25 * hour };
  expect(requestDone(old, asked.preview, false, now)).toBe('rejected');
  expect(requestDone({ ...old, from: 'ai' }, 'Вы: ок', true, now)).toBe('rejected');
  expect(requestDone({ ...old, remindAt: now + hour }, asked.preview, false, now)).toBeUndefined();
  expect(requestDone({ ...old, from: 'ai', take: { files: [], branch: '' } }, asked.preview, false, now)).toBe('rejected');
  expect(requestDone({ ...old, from: 'ai', take: { files: [], branch: '', marked: now - 25 * hour } }, asked.preview, false, now), 'an answer Soroka promised there').toBeUndefined();
});
