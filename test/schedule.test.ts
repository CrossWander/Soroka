import { expect, test } from 'vitest';
import { inRange, statusWindow, autoStatus, due, holdNudge } from '../src/schedule';

const S = { lunchFrom: '13:00', lunchTo: '14:00', lunchStatus: 'BeRightBack', offWorkFrom: '19:00', offWorkTo: '09:00', offWorkStatus: 'Offline' };
const at = (h: number, m = 0, d = 4) => new Date(2026, 11, d, h, m);

test('inRange: plain, across midnight, off', () => {
  expect(inRange('13:00', '14:00', '13:30')).toBe(true);
  expect(inRange('13:00', '14:00', '14:00')).toBe(false);
  expect(inRange('19:00', '09:00', '23:59')).toBe(true);
  expect(inRange('19:00', '09:00', '08:59')).toBe(true);
  expect(inRange('19:00', '09:00', '12:00')).toBe(false);
  expect(inRange('13:00', '13:00', '13:00')).toBe(false);
  expect(inRange('', '14:00', '13:30')).toBe(false);
});

test('lunch: one piece, ends at its end', () => {
  const p = statusWindow(S, at(13, 20))!;
  expect([p.name, p.status, p.start.getTime(), p.end.getTime()]).toEqual(['lunch', 'BeRightBack', at(13).getTime(), at(14).getTime()]);
});

test('after work before midnight ends at midnight, after midnight at its end, with different keys', () => {
  const eve = statusWindow(S, at(20))!, morn = statusWindow(S, at(1, 0, 5))!;
  expect([eve.start.getTime(), eve.end.getTime()]).toEqual([at(19).getTime(), at(0, 0, 5).getTime()]);
  expect([morn.start.getTime(), morn.end.getTime()]).toEqual([at(0, 0, 5).getTime(), at(9, 0, 5).getTime()]);
  expect(eve.key).not.toBe(morn.key);
  expect(statusWindow(S, at(20, 30))!.key).toBe(eve.key); // the same piece a minute later
});

test('off: status empty, times empty or equal, outside', () => {
  expect(statusWindow({ ...S, lunchStatus: '' }, at(13, 20))).toBeNull();
  expect(statusWindow({ ...S, lunchFrom: '' }, at(13, 20))).toBeNull();
  expect(statusWindow({ ...S, lunchTo: '13:00' }, at(13, 20))).toBeNull();
  expect(statusWindow(S, at(15))).toBeNull();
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
  const lunch = statusWindow(S, at(13, 0))!;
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
  const lunch = statusWindow(S, at(13, 0))!;
  expect(holdNudge(null, [])).toBe(false);
  expect(holdNudge(lunch, [])).toBe(false); // not set yet, or never to be (08:40, a meeting): still available
  expect(holdNudge(lunch, [lunch.key])).toBe(true);
});
