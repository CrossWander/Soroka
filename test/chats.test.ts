import { expect, test } from 'vitest';
import { recentChats, mergeChats, disputeKey, compareChats, askedText, lastIsMine, toChats, toMessages } from '../src/storeMap';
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

// Teams keeps no preview for some chats (loaded by its startup jobs): the list is built from the message, and a group's
// then names its author as the drawn list does ("Name: …"), so the "Not to AI" people are known by it (filters.authorOf)
test("a group chat with no stored preview names the last message's author", () => {
  const sc = { id: '19:g@thread.v2', type: 'Chat', title: 'Команда', preview: '', memberIds: [], lastId: '5', lastAt: now, lastFrom: '8:orgid:b',
    lastFromName: 'Іван Петренко', lastText: 'секретний текст', lastKind: 'RichText/Html', horizon: 9, mentionsMe: false };
  const [group, direct] = toChats({ me: '8:orgid:a', chats: [sc, { ...sc, id: '8:orgid:a_8:orgid:b@unq.gbl.spaces', title: 'Іван Петренко' }] }, now);
  expect([group.preview, direct.preview]).toEqual(['Іван Петренко: секретний текст', 'секретний текст']);
});

// The reactions go on as kinds, times and names: who by their own messages in the read (their id is not handed on)
test('toMessages: reactions named by the people\'s messages, unknown ones unnamed, no ids', () => {
  const s = (id: string, from: string, author: string, mine: boolean, reactions?: { key: string; from: string; at: number }[]) =>
    ({ id, at: Number(id), author, from, mine, text: 't', images: [], ...(reactions ? { reactions } : {}) });
  const all = [s('1', '8:orgid:a', 'Олена Приклад', false), s('2', '8:orgid:me', 'Вы', true, [{ key: 'like', from: '8:orgid:a', at: 5 }, { key: 'heart', from: '8:orgid:z', at: 6 }])];
  expect(toMessages(all.slice(1), all)[0].reactions).toEqual([{ key: 'like', who: 'Олена Приклад', at: 5 }, { key: 'heart', who: '', at: 6 }]);
  expect('reactions' in toMessages(all.slice(0, 1), all)[0]).toBe(false);
  expect(toMessages([{ ...all[0], ai: true }, all[0]]).map(m => m.ai)).toEqual([true, undefined]); // an AI's: the mark comes along
});

// The user's own reaction on their message is no colleague's answer to it (asks.ts reads reactions as answers)
test('toMessages: the user\'s own reactions left out', () => {
  const s = (id: string, from: string, mine: boolean, reactions?: { key: string; from: string; at: number }[]) =>
    ({ id, at: Number(id), author: mine ? 'Вы' : 'Олена Приклад', from, mine, text: 't', images: [], ...(reactions ? { reactions } : {}) });
  const all = [s('1', '8:orgid:a', false), s('2', '8:orgid:me', true, [{ key: 'like', from: '8:orgid:me', at: 5 }, { key: 'heart', from: '8:orgid:a', at: 6 }]),
    s('3', '8:orgid:me', true, [{ key: 'laugh', from: '8:orgid:me', at: 7 }])];
  const got = toMessages(all.slice(1), all);
  expect(got[0].reactions).toEqual([{ key: 'heart', who: 'Олена Приклад', at: 6 }]);
  expect('reactions' in got[1]).toBe(false);
});
