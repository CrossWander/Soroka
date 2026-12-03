import { expect, test } from 'vitest';
import { seenKey, sameMessage } from '../src/storeMap';
import type { Chat } from '../src/teams';

const chat = (o: Partial<Chat>): Chat => ({ id: 'c', title: 'T', preview: 'ok', time: '12:30', type: 'direct', unread: true, mention: false, ...o });

test('from the local data a message is known by its id', () => {
  const seen = seenKey(chat({ lastId: '1733220000000' }));
  expect(sameMessage(seen, chat({ lastId: '1733220000000', preview: 'ok (edited)' }))).toBe(true);
  // past midnight the list shows a date: the same short text is still a new message when its id is new
  expect(sameMessage(seen, chat({ lastId: '1733290000000', time: '03.12' }))).toBe(false);
});

test('a look on either path knows what the other announced', () => {
  expect(sameMessage(seenKey(chat({ lastId: '1733220000000' })), chat({}))).toBe(true); // drawn list after local data
  expect(sameMessage(seenKey(chat({})), chat({ lastId: '1733220000000' }))).toBe(true); // local data after the drawn list
  expect(sameMessage(seenKey(chat({})), chat({ lastId: '1733220000000', preview: 'new' }))).toBe(false);
});

test('the drawn list keeps its rules', () => {
  expect(sameMessage('12:30|ok', chat({}))).toBe(true);
  expect(sameMessage('12:30|ok', chat({ time: '03.12' }))).toBe(true); // the same message a day on
  expect(sameMessage('12:30|ok', chat({ time: '12:31' }))).toBe(false);
  expect(sameMessage(undefined, chat({}))).toBe(false);
});
