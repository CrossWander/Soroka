import { expect, test } from 'vitest';
import { inRange, statusWindow, autoStatus, statusWord, due, holdNudge, quietState } from '../src/schedule';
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

test('days: a window belongs to the day it starts', () => {
  const fri = statusWindow(LIST, at(20)), sat = statusWindow(LIST, at(1, 0, 5));
  expect([fri!.start, fri!.end].map(d => d.getTime())).toEqual([at(19), at(0, 0, 5)].map(d => d.getTime()));
  expect([sat!.start, sat!.end].map(d => d.getTime())).toEqual([at(0, 0, 5), at(9, 0, 5)].map(d => d.getTime()));
  expect(fri!.key).not.toBe(sat!.key);
  expect(statusWindow(LIST, at(20, 30))!.key).toBe(fri!.key); // the same piece a minute later
  expect(statusWindow(LIST, at(19, 30, 5))).toBeNull(); // Saturday evening: no window of its own
  expect(statusWindow(LIST, at(1, 0, 7))).toBeNull(); // Monday 01:00: Sunday's evening, not ticked
});

test('a whole day: from === to', () => {
  const sat = [W([6], '00:00', '00:00', 'DoNotDisturb')];
  expect([statusWindow(sat, at(0, 0, 5))!.start, statusWindow(sat, at(23, 59, 5))!.end].map(d => d.getTime())).toEqual([at(0, 0, 5), at(0, 0, 6)].map(d => d.getTime()));
  expect(statusWindow(sat, at(12))).toBeNull(); // Friday
  const nine = [W([5], '09:00', '09:00', 'Away')];
  expect(statusWindow(nine, at(8, 59))).toBeNull(); // Friday before 09:00: Thursday's day, not ticked
  expect(statusWindow(nine, at(9))!.end.getTime()).toBe(at(0, 0, 5).getTime()); // Friday's piece to midnight
  expect(statusWindow(nine, at(8, 59, 5))!.end.getTime()).toBe(at(9, 0, 5).getTime()); // and on Saturday to 09:00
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

test('due: at the start; late only once the computer is left; never under the hands; once; never after the end', () => {
  const lunch = statusWindow(LIST, at(13, 0))!;
  const left = { idle: true, inUse: false, focused: false }, working = { idle: false, inUse: false, focused: false };
  expect(due(lunch, at(13, 5).getTime(), [], working)).toBe(true);
  expect(due(lunch, at(13, 40).getTime(), [], working)).toBe(false);
  expect(due(lunch, at(13, 40).getTime(), [], left)).toBe(true);
  expect(due(lunch, at(13, 5).getTime(), [], { idle: false, inUse: true, focused: false })).toBe(false); // Teams shown, the user at the computer
  expect(due(lunch, at(13, 5).getTime(), [], { idle: true, inUse: true, focused: true })).toBe(false); // in Teams' window
  expect(due(lunch, at(13, 5).getTime(), [], { idle: true, inUse: true, focused: false })).toBe(true); // shown, but left
  expect(due(lunch, at(13, 5).getTime(), [lunch.key], left)).toBe(false);
  expect(due(lunch, at(14, 0).getTime(), [], left)).toBe(false); // waited in the queue past the end
});

test('holdNudge: Soroka keeps the user available except inside a piece it has set (or given up on)', () => {
  const lunch = statusWindow(LIST, at(13, 0))!;
  expect(holdNudge(null, [])).toBe(false);
  expect(holdNudge(lunch, [])).toBe(false); // not set yet, or never to be (08:40, a meeting): still available
  expect(holdNudge(lunch, [lunch.key])).toBe(true);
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
