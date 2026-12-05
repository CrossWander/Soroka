import { expect, test } from 'vitest';
import { recentChats, mergeChats, disputeKey, compareChats, askedText, lastIsMine } from '../src/storeMap';
import type { Chat } from '../src/teams';

const DAY = 86_400_000, now = Date.UTC(2026, 11, 3, 12);
const chat = (i: number, daysAgo?: number): Chat => ({ id: `c${i}`, title: `T${i}`, preview: '', time: '', type: 'group', unread: false, mention: false,
  ...(daysAgo === undefined ? {} : { lastAt: now - daysAgo * DAY }) });

test('the picker offers the 25 newest chats and every other one with a message in the last 2 weeks', () => {
  const list = [...Array.from({ length: 30 }, (_, i) => chat(i, i * 0.4)), chat(30, 20), chat(31, 13)]; // newest first, as Teams keeps them
  expect(recentChats(list, now).map(c => c.id)).toEqual([...Array.from({ length: 30 }, (_, i) => `c${i}`), 'c31']);
});

test('after a long break the 25 newest are still there', () => {
  const list = Array.from({ length: 40 }, (_, i) => chat(i, 30 + i));
  expect(recentChats(list, now)).toHaveLength(25);
});

test('the drawn list (no times known) stays whole', () => {
  const list = Array.from({ length: 25 }, (_, i) => chat(i));
  expect(recentChats(list, now)).toHaveLength(25);
});

// The local data and the drawn list disagree on a chat (a race, or a chat that stays apart): the readers keep every chat of the
// data, that one as the screen draws it; the same disagreement asks for one more look only once.
test('a disagreement keeps the data list, the disputed chat as drawn', () => {
  const data = [{ ...chat(1), unread: true, preview: 'new', lastId: '200' }, { ...chat(2), lastId: '100' }, { ...chat(3), lastId: '50' }];
  const screen = [{ ...chat(1), preview: 'old' }, chat(2)];
  expect(mergeChats(screen, data).map(c => [c.id, c.unread, c.preview])).toEqual([['c1', false, 'old'], ['c2', false, ''], ['c3', false, '']]);
  expect(mergeChats(screen, data)[1]).toBe(data[1]); // agreed ones stay the data's own (lastId kept)
});
test('the same disagreement has the same key; none has none', () => {
  const data = [{ ...chat(1), unread: true }, chat(2)], screen = [chat(1), chat(2)];
  expect(disputeKey(screen, data)).toBe(disputeKey([chat(2), chat(1)], [...data].reverse()));
  expect(disputeKey(screen, data)).not.toBe(disputeKey(screen, [chat(1), { ...chat(2), unread: true }]));
  expect(disputeKey(screen, [chat(1), chat(2)])).toBe('');
});
test("the log line names the kind of the data's last message, never the chat", () => {
  expect(compareChats([chat(1)], [{ ...chat(1), unread: true, lastKind: 'ThreadActivity/AddMember' }])).toEqual(['unread group screen=false data=true last=ThreadActivity/AddMember']);
});

// The user's own question the chat ends on (reminders): the whole text from Teams' local data; the drawn list only by its
// "Вы: …" preview, which Teams cuts
test('a question of the user: whole from the data, the preview only from the drawn list', () => {
  const long = `${'слово '.repeat(40)}когда будет готово?`;
  expect(askedText({ ...chat(1), lastId: '9', lastMine: true, lastText: long, preview: `Вы: ${long.slice(0, 60)}…` })).toBe(long);
  expect(askedText({ ...chat(1), lastId: '9', lastMine: true, lastText: 'ок, спасибо', preview: 'Вы: ок, спасибо' })).toBe('');
  expect(askedText({ ...chat(1), lastId: '9', lastMine: false, lastText: 'а ты?', preview: 'а ты?' })).toBe('');
  expect(askedText({ ...chat(1), preview: 'Вы: идём?' })).toBe('идём?');
  expect(askedText({ ...chat(1), unread: true, preview: 'Вы: идём?' })).toBe(''); // anyone can be named "Вы"; the user's own leaves it read
  expect([lastIsMine({ ...chat(1), lastMine: true, preview: 'Ви: так' }), lastIsMine({ ...chat(1), preview: 'Ви: так' }), lastIsMine({ ...chat(1), preview: 'так' })]).toEqual([true, true, false]);
});
