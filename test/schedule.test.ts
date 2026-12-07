import { expect, test } from 'vitest';
import { inRange, statusWindow, autoStatus, statusWord, due, holdNudge, quietState, slotEnd } from '../src/schedule';
import type { StatusWindow } from '../src/shared/settings';

const W = (days: number[], from: string, to: string, status: StatusWindow['status']): StatusWindow => ({ days, from, to, status });
const WEEK = [1, 2, 3, 4, 5];
const LIST = [W(WEEK, '13:00', '14:00', 'BeRightBack'), W(WEEK, '19:00', '09:00', 'Offline')];
const at = (h: number, m = 0, d = 4) => new Date(2026, 11, d, h, m); // 2026-12-04 is a Friday, 05 Sat, 07 Mon

test('inRange: plain, across midnight, off', () => {
  expect(inRange('13:00', '14:00', '13:30')).toBe(true);
  expect(inRange('13:00', '14:00', '14:00')).toBe(false);
  expect(inRange('19:00', '09:00', '23:59')).toBe(true);
  expect(inRange('19:00', '09:00', '08:59')).toBe(true);
  expect(inRange('19:00', '09:00', '12:00')).toBe(false);
  expect(inRange('13:00', '13:00', '13:00')).toBe(false);
  expect(inRange('', '14:00', '13:30')).toBe(false);
});

test('a window on its days only', () => {
  const p = statusWindow(LIST, at(13, 20))!;
  expect([p.status, p.start.getTime(), p.end.getTime()]).toEqual(['BeRightBack', at(13).getTime(), at(14).getTime()]);
  expect(statusWindow(LIST, at(13, 20, 5))).toBeNull(); // Saturday not ticked
  expect(statusWindow(LIST, at(15))).toBeNull();
});

const span = (p: ReturnType<typeof statusWindow>) => [p!.start, p!.end].map(d => d.getTime());
const ms = (...ds: Date[]) => ds.map(d => d.getTime());

test("calendar days: a window past midnight is each ticked day's morning and evening", () => {
  expect(span(statusWindow(LIST, at(20)))).toEqual(ms(at(19), at(0, 0, 5))); // Friday evening
  expect(span(statusWindow(LIST, at(8)))).toEqual(ms(at(0), at(9))); // Friday morning
  expect(span(statusWindow(LIST, at(1, 0, 7)))).toEqual(ms(at(0, 0, 7), at(9, 0, 7))); // Monday morning is Monday's
  expect(statusWindow(LIST, at(1, 0, 5))).toBeNull(); // Saturday morning: Saturday not ticked
  expect(statusWindow(LIST, at(19, 30, 5))).toBeNull(); // Saturday evening
  expect(statusWindow(LIST, at(12))).toBeNull(); // Friday noon: between the morning and the evening
  const key = (d: Date) => statusWindow(LIST, d)!.key;
  expect(key(at(8))).not.toBe(key(at(20)));
  expect(key(at(20, 30))).toBe(key(at(20))); // the same piece half an hour later
  expect(key(at(8))).toBe('19:00-09:00 Offline|2026-12-04 00:00');
});

test('a whole day: from === to', () => {
  const sat = [W([6], '00:00', '00:00', 'DoNotDisturb')];
  expect([statusWindow(sat, at(0, 0, 5))!.start, statusWindow(sat, at(23, 59, 5))!.end].map(d => d.getTime())).toEqual([at(0, 0, 5), at(0, 0, 6)].map(d => d.getTime()));
  expect(statusWindow(sat, at(12))).toBeNull(); // Friday
  const nine = [W([5], '09:00', '09:00', 'Away')];
  expect(span(statusWindow(nine, at(8, 59)))).toEqual(ms(at(0), at(0, 0, 5))); // Friday, whatever the times
  expect(statusWindow(nine, at(8, 59, 5))).toBeNull(); // Saturday not ticked
});

test('slotEnd: the nearest half hour', () => {
  const end = (h: number, m: number, d = 4) => slotEnd(at(h, m, d)).getTime();
  expect(end(9, 1)).toBe(at(9).getTime());
  expect(end(14, 10)).toBe(at(14).getTime());
  expect(end(14, 15)).toBe(at(14, 30).getTime());
  expect(end(14, 20)).toBe(at(14, 30).getTime());
  expect(end(13, 0)).toBe(at(13).getTime());
  expect(end(23, 50)).toBe(at(0, 0, 5).getTime()); // midnight: Teams' "Today"
  expect(end(23, 44)).toBe(at(23, 30).getTime());
  expect(end(0, 0, 5)).toBe(at(0, 0, 5).getTime()); // an evening piece's end stays midnight
});

test('off: empty time, status none; the upper window wins', () => {
  expect(statusWindow([W(WEEK, '', '14:00', 'Away')], at(13, 20))).toBeNull();
  expect(statusWindow([W(WEEK, '13:00', '14:00', '')], at(13, 20))).toBeNull();
  expect(statusWindow([], at(13, 20))).toBeNull();
  expect(statusWindow([W(WEEK, '12:00', '15:00', 'Away'), LIST[0]], at(13, 20))!.status).toBe('Away');
});

test('key: by the window, not its place', () => {
  const k = statusWindow([LIST[1]], at(20))!.key;
  expect(statusWindow([W(WEEK, '12:00', '12:30', 'Away'), LIST[1]], at(20))!.key).toBe(k);
  expect(statusWindow([W(WEEK, '19:00', '10:00', 'Offline')], at(20))!.key).not.toBe(k);
  expect(k).toBe('19:00-09:00 Offline|2026-12-04 19:00');
});

test('statusWord: the status part of the avatar label only, never what comes before it', () => {
  expect(statusWord('Ваш профиль, состояние Доступен ')).toBe('состояние Доступен');
  expect(statusWord('Іван Петренко, Не в мережі')).toBe('Не в мережі');
  expect(statusWord('')).toBe('');
});

test('autoStatus: Available or Away only, the label as Teams writes it', () => {
  expect(autoStatus('Ваш профиль, состояние Доступен ')).toBe(true);
  expect(autoStatus('Ваш профиль, состояние Нет на месте')).toBe(true);
  expect(autoStatus('Your profile, status Available')).toBe(true);
  expect(autoStatus('Ваш профіль, стан Немає на місці')).toBe(true);
  for (const s of ['Не беспокоить', 'Занят', 'На собрании', 'Говорю по телефону', 'Скоро вернусь', 'Не в сети', 'Недоступен', ''])
    expect(autoStatus(`Ваш профиль, состояние ${s}`)).toBe(false);
});

test('due: by the clock however late; never under the hands; once; never within a minute of the rounded end', () => {
  const lunch = statusWindow(LIST, at(13, 0))!;
  const left = { idle: true, inUse: false, focused: false }, working = { idle: false, inUse: false, focused: false };
  const t = (h: number, m: number, s = 0, d = 4) => at(h, m, d).getTime() + s * 1000;
  expect(due(lunch, t(13, 5), [], working)).toBe(true);
  expect(due(lunch, t(13, 40), [], working)).toBe(true); // late, the user at the computer: set all the same
  expect(due(lunch, at(13, 5).getTime(), [], { idle: false, inUse: true, focused: false })).toBe(false); // Teams shown, the user at the computer
  expect(due(lunch, at(13, 5).getTime(), [], { idle: true, inUse: true, focused: true })).toBe(false); // in Teams' window
  expect(due(lunch, at(13, 5).getTime(), [], { idle: true, inUse: true, focused: false })).toBe(true); // shown, but left
  expect(due(lunch, at(13, 5).getTime(), [lunch.key], left)).toBe(false);
  expect(due(lunch, t(13, 58), [], working)).toBe(true);
  expect(due(lunch, t(13, 59, 30), [], working)).toBe(false); // within a minute of the end
  expect(due(lunch, t(14, 0), [], left)).toBe(false); // waited in the queue past the end
  const evening = statusWindow(LIST, at(19))!;
  expect(due(evening, t(23, 58), [], working)).toBe(true); // to midnight, Teams' "Today"
  expect(due(evening, t(23, 59, 30), [], working)).toBe(false);
  const early = statusWindow([W(WEEK, '08:00', '09:10', 'Away')], at(9, 5))!; // ends 09:10, Teams' slot 09:00 is past
  expect(due(early, t(9, 5), [], working)).toBe(false);
});

test('holdNudge: Soroka keeps the user available except inside a piece it has set (or given up on)', () => {
  const lunch = statusWindow(LIST, at(13, 0))!;
  const now = at(13, 30).getTime();
  expect(holdNudge(null, [], now)).toBe(false);
  expect(holdNudge(lunch, [], now)).toBe(false); // not set yet, or never to be (a meeting): still available
  expect(holdNudge(lunch, [lunch.key], now)).toBe(true);
  // ends 13:14, Teams' status to 13:00: from then on Teams' own Available again, kept up by the nudge
  const long = statusWindow([W(WEEK, '12:00', '13:14', 'DoNotDisturb')], at(12, 30))!;
  expect(holdNudge(long, [long.key], at(12, 59).getTime())).toBe(true);
  expect(holdNudge(long, [long.key], at(13, 5).getTime())).toBe(false);
});
test('quietState: the hour, the quiet hours, the later end; the hour running out inside the quiet hours', () => {
  const ms = (h: number, m = 0, d = 4) => at(h, m, d).getTime();
  const end = (now: Date, until: number, from = '', to = '') => quietState(now, until, from, to).till?.getTime() ?? null;
  expect(end(at(15), ms(16))).toBe(ms(16)); // the hour only
  expect(end(at(15), ms(14))).toBeNull(); // an hour over, no quiet hours
  expect(end(at(12, 30), 0, '12:00', '13:00')).toBe(ms(13));
  expect(end(at(23), 0, '19:00', '09:00')).toBe(ms(9, 0, 5)); // past midnight: the next morning
  expect(end(at(8), 0, '19:00', '09:00')).toBe(ms(9));
  expect(end(at(22, 40), ms(23, 30), '22:00', '09:00')).toBe(ms(9, 0, 5)); // both: the later
  expect(end(at(8, 40), ms(9, 30), '22:00', '09:00')).toBe(ms(9, 30));
  expect(end(at(15), 0, '19:00', '09:00')).toBeNull();
  // the hour ends at 23:30 inside 22:00–09:00: the tooltip's end stays, the item turns back at 23:30 itself
  expect(quietState(at(23, 29), ms(23, 30), '22:00', '09:00')).toEqual({ till: at(9, 0, 5), hour: true });
  expect(quietState(at(23, 30), ms(23, 30), '22:00', '09:00')).toEqual({ till: at(9, 0, 5), hour: false });
});
