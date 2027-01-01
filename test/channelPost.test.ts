// A channel post handed to an agent (src/channelPost.ts): the key its reply comes back with, and whether someone has taken
// the post already, so «Взяв у роботу» is not written over them.
import { expect, test } from 'vitest';
import { fromPostKey, markDue, postKey, taken, threadSeen } from '../src/channelPost';

test('postKey: channel and post in, the same out; anything else is no post', () => {
  const conv = '19:abc_DEF-1.2@thread.tacv2';
  expect(fromPostKey(postKey(conv, '1766000000000'))).toEqual({ conv, mid: '1766000000000' });
  expect(fromPostKey(` ${postKey(conv, '17')} `)).toEqual({ conv, mid: '17' });
  for (const s of ['POS 2.0 · General', 'post:19:x@thread.tacv2/', 'post:19:x@thread.v2/12', 'post:19:x@thread.tacv2/12a', 'post:19:x y@thread.tacv2/12'])
    expect(fromPostKey(s), s).toBeNull();
});

const post = { author: 'Олена Приклад', mine: false, text: 'Не друкується акт постановки на ВЗ' };
const reply = (author: string, text: string, mine = false) => ({ author, mine, text });
test('taken: a colleague\'s «took it» reply, or any reply of the user\'s own', () => {
  expect(taken([post])).toBe(false);
  expect(taken([post, reply('Іван Петренко', 'А який номер замовлення?')]), 'a question is not taking it').toBe(false);
  expect(taken([post, reply('Олена Приклад', 'Беру свої слова назад')]), 'the author\'s own words').toBe(false);
  for (const text of ['Взяв у роботу', 'взяла в работу', 'Беру', 'Візьму після обіду', 'В роботі 👀', 'возьму сегодня', 'Вже узяла'])
    expect(taken([post, reply('Дмитро Савіч', text)]), text).toBe(true);
  for (const text of ['Наберу тебе', 'Переберу чеки завтра']) expect(taken([post, reply('Марко Тест', text)]), 'another word').toBe(false);
  expect(taken([post, reply('Я', 'Дивлюсь', true)]), 'the user answered there already').toBe(true);
});

test('markDue: «Взяв у роботу» only under a post nobody took; no thread to look at, none', () => {
  expect(markDue([post])).toBe('due');
  expect(markDue([post, reply('Дмитро Савіч', 'Взяв у роботу')])).toBe('taken');
  expect(markDue(null)).toBe('unread');
  expect(markDue([])).toBe('unread');
});

test('threadSeen: who wrote each reply and who said they took it, with no names or texts in the log', () => {
  expect(threadSeen(null)).toBe('nothing');
  expect(threadSeen([post])).toBe('0 replies');
  const s = threadSeen([post, reply('Іван Петренко', 'А який номер?'), reply('Олена Приклад', 'Замовлення 123'), reply('Дмитро Савіч', 'Взяв у роботу'), reply('Іван Петренко', 'ок'), reply('Я', 'Дивлюсь', true)]);
  expect(s).toBe('5 replies: O1 P O2* O1 me');
  expect(s).not.toMatch(/Іван|Олена|Савіч|номер/);
});
