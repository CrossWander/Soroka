// What the quick view draws during a call (src/quickData.ts), from Teams' saved data: the chats as the list draws them, a
// chat's latest messages with their reactions grouped, pictures counted and files by name, and the chat shown first.
import { expect, test } from 'vitest';
import { pickOpen, toQuickChats, toQuickMsgs } from '../src/quickData';
import type { StoreMessage } from '../src/storePage';
import type { Chat } from '../src/teams';

const msg = (over: Partial<StoreMessage> = {}): StoreMessage => ({ id: '1', at: 1000, author: 'Іван', from: 'i', mine: false, text: 'Привіт', images: [], ...over });

test('toQuickMsgs: reactions grouped by their emoji, in the order first put, with counts', () => {
  const [m] = toQuickMsgs([msg({ reactions: [{ key: 'like', from: 'a', at: 1 }, { key: 'like', from: 'b', at: 2 }, { key: 'heart', from: 'a', at: 3 },
    { key: '1f602_joy', from: 'c', at: 4 }] })]);
  expect(m.reactions).toEqual([{ emoji: '👍', count: 2 }, { emoji: '❤️', count: 1 }, { emoji: '😂', count: 1 }]);
});

test('toQuickMsgs: pictures counted, files by name, a quote kept', () => {
  const [a, b] = toQuickMsgs([msg({ images: ['u1', 'u2'], files: [{ name: 'a.pdf', url: 'https://x/a.pdf' }], quote: 'Звіт', replyTo: 'Ви' }), msg({ id: '2' })]);
  expect(a).toEqual({ id: '1', at: 1000, author: 'Іван', mine: false, text: 'Привіт', quote: 'Звіт', replyTo: 'Ви', images: 2, files: ['a.pdf'], reactions: [] });
  expect(b.files).toEqual([]);
  expect(b.images).toBe(0);
});

test('toQuickChats: only what the view draws', () => {
  const chat: Chat = { id: 'c1', title: 'Олена', preview: 'Глянь', time: '12:38', type: 'direct', unread: true, mention: false,
    lastId: '9', lastAt: 5, lastMine: false, lastAuthor: 'Олена', lastKind: 'Text', lastText: 'Глянь' };
  expect(toQuickChats([chat])).toEqual([{ id: 'c1', title: 'Олена', preview: 'Глянь', time: '12:38', unread: true, mention: false }]);
});

test('pickOpen: the target, else the newest, else none', () => {
  const chats = toQuickChats(['a', 'b'].map(id => ({ id, title: id, preview: '', time: '', type: 'group', unread: false, mention: false })));
  expect(pickOpen(chats, 'b')).toBe('b');
  expect(pickOpen(chats, 'zz')).toBe('a');
  expect(pickOpen(chats, '')).toBe('a');
  expect(pickOpen([], 'b')).toBe('');
});
