// What came into a chat or a post's thread after an agent got it (src/later.ts): the agent's card shows it, Send looks again.
import { beforeEach, expect, test, vi } from 'vitest';

const h = vi.hoisted(() => ({ settings: { takenText: '', aiSkip: 'Марко Тест' }, asked: [] as unknown[], msgs: null as { id: string; author: string; mine: boolean; text: string; from?: string }[] | null }));
vi.mock('../src/base', () => ({ settings: h.settings, state: { aiKept: {} }, log() {} }));
vi.mock('../src/store', () => ({
  history: async (c: unknown, n: number, o: unknown) => { h.asked.push(['history', c, n, o]); return h.msgs && { msgs: h.msgs }; },
  postThread: async (conv: string, mid: string, total: number) => { h.asked.push(['thread', conv, mid, total]); return h.msgs; },
}));
import { firstGiven, given, handed, isHanded, newer, readBy, shownTo, sinceFor } from '../src/later';
import { t } from '../src/i18n';
import { skippedAuthor } from '../src/filters';

const m = (id: number, author: string, text: string, mine = false) => ({ id: String(id), author, mine, text });
beforeEach(() => { h.asked = []; h.msgs = null; });

test('newer: a chat\'s messages after the moment, the user\'s own marked; nothing to look in is null', async () => {
  h.msgs = [m(100, 'Іван', 'старе'), m(205, 'Іван', 'Вже не треба'), m(210, 'Я', 'Ок', true)];
  expect(await newer({ chatId: 'c1' }, 200)).toEqual([{ who: 'Іван', text: 'Вже не треба', at: 205 }, { who: 'Я', text: 'Ок', at: 210, mine: true }]);
  expect(h.asked).toEqual([['history', { id: 'c1' }, 2000, { since: 201 }]]);
  h.msgs = null;
  expect(await newer({ chatId: 'c1' }, 200)).toBeNull();
});

test('newer: a post\'s thread from the local data, never opened (total 0), the post itself left out', async () => {
  h.msgs = [m(150, 'Олена', 'Не друкується акт'), m(160, 'Іван', 'Дивлюсь'), m(220, 'Олена', 'Розібралась')];
  expect(await newer({ chatId: '19:x@thread.tacv2', post: '150' }, 100)).toEqual([{ who: 'Іван', text: 'Дивлюсь', at: 160 }, { who: 'Олена', text: 'Розібралась', at: 220 }]);
  expect(h.asked).toEqual([['thread', '19:x@thread.tacv2', '150', 0]]);
});

// 2026-12-24: «2 нових» on the card, one of them Soroka's own mark
test('newer: Soroka\'s own «Взяв у роботу» is no news; the user\'s other words and a colleague\'s the same are', async () => {
  h.msgs = [m(150, 'Олена', 'Не друкується акт'), m(160, 'Я', t('post.taken'), true), m(170, 'Іван', t('post.taken')), m(180, 'Я', 'Вже дивлюсь', true)];
  expect((await newer({ chatId: '19:x@thread.tacv2', post: '150' }, 100))?.map(x => x.at)).toEqual([170, 180]);
});

// Teams may keep an emoji as a picture, and then the text comes without it
test('newer: the mark in the user\'s own words is no news either, its emoji there or not; nor is Soroka\'s, written before', async () => {
  h.settings.takenText = '🛠️ Беру, до вечора відпишу';
  h.msgs = [m(150, 'Олена', 'Не друкується акт'), m(160, 'Я', '🛠 Беру, до вечора відпишу', true), m(161, 'Я', 'Беру, до вечора відпишу', true), m(162, 'Я', t('post.taken'), true),
    m(170, 'Я', 'Беру іншу', true)];
  expect((await newer({ chatId: '19:x@thread.tacv2', post: '150' }, 100))?.map(x => x.at)).toEqual([170]);
  h.settings.takenText = '👀';
  h.msgs = [m(150, 'Олена', 'Не друкується акт'), m(160, 'Я', '👀', true), m(170, 'Я', '👍', true)];
  expect((await newer({ chatId: '19:x@thread.tacv2', post: '150' }, 100))?.map(x => x.at)).toEqual([170]);
  h.settings.takenText = '';
});

test('newer: the 10 newest at most', async () => {
  h.msgs = Array.from({ length: 14 }, (_, i) => m(301 + i, 'Іван', `#${i}`));
  const got = await newer({ chatId: 'c1' }, 300);
  expect(got?.map(x => x.text)).toEqual(Array.from({ length: 10 }, (_, i) => `#${i + 4}`));
});

test('sinceFor: when the agent got the chat; never given, now', () => {
  vi.useFakeTimers({ now: 1000 });
  given('c1');
  vi.setSystemTime(5000);
  expect([sinceFor('c1'), sinceFor('c2')]).toEqual([1000, 5000]);
  given('c1', 3000); // the agent was told what came up to then
  expect(sinceFor('c1')).toBe(3000);
  vi.useRealTimers();
});

// Told «надішли», an agent's reply is asked about in its own session only where the user handed the chat over
test('isHanded: a chat handed over by the user, for a day; one an agent only read, never', () => {
  vi.useFakeTimers({ now: 1_000_000 });
  given('read');
  handed('c9');
  expect([isHanded('read'), isHanded('c9')]).toEqual([false, true]);
  vi.setSystemTime(1_000_000 + 24 * 3_600_000);
  expect(isHanded('c9')).toBe(false);
  vi.useRealTimers();
});

test('shownTo: the hand-off, or the newest message the card lists', () => {
  expect(shownTo({ since: 100 })).toBe(100);
  expect(shownTo({ since: 100, later: [{ who: 'Іван', text: 'а', at: 150 }, { who: 'Іван', text: 'б', at: 170 }] })).toBe(170);
});

// The scan of the fixes, 2026-12-30: known by the id among the messages, let through by the name after it
test('a listed person under a new name: their message is news with their id, and still holds what the agent sends', async () => {
  expect(skippedAuthor('Марко Тест', '8:marko')).toBe(true); // met under the listed name once
  h.msgs = [{ ...m(220, 'Марік', 'не пишіть туди'), from: '8:marko' }, m(230, 'Олена', 'Дякую')];
  expect(await newer({ chatId: 'c1' }, 200)).toEqual([{ who: 'Марік', text: 'не пишіть туди', at: 220, from: '8:marko' }, { who: 'Олена', text: 'Дякую', at: 230 }]);
  given('k4', 200);
  await readBy('k4', { chatId: 'c1' }, 300);
  expect(sinceFor('k4')).toBe(219);
});
// An agent told «надішли» reads the chat or the thread first (review, 2026-12-25): it gets it without the words of those on «Не в ШІ», and
// their message, newer than the hand-off, was counted as given to it: the reply went past «не пишіть туди»
test('readBy: up to the reading; with a hidden person\'s message since the last one, up to just before it', async () => {
  const chat = { chatId: '19:x@thread.tacv2', post: '150' };
  h.msgs = [m(150, 'Олена', 'Не друкується акт'), m(210, 'Іван', 'Дивлюсь'), m(220, 'Марко Тест', 'не пишіть туди'), m(230, 'Олена', 'Дякую')];
  given('k1', 200);
  await readBy('k1', chat, 300);
  expect(sinceFor('k1')).toBe(219);
  expect((await newer(chat, sinceFor('k1')))?.map(x => x.at)).toEqual([220, 230]);
  await readBy('k1', chat, 400); // read again: still held
  expect(sinceFor('k1')).toBe(219);
  h.msgs = [m(150, 'Олена', 'Не друкується акт'), m(210, 'Марко Тест', 'моє', true)]; // the user's own under a lent name
  given('k2', 200);
  await readBy('k2', chat, 300);
  expect(sinceFor('k2')).toBe(300);
  h.asked = [];
  await readBy('k3', chat, 300); // never given: nothing was handed over, nothing to hold
  expect([sinceFor('k3'), h.asked]).toEqual([300, []]);
  h.msgs = null;
  await readBy('k2', { chatId: 'c1' }, 500);
  expect(sinceFor('k2')).toBe(500);
});
test('firstGiven: a post seen in a search counts from then; one given before keeps its time', () => {
  given('k4', 200);
  firstGiven('k4', 300);
  firstGiven('k5', 300);
  expect([sinceFor('k4'), sinceFor('k5')]).toEqual([200, 300]);
});
