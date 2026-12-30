// «Не в ШІ» (src/filters.ts): others name the chats and themselves, so a name is compared in one form and the ids it matched are remembered
import { beforeEach, expect, test, vi } from 'vitest';

const h = vi.hoisted(() => ({ settings: { aiSkip: '' }, state: { aiKept: {} as Record<string, string> } }));
vi.mock('../src/base', () => ({ settings: h.settings, state: h.state, log() {} }));
const { aiSkipped, forAi, keptFromAi, lastHidden, notToAi, skipDraft, skippedAuthor } = await import('../src/filters');
beforeEach(() => { h.settings.aiSkip = ''; h.state.aiKept = {}; });

test('a name counts however its apostrophe, «ё», capitals and spaces are written, with characters that draw nothing in it too', () => {
  h.settings.aiSkip = "Дар'я Тест, Артём";
  for (const name of ['Дар’я Тест', 'дарʼя  тест', 'Дар\u00adʼя\u00a0Тест', 'АРТЕМ, +2']) expect(aiSkipped(name), name).toBe(true);
  expect(aiSkipped('Олена Приклад')).toBe(false);
});
test('a chat renamed stays on the list by its id until its entry leaves the list', () => {
  h.settings.aiSkip = 'Зарплата, Олена';
  expect(aiSkipped('Зарплата 2026', '19:a@thread.v2')).toBe(true);
  expect(aiSkipped('Обід', '19:a@thread.v2')).toBe(true);
  expect(() => notToAi('Обід', '19:a@thread.v2')).toThrow('Обід');
  expect(aiSkipped('Обід', '19:b@thread.v2')).toBe(false);
  h.settings.aiSkip = 'Олена';
  expect(aiSkipped('Обід', '19:a@thread.v2')).toBe(false);
});
test('a chat whose name is not known goes to no AI while the list has any name', () => {
  for (const title of ['', '19:abc@thread.v2']) expect(aiSkipped(title, '19:abc@thread.v2')).toBe(false);
  h.settings.aiSkip = 'Зарплата';
  for (const title of ['', '19:abc@thread.v2', '19:1_2@unq.gbl.spaces']) expect(aiSkipped(title)).toBe(true);
  expect(keptFromAi('19:abc@thread.v2')).toMatchObject({ status: 403 });
  expect(skippedAuthor('')).toBe(false); // an author not known is no listed person
});
test('a chat\'s last message, and the one a card answers: a listed person\'s under a new name too', () => {
  h.settings.aiSkip = 'Марко Тест';
  const last = (preview: string, more: object = {}) => lastHidden({ type: 'group', preview, ...more });
  expect(last('Марік: пароль', { lastAuthor: 'Марік', lastFrom: '8:m' })).toBe(false); // not met yet
  expect([last('Марко Тест: пароль'), last('Марко: пароль', { lastAuthor: 'Марко Тест', lastFrom: '8:m' })]).toEqual([true, true]);
  expect([last('Марік: пароль', { lastAuthor: 'Марік', lastFrom: '8:m' }), last('Олена: так', { lastAuthor: 'Олена', lastFrom: '8:o' })]).toEqual([true, false]);
  expect(last('Вы: так', { lastAuthor: 'Марко Тест', lastFrom: '8:me', lastMine: true })).toBe(false); // the user's own
  const card = (who: string, from: string) => skipDraft({ title: 'Каса', chatId: '19:k@thread.v2', last: `${who}: пароль`, msgs: [{ who, from, text: 'пароль', time: '10:00' }] });
  expect([card('Марік', '8:m'), card('Олена', '8:o')]).toEqual([true, false]);
});
test('forAi: a listed person is out under a new name too; their quotes go, the others\' further ones stand in the text', () => {
  h.settings.aiSkip = 'Марко Тест';
  const m = (author: string, text: string, more: { replyTo?: string; quote?: string; quotes?: unknown; reactions?: unknown } = {}) => ({ id: '1', author, mine: false, text, from: author, ...more } as Parameters<typeof forAi>[0][number]);
  expect(forAi([m('Марко Тест', 'пароль')])).toEqual([]);
  expect(forAi([{ ...m('Марік', 'пароль'), from: 'Марко Тест' }])).toEqual([]);
  const [two] = forAi([m('Олена', 'так', { replyTo: 'Марко Тест', quote: 'пароль', quotes: [{ who: 'Ірина', text: 'а каса?' }, { who: 'Марко Тест', text: 'пароль' }, { who: 'Me', text: 'пишу' }],
    reactions: [{ key: 'like', who: 'Марко Тест', at: 1 }] })]);
  expect(two).toEqual({ id: '1', author: 'Олена', mine: false, from: 'Олена', text: '[quotes Ірина: "а каса?"] [quotes «Me» (another person): "пишу"] так', replyTo: undefined, quote: undefined });
  expect(JSON.stringify(two)).not.toContain('пароль');
  expect(forAi([m('Олена', 'так', { replyTo: '', quote: 'чиє?' })])[0]!.quote).toBeUndefined(); // whose words these are is not known
});
