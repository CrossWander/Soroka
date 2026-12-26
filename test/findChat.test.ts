// The chat an agent names (teams.findChat): by its key from the hand-off, by its title, by a part of it. Two chats may have one title
// (a meeting held again, a group made twice): a reply must not go into the other one.
import { expect, test } from 'vitest';
import { findChat, type Chat } from '../src/teams';
import { chatKey } from '../src/channelPost';

const chat = (id: string, title: string, time = '10:00') => ({ id, title, time }) as Chat;
const NEW = chat('19:b@thread.v2', 'Планування', '16:40'), OLD = chat('19:a@thread.v2', 'Планування', '18.12'), CHATS = [NEW, chat('19:c@thread.v2', 'Каса'), OLD, chat('19:d@thread.v2', 'Каса 2')];

test('by the key: that chat, whatever its title and the others\' titles', () => {
  expect(findChat(chatKey(OLD.id), CHATS, true)).toBe(OLD);
  expect(() => findChat(chatKey('19:gone@thread.v2'), CHATS, true)).toThrow('no chat matches');
});

test('one title of two chats: to write into, none is picked and both keys are told; to read, the newest', () => {
  expect(findChat('Планування', CHATS)).toBe(NEW);
  let e: Error & { status?: number } = new Error();
  try { findChat('Планування', CHATS, true); } catch (x) { e = x as Error; }
  expect(e.status).toBe(409);
  expect(e.message).toContain(`${chatKey(NEW.id)} (last message 16:40)`);
  expect(e.message).toContain(`${chatKey(OLD.id)} (last message 18.12)`);
  expect(e.message).toContain('ask the user');
});

test('a title only one chat has exactly, or a part only one has, is that chat', () => {
  expect(findChat('Каса', CHATS, true).id).toBe('19:c@thread.v2');
  expect(findChat('аса 2', CHATS, true).id).toBe('19:d@thread.v2');
  expect(() => findChat('Кас', CHATS)).toThrow('ambiguous');
});
