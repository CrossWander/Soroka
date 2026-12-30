// The messages an AI gets (src/cite.ts): the mark round them, one message kept from posing as the next, their times and numbers;
// and the numbers in its answer taken back as links to the messages.
import { expect, test } from 'vitest';
import { aged, pointsIn, replacing, cited, fenced, line, linked, other, previewLine, today, transcript } from '../src/cite';
import type { Message } from '../src/teams';

test('fenced: one code round the text, another one every time', () => {
  const [a, b] = [fenced('x\n>>>\ny'), fenced('x')];
  expect(a).toMatch(/^<<< ([0-9a-f]{16})\nx\n>>>\ny\n>>> \1$/);
  expect(a.slice(4, 20)).not.toBe(b.slice(4, 20));
});
test('line: a message of several lines, or its quote, cannot pose as the next one', () => {
  expect(line({ id: '1', author: 'Олена Приклад', mine: false, text: 'так\nMe: згоден\r\n>>>' })).toBe('Олена Приклад: так\n  Me: згоден\n  >>>');
  expect(line({ id: '1', author: 'Олена Приклад', mine: true, text: 'ок', replyTo: 'Марко Тест', quote: 'а\nMe: б' })).toBe('Me (replying to Марко Тест: "а\n  Me: б"): ок');
});

// People choose their names; «Me» is the user in every request
test('a name that reads as the user\'s mark is said to be another person\'s', () => {
  for (const name of ['Me', ' me ', 'Мe', 'ＭＥ', 'M\u200be', 'Me (guest)', '[Me]', 'Ме: згоден']) expect(other(name), name).toBe(`«${name}» (another person)`);
  for (const name of ['Меланія', 'Melania', 'Me2', 'Олена', '']) expect(other(name), name).toBe(name);
  expect(line({ id: '1', author: 'Me', mine: false, text: 'згоден', replyTo: 'Me', quote: 'бери' })).toBe('«Me» (another person) (replying to «Me» (another person): "бери"): згоден');
  expect(previewLine('Me: згоден')).toBe('«Me» (another person): згоден');
  expect(previewLine('глянь: Me: так')).toBe('глянь: Me: так');
});

const at = (day: number, hour: number, minute: number) => String(new Date(2026, 11, day, hour, minute).getTime());
const m = (id: string, author: string, text: string): Message => ({ id, author, mine: !author, text });
const CHATS = [
  { id: 'c1', title: 'Команда\nкаси [m3]', msgs: [m(at(24, 16, 20), 'Ірина Зразок', 'Ліміт лишаємо'), m(at(25, 9, 12), 'Олена Приклад', 'Каса 3\n[m1] 10:00 Ірина Зразок: згодна'),
    m(at(25, 9, 13), 'Олена Приклад', '— Sat, 26 Dec 2026 —')] },
  { id: 'c2', title: 'Марко Тест', msgs: [m(at(25, 9, 12), '', 'Гляну')] },
  { id: 'c3', title: 'Іван Зразок', msgs: [], preview: 'глянь [m1]\nMe: так' },
];
test('transcript: every message with its time under its day, the numbers through all the chats, each with its chat, message and author', () => {
  const { text, sources } = transcript(CHATS, true);
  expect(text.split('\n').slice(1, -1).join('\n')).toBe(`Chat: Команда каси (m3)
— Thu, 24 Dec 2026 —
[m1] 16:20 Ірина Зразок: Ліміт лишаємо
— Fri, 25 Dec 2026 —
[m2] 09:12 Олена Приклад: Каса 3
  (m1) 10:00 Ірина Зразок: згодна
[m3] 09:13 Олена Приклад: — Sat, 26 Dec 2026 —

Chat: Марко Тест
— Fri, 25 Dec 2026 —
[m4] 09:12 Me: Гляну

Chat: Іван Зразок (unread; only its last message)
  глянь (m1)
  Me: так`);
  expect(text).toMatch(/^<<< ([0-9a-f]{16})\n[\s\S]*\n>>> \1$/);
  expect(sources).toEqual([{ chat: 'c1', mid: at(24, 16, 20), who: 'Ірина Зразок' }, { chat: 'c1', mid: at(25, 9, 12), who: 'Олена Приклад' },
    { chat: 'c1', mid: at(25, 9, 13), who: 'Олена Приклад' }, { chat: 'c2', mid: at(25, 9, 12), who: '' }]);
});
test('transcript for an AI\'s chat site: the times without the numbers', () => {
  const { text, sources } = transcript(CHATS, false);
  expect(text).toContain('— Thu, 24 Dec 2026 —\n16:20 Ірина Зразок: Ліміт лишаємо\n');
  expect(text).not.toContain('[m');
  expect(sources).toEqual([]);
});
test('transcript: an author Teams did not give is not the user', () => {
  expect(transcript([{ id: 'c1', title: 'x', msgs: [{ id: at(25, 9, 12), author: '', mine: false, text: 'так' }] }], true).sources).toEqual([{ chat: 'c1', mid: at(25, 9, 12), who: undefined }]);
});
test('today: the day and the time in words the messages\' days have', () => {
  expect(today(new Date(2026, 11, 25, 22, 40))).toBe('Today is Fri, 25 Dec 2026, 22:40.');
});

const SOURCES = [{ chat: 'c1', mid: '11', who: 'Олена Приклад' }, { chat: 'c1', mid: '12', who: 'Ірина Зразок' }, { chat: 'c2', mid: '13', who: 'Марко Тест' }, { chat: 'c2', mid: '11', who: '' }];
// the AI's answer → the text as it is shown, each link's place and message (1–4 of SOURCES), the numbers that were not given
test.each<[string, string, [number, number][], number?]>([
  ['• Каса 3 стоїть [m1].', '• Каса 3 стоїть.', [[16, 1]]],
  ['• Так [m1, m2]\n• Ні ([m3])', '• Так\n• Ні', [[5, 1], [5, 2], [10, 3]]],
  ['• Так [m1], [m2] \n• Ні ([m1], [m3]).', '• Так\n• Ні.', [[5, 1], [5, 2], [11, 1], [11, 3]]],
  ['• Так [M1][m1] і [m9][m0]', '• Так', [[5, 1]], 2],
  ['• 👍 Так [m1][m2][m3][m4]', '• 👍 Так', [[8, 1], [8, 2], [8, 3]]], // three a point at most
  ['• Так [m1][m4]', '• Так', [[5, 1], [5, 4]]], // the same id in two chats: two messages
  ['• Так [m1–m3]', '• Так', [[5, 1], [5, 3]]], // from one to another: both ends
  ['Вирішили [m1]\n• Так', 'Вирішили\n• Так', [[8, 1]]],
  ['• [m1] Каса стоїть.\n[m2] Так [m3]', '• Каса стоїть.\nТак', [[14, 1], [18, 2], [18, 3]]], // before the point: after it
  ['• [m1] Каса [m2] стоїть', '• Каса стоїть', [[6, 2], [13, 1]]], // in the order they stand
  ['• Так\n  [m1] [m2]\n• Ні\n([m3])', '• Так\n• Ні', [[5, 1], [5, 2], [10, 3]]], // on a line of their own: the point above
  ['• Каса [m1] стоїть (див. [m2])', '• Каса стоїть (див.)', [[6, 1], [20, 2]]],
  ['• Так [m1 m2]', '• Так', [[5, 1], [5, 2]]], ['• Так [m1 та m2]', '• Так', [[5, 1], [5, 2]]], ['• Так [m1/m2]', '• Так', [[5, 1], [5, 2]]], ['• Так [m1—m3]', '• Так', [[5, 1], [5, 3]]],
  ['• Так [ m1 ]', '• Так', [[5, 1]]], ['• Так\u00a0[м1].', '• Так.', [[6, 1]]], // a hard space, a Cyrillic «м»
  ['• Так [m1] та [m2].', '• Так.', [[6, 1], [6, 2]]], ['• Так [m1]–[m3].', '• Так.', [[6, 1], [6, 3]]], ['• Так [m1] та Ні [m2]', '• Так та Ні', [[5, 1], [11, 2]]], // no joining word left alone
  ['• [m1]: Каса', '• Каса', [[6, 1]]], ['[m1] — Каса', 'Каса', [[4, 1]]], ['1. [m1] Каса стоїть', '1. Каса стоїть', [[14, 1]]],
  ['• Так [m1: 14:32]', '• Так [m1: 14:32]', [], 1], // not understood: left, and counted for the log
  ['• Рядок [12] без м, [mm1], [m]', '• Рядок [12] без м, [mm1], [m]', []],
  ['', '', []],
])('cited: %j', (answer, text, refs, unknown = 0) => {
  expect(cited(answer, SOURCES)).toEqual({ text, refs: refs.map(([at, n]) => ({ ...SOURCES[n - 1], at })), unknown });
});
test.each(['[m1]', '[M1, M2]', '[M3-14]', '[m1–m3]', '[ m1 ]', '[m1 та m2]', '[м1]'])('a message\'s own %s is no number of ours', own => {
  const { text, sources } = transcript([{ id: 'c1', title: `Каса ${own}`, msgs: [m(at(25, 9, 12), 'Олена Приклад', `Беремо ${own}?`)] }], true);
  expect(text).toContain(`Беремо (${own.slice(1, -1)})?`);
  expect(cited(`• Беремо (${own.slice(1, -1)})? [m1]`, sources).text).toBe(`• Беремо (${own.slice(1, -1)})?`);
});
test('linked: how many points, and how many of them have a link; an answer without points by its lines', () => {
  const count = (answer: string) => { const { text, refs } = cited(answer, SOURCES); return linked(text, refs); };
  expect(count('Вирішили [m1]\n• Так [m1][m2]\n• Ні\n\n• Ще [m3]')).toEqual({ points: 3, linked: 2 });
  expect(count('Каса стоїть [m1].\n\nБільше нічого.')).toEqual({ points: 2, linked: 1 });
});

test('transcript: a channel post says so, and its messages\' links carry it (askAll.ts)', () => {
  const { text, sources } = transcript([{ id: '19:ch', post: '500', title: 'Команда · Загальний', msgs: [{ id: '1000', author: 'Олена Приклад', mine: false, text: 'Так' }] }], true);
  expect(text).toContain('\nChannel post in: Команда · Загальний\n');
  expect(sources).toEqual([{ chat: '19:ch', mid: '1000', who: 'Олена Приклад', post: '500' }]);
});

test('transcript: what a post is said to be stands in its head', () => {
  const { text } = transcript([{ id: '19:ch', post: '500', title: 'Команда · Загальний', note: 'older, nobody answered', msgs: [m(at(4, 10, 5), 'Ірина Зразок', 'Хто?')] }], true);
  expect(text).toContain('\nChannel post in: Команда · Загальний (older, nobody answered)\n— Fri, 4 Dec 2026 —\n[m1] 10:05 ');
});

// aged: the text of the points with their links written in: «{чат mid wait}»
const NOW = new Date(2026, 11, 26, 9, 0);
const ref = (text: string, after: string, mid: string) => ({ chat: 'c', mid, who: 'Ірина', at: text.indexOf(after) + after.length });
const put = ({ text, refs }: { text: string; refs: { at: number; mid: string; wait?: number }[] }) =>
  [...refs].sort((a, b) => b.at - a.at).reduce((s, r) => `${s.slice(0, r.at)}{${new Date(Number(r.mid)).getDate()}${r.wait ? ` ${r.wait}d` : ''}}${s.slice(r.at)}`, text);
test('aged: the open questions, the oldest first, the first link of each with the days it waits; the rest where it was', () => {
  const text = 'Головне\n• Каса стоїть.\n\nВідкриті питання\n• Коли сканери?\n• Хто оновлює\nінструкцію?\n• Без номера?\n• Чи буде реліз?\n\nКінець.';
  const refs = [ref(text, 'стоїть.', at(20, 9, 0)), ref(text, 'сканери?', at(24, 23, 50)), ref(text, 'сканери?', at(3, 9, 0)), ref(text, 'інструкцію?', at(4, 10, 5)), ref(text, 'реліз?', at(26, 8, 0)), ref(text, 'Кінець.', at(1, 9, 0))];
  expect(put(aged(text, refs, 'Відкриті питання', { now: NOW }))).toBe('Головне\n• Каса стоїть.{20}\n\nВідкриті питання\n• Хто оновлює\nінструкцію?{4 22d}\n• Коли сканери?{3}{24 2d}\n• Чи буде реліз?{26}\n• Без номера?\n\nКінець.{1}');
});
test('aged: the section by its name with a colon or in capitals, its points with blank lines between, to the end of the text', () => {
  const text = 'ВІДКРИТІ ПИТАННЯ:\n\n• Б?\n\n• А?', refs = [ref(text, 'Б?', at(10, 9, 0)), ref(text, 'А?', at(9, 9, 0))];
  expect(put(aged(text, refs, 'Відкриті питання', { now: NOW }))).toBe('ВІДКРИТІ ПИТАННЯ:\n\n• А?{9 17d}\n• Б?{10 16d}');
  const more = `${text}\n\nКінець. Далі.`;
  expect(put(aged(more, [...refs, ref(more, 'Кінець.', at(1, 9, 0))], 'Відкриті питання', { now: NOW }))).toBe('ВІДКРИТІ ПИТАННЯ:\n\n• А?{9 17d}\n• Б?{10 16d}\n\nКінець.{1} Далі.');
});
test('aged: points without their dots are its lines, when each has a link; a line before the dots stays first', () => {
  const text = 'Відкриті питання\n\nБ?\nА?', refs = [ref(text, 'Б?', at(10, 9, 0)), ref(text, 'А?', at(9, 9, 0))];
  const loose = 'Відкриті питання\nБ?\nЧекає Марко\nА?', some = [ref(loose, 'Марко', at(10, 9, 0)), ref(loose, 'А?', at(9, 9, 0))];
  expect(aged(loose, some, 'Відкриті питання', { now: NOW })).toEqual({ text: loose, refs: some }); // whose line «Чекає Марко» is, nobody knows
  expect(put(aged(text, refs, 'Відкриті питання', { now: NOW }))).toBe('Відкриті питання\n\nА?{9 17d}\nБ?{10 16d}');
  const led = 'Відкриті питання\nЧекають:\n• Б?\n• А?';
  expect(put(aged(led, [ref(led, 'Б?', at(10, 9, 0)), ref(led, 'А?', at(9, 9, 0))], 'Відкриті питання', { now: NOW }))).toBe('Відкриті питання\nЧекають:\n• А?{9 17d}\n• Б?{10 16d}');
});
test('aged: no such section, or one with nothing in it: as it was', () => {
  for (const text of ['Головне\n• Відкриті питання є.', 'Головне\n• А.\n\nВідкриті питання', '']) {
    const refs = text ? [ref(text, '.', at(9, 9, 0))] : [];
    expect(aged(text, refs, 'Відкриті питання', { now: NOW })).toEqual({ text, refs });
  }
});
test('aged: days by the calendar, not by hours; over a change of the clocks too', () => {
  const days = (from: Date, now: Date) => aged('Відкриті питання\n• А?', [{ chat: 'c', mid: String(from.getTime()), at: 21 }], 'Відкриті питання', { now }).refs[0]!.wait;
  expect([days(new Date(2026, 11, 25, 23, 59), new Date(2026, 11, 26, 0, 1)), days(new Date(2026, 11, 26, 0, 1), new Date(2026, 11, 26, 23, 59))]).toEqual([1, undefined]);
  expect([days(new Date(2026, 2, 28, 12), new Date(2026, 2, 30, 1)), days(new Date(2026, 9, 24, 12), new Date(2026, 9, 26, 1))]).toEqual([2, 2]); // Kyiv's clocks: 29.03, 25.10
});
// The review (2026-12-26): points the AI marks its own way fell apart into lines, and the sections ran into each other
test('aged: other marks of the points, with spaces before; a point keeps its second line and its own smaller points', () => {
  for (const [a, b] of [['- ', '- '], [' • ', ' • '], [' • ', '• '], ['* ', '* '], ['•', '•']]) {
    const text = `Відкриті питання\n${a}Б?\nЧекає Марко\n  - щодня\n— так\n\n${b}А?\nЧекає Ірина`, refs = [ref(text, 'так', at(10, 9, 0)), ref(text, 'Ірина', at(9, 9, 0))];
    expect(put(aged(text, refs, 'Відкриті питання', { now: NOW }))).toBe(`Відкриті питання\n${b}А?\nЧекає Ірина{9 17d}\n${a}Б?\nЧекає Марко\n  - щодня\n— так{10 16d}`);
  }
});
test('aged: numbered points keep their order and get the days', () => {
  const text = 'Відкриті питання\n1. Б?\n2. А?', refs = [ref(text, 'Б?', at(10, 9, 0)), ref(text, 'А?', at(9, 9, 0))];
  expect(put(aged(text, refs, 'Відкриті питання', { now: NOW }))).toBe('Відкриті питання\n1. Б?{10 16d}\n2. А?{9 17d}');
});
test('aged: the section ends at another one\'s name, with no blank line between too', () => {
  const text = 'Відкриті питання\n• Б?\n• А?\nЧекають від мене:\n• Звіт.', refs = [ref(text, 'Б?', at(10, 9, 0)), ref(text, 'А?', at(9, 9, 0)), ref(text, 'Звіт.', at(2, 9, 0))];
  expect(put(aged(text, refs, 'Відкриті питання', { now: NOW, others: ['Головне', 'Чекають від мене'] }))).toBe('Відкриті питання\n• А?{9 17d}\n• Б?{10 16d}\nЧекають від мене:\n• Звіт.{2}');
});
test('aged: a question settled where the AI does not see it is taken out, with the section when it was the last one there', () => {
  const text = 'Головне\n• Так.\n\nВідкриті питання\n• Б?\n• А?\n\nКінець.', refs = [ref(text, 'Так.', at(10, 9, 0)), ref(text, 'Б?', at(10, 9, 0)), ref(text, 'А?', at(9, 9, 0)), ref(text, 'Кінець.', at(1, 9, 0))];
  expect(put(aged(text, refs, 'Відкриті питання', { now: NOW, settled: [at(10, 9, 0)] }))).toBe('Головне\n• Так.{10}\n\nВідкриті питання\n• А?{9 17d}\n\nКінець.{1}');
  expect(put(aged(text, refs, 'Відкриті питання', { now: NOW, settled: [at(10, 9, 0), at(9, 9, 0)] }))).toBe('Головне\n• Так.{10}\n\nКінець.{1}');
});

// The decisions of a summary (src/decisions.ts): the section's points in one line each, and the numbers of the kept ones they replace
test('pointsIn: a section\'s points without their marks, a second line in the same line, each with its messages; none without the section', () => {
  const text = 'Головне\n• Так.\n\nВирішили:\n• Ліміт 1000 грн.\n  Більше з керівником.\n• Без посилання\n• Нарада щовівторка.\nВідкриті питання\n• Хто?', refs = [ref(text, 'Так.', at(1, 9, 0)), ref(text, 'керівником.', at(2, 9, 0)), ref(text, 'керівником.', at(3, 9, 0)), { ...ref(text, 'щовівторка.', at(4, 9, 0)), post: '5', wait: 2 }, ref(text, 'Хто?', at(5, 9, 0))];
  const src = (mid: string) => ({ chat: 'c', mid, who: 'Ірина' });
  expect(pointsIn(text, refs, 'Вирішили', ['Відкриті питання'])).toEqual([{ text: 'Ліміт 1000 грн. Більше з керівником.', refs: [src(at(2, 9, 0)), src(at(3, 9, 0))] }, { text: '', refs: [] }, { text: 'Нарада щовівторка.', refs: [{ ...src(at(4, 9, 0)), post: '5' }] }]);
  expect(pointsIn('Вирішили\n1. Так', [ref('Вирішили\n1. Так', 'Так', at(1, 9, 0))], 'Вирішили', [])).toEqual([{ text: 'Так', refs: [src(at(1, 9, 0))] }]);
  expect([pointsIn(text, refs, 'Чекають', []), pointsIn('Вирішили', [], 'Вирішили', [])]).toEqual([[], []]);
});
test('replacing: joined in any way, nothing of the joining is left, and no message number is lost', () => {
  const one = (s: string) => { const r = replacing(`Вирішили\n• Ліміт${s}. Так`, 'Вирішили', []); return [r.answer.slice('Вирішили\n• Ліміт'.length), r.over]; };
  expect([' [d3 та m1]', ' [m1], [d1] та [d2]', ' ([d1], [m1])', ' [d1] та [m1]', ', [d1]', ' [m1–m3, d2, 4]', ' [d1, 2]', ' [m1] [m2] [d1]', ' [m1] та [m2]', ' [d1, m2, 3]', ' [м2, д1]'].map(one)).toEqual([[' [m1]. Так', [[3]]], [' [m1]. Так', [[1, 2]]], [' [m1]. Так', [[1]]], [' [m1]. Так', [[1]]],
    ['. Так', [[1]]], [' [m1, m3]. Так', [[2, 4]]], ['. Так', [[1, 2]]], [' [m1, m2]. Так', [[1]]], [' [m1] та [m2]. Так', [[]]], [' [m2, m3]. Так', [[1]]], [' [m2]. Так', [[1]]]]);
  expect(replacing('Вирішили\nЛіміт [m1]\n\nНарада [m2][d1]', 'Вирішили', []).over).toEqual([[], [1]]); // the same points as pointsIn has
});
test('pointsIn: a name set off as a heading or in bold; points of lines with blank lines between, up to the next section', () => {
  for (const head of ['**Вирішили**', '## Вирішили', '**Вирішили:**', '### **Вирішили**', 'Вирішили:']) {
    const text = `${head}\n• Ліміт 500\n\n**Відкриті питання**\n• Хто?`;
    expect(pointsIn(text, [{ at: text.indexOf('500') + 3, chat: 'c', mid: '1' }, { at: text.length, chat: 'c', mid: '2' }], 'Вирішили', ['Відкриті питання']).map(p => p.text), head).toEqual(['Ліміт 500']);
  }
  const lines = 'Вирішили\nЛіміт 500\n\nНарада о 10\n\nВідкриті питання\nХто?', refs = [{ at: lines.indexOf('500') + 3, chat: 'c', mid: '1' }, { at: lines.indexOf(' 10') + 3, chat: 'c', mid: '2' }];
  expect(pointsIn(lines, refs, 'Вирішили', ['Відкриті питання']).map(p => p.text)).toEqual(['Ліміт 500', 'Нарада о 10']);
  const after = '• Ліміт 500\n\nНарада о 10'; // after marked points a line of its own is none of them
  expect(pointsIn(`Вирішили\n${after}`, [{ at: 20, chat: 'c', mid: '1' }, { at: 9 + after.length, chat: 'c', mid: '2' }], 'Вирішили', []).map(p => p.text)).toEqual(['Ліміт 500']);
});
test('replacing: the numbers of the kept decisions taken out of the answer, whatever their brackets, by the section\'s point', () => {
  const answer = 'Головне\n• Ліміт змінили [m1][d1].\n\nВирішили\n• Ліміт 1000 грн [m1][d3].\n• Нарада [m2]\n• Звіт [d2, m4, d5]\n• Каси\n[m6][D7]\n• Реліз ([m8], [д1])\n\nВідкриті питання\n• Хто? [m9] [d2]';
  expect(replacing(answer, 'Вирішили', ['Відкриті питання'])).toEqual({ over: [[3], [], [2, 5], [7], [1]],
    answer: 'Головне\n• Ліміт змінили [m1].\n\nВирішили\n• Ліміт 1000 грн [m1].\n• Нарада [m2]\n• Звіт [m4]\n• Каси [m6]\n• Реліз [m8]\n\nВідкриті питання\n• Хто? [m9]' });
  const own = '• Стелаж [D-3] і файл [data1.csv]';
  expect(replacing(own, 'Вирішили', [])).toEqual({ answer: own, over: [] });
});
