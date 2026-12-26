// The links of a summary's points on its page (web/summary/cited.ts): where they stand in the text, what they say.
import { expect, test } from 'vitest';
import { label, pieces, shortName, tip } from '../web/summary/cited';

test.each([['Олена Приклад', 'Олена'], ['Приклад Олена Іванівна', 'Олена'], ['Олена Іванівна Приклад', 'Олена'], ['Попович Іван Петрович', 'Іван'],
  ['Зразок Марко Петрович (Каса)', 'Марко'], ['Приклад Лев Ілліч', 'Лев'], ['Попович Іван', 'Попович'], ['Support Bot', 'Support'], ['Зразок, Олена', 'Олена'], ['Зразок, Олена Іванівна', 'Олена'], ['Олена Приклад, PhD', 'Олена'], ['Ірина', 'Ірина'], [' ', ' '],
  ['Найдовшеім’ядоперевірки Приклад', 'Найдовшеім’яд…']])('shortName: %s → %s', (who, name) => expect(shortName(who)).toBe(name));

const NOW = new Date(2026, 11, 25, 22, 40), mid = (day: number, hour: number, minute: number) => String(new Date(2026, 11, day, hour, minute).getTime());
const ref = (at: number, who?: string, m = mid(25, 14, 32)) => ({ at, chat: 'c1', mid: m, ...(who === undefined ? {} : { who }) });
test('label: who and when; another day with its date; the user as «я»; an arrow alone where the line names the author', () => {
  expect(label(ref(0, 'Приклад Олена Іванівна'), 'я', 'uk-UA', NOW)).toBe('↗ Олена, 14:32');
  expect(label(ref(0, 'Олена Приклад', mid(24, 16, 20)), 'я', 'uk-UA', NOW)).toBe('↗ Олена, 24.12 16:20');
  expect(label(ref(0, ''), 'я', 'uk-UA', NOW)).toBe('↗ я, 14:32');
  expect(label(ref(0), 'я', 'uk-UA', NOW)).toBe('↗');
});
test('label, tip: more than half a year ago, with the year', () => {
  const old = String(new Date(2026, 0, 24, 16, 20).getTime());
  expect(label(ref(0, 'Олена Приклад', old), 'я', 'uk-UA', NOW)).toBe('↗ Олена, 24.01.26 16:20');
  expect(tip(ref(0, 'Олена Приклад', old), 'я', 'uk-UA', NOW).when).toBe('24.01.26, 16:20');
});
test('tip: the whole name, the day and the time', () => {
  expect(tip(ref(0, 'Приклад Олена Іванівна'), 'я', 'uk-UA', NOW)).toEqual({ who: 'Приклад Олена Іванівна', when: '25.12, 14:32' });
  expect(tip(ref(0, ''), 'я', 'uk-UA').who).toBe('я');
});
test('pieces: the text cut where the links stand, in order', () => {
  const [a, b, c] = [ref(8, 'А'), ref(8, 'Б'), ref(13, 'В')];
  expect(pieces('• 👍 Так\n• Ні', [a, b, c])).toEqual(['• 👍 Так', a, b, '\n• Ні', c]);
  expect(pieces('Так')).toEqual(['Так']); // a summary kept by 0.37.0 has none
  expect(pieces('')).toEqual([]);
  expect(pieces('Так', [ref(99, 'А')])).toEqual(['Так', ref(99, 'А')]);
});
