import { expect, test } from 'vitest';
import { recentChats } from '../src/storeMap';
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
