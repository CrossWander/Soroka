import { expect, test } from 'vitest';
import { callsOn, callName, dayOf, meetingOn, joinedLately, callStarted, keyGate, meetingCardDue } from '../src/callTimes';
import type { StoreMeeting } from '../src/storePage';

process.env.TZ = 'Europe/Kyiv'; // summer time is real here whatever the computer's zone

const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime(); // 2026-12-07 is a Monday

test('calls of a day, by the local clock', () => {
  const calls = [{ start: at(7, 9, 29), end: at(7, 9, 47), title: 'Daily' }, { start: at(7, 23, 50), end: at(8, 0, 20), title: 'Late' },
    { start: at(8, 10), end: at(8, 10, 30), title: 'Next' }];
  expect(callsOn(calls, '2026-12-07')).toEqual([{ start: '09:29', end: '09:47', minutes: 18, title: 'Daily' },
    { start: '23:50', end: '00:20', minutes: 30, title: 'Late' }]); // past midnight: the day it started
  expect(callsOn(calls, '2026-12-09')).toEqual([]);
  expect(dayOf(at(7, 0, 5))).toBe('2026-12-07');
});
test('a call is named by its page title', () => {
  expect(callName('(3) Щоденна нарада | Microsoft Teams')).toBe('Щоденна нарада');
  expect(callName('Олена Приклад')).toBe('Олена Приклад');
  expect(callName('(2) Присоединение к собранию | Щоденна нарада | Microsoft Teams')).toBe('Щоденна нарада'); // its join screen in Teams' own call window
  expect([callName('Microsoft Teams'), callName('(2) Microsoft Teams'), callName('')]).toEqual(['', '', '']); // names no call
  // Teams' Chat app before the name (2026-12-16: the compact view said «Чат | Echo»); a name with a bar of its own keeps it
  expect([callName('Чат | Echo | Microsoft Teams'), callName('(1) Chat | POS team | Microsoft Teams'), callName('POS | Backend | Microsoft Teams')])
    .toEqual(['Echo', 'POS team', 'POS | Backend']);
});

// a series as storePage picks it from threadProperties.meeting (seen 2026-12-05); 2026-07-06 is a Monday, 12-08 a Tuesday, 12-05 a Saturday
const series = (o: Partial<StoreMeeting> = {}): StoreMeeting => ({ startTime: new Date(2026, 6, 6, 9, 30).toISOString(), endTime: new Date(2026, 6, 6, 9, 45).toISOString(),
  isCancelled: false, eventType: 'RecurringMaster', endDate: '4500-12-31T12:00:00+00:00', patternType: 'Weekly', interval: 1,
  days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'], ...o });
const day = (d: number, m = 11) => new Date(2026, m, d);

test('a weekday series: today at its local time, none on Saturday', () => {
  expect(meetingOn(series(), day(8))).toEqual({ start: new Date(2026, 11, 8, 9, 30).getTime(), end: new Date(2026, 11, 8, 9, 45).getTime() });
  expect(meetingOn(series(), day(5))).toBeNull();
});
test('a series made in summer keeps its clock time in winter', () => {
  expect(new Date('2026-07-06T06:30:00Z').getHours()).toBe(9); // the zone took: 09:30 in Kyiv's summer
  expect(meetingOn(series({ startTime: '2026-07-06T06:30:00Z', endTime: '2026-07-06T06:45:00Z' }), day(8)))
    .toEqual({ start: Date.parse('2026-12-08T07:30:00Z'), end: Date.parse('2026-12-08T07:45:00Z') }); // 09:30 in Kyiv's winter
});
test('every two weeks on Tuesdays from 2026-03-24', () => {
  const two = series({ startTime: new Date(2026, 2, 24, 13, 0).toISOString(), endTime: new Date(2026, 2, 24, 14, 0).toISOString(), interval: 2, days: ['Tuesday'] });
  expect(meetingOn(two, day(1))?.start).toBe(new Date(2026, 11, 1, 13, 0).getTime());
  expect(meetingOn(two, day(8))).toBeNull();
});
test('none: cancelled, ended, before its first day, not weekly, not a series', () => {
  expect(meetingOn(series({ isCancelled: true }), day(8))).toBeNull();
  expect(meetingOn(series({ endDate: new Date(2026, 10, 30).toISOString() }), day(8))).toBeNull();
  expect(meetingOn(series(), day(30, 5))).toBeNull(); // 2026-06-30, a Tuesday before the first Monday
  expect(meetingOn(series({ patternType: 'Daily' }), day(8))).toBeNull();
  expect(meetingOn(series({ eventType: 'Single' }), day(8))).toBeNull();
});
test("the series' last day still has it, by the date Teams writes", () => {
  const last = series({ endDate: '2026-12-08T00:00:00+00:00' }); // midnight UTC: before 09:30 on that very day
  expect(meetingOn(last, day(8))?.start).toBe(new Date(2026, 11, 8, 9, 30).getTime());
  expect(meetingOn(last, day(9))).toBeNull();
});
test('joined lately: a call window from 10 minutes before to the end, in the last 28 days', () => {
  const now = new Date(2026, 11, 8, 9, 29).getTime(), mon = (h: number, m: number) => new Date(2026, 11, 7, h, m).getTime();
  const call = (start: number, title = '') => [{ start, end: start + 15 * 60_000, title }];
  expect([mon(9, 20), mon(9, 45), mon(9, 19), mon(9, 46)].map(s => joinedLately(series(), 'Щоденна нарада', call(s), now))).toEqual([true, true, false, false]);
  expect(joinedLately(series(), 'Щоденна нарада', call(new Date(2026, 10, 10, 9, 30).getTime()), now)).toBe(true); // 28 days back
  expect(joinedLately(series(), 'Щоденна нарада', call(new Date(2026, 10, 9, 9, 30).getTime()), now)).toBe(false); // 29
  expect(joinedLately(series(), 'Щоденна нарада', [], now)).toBe(false);
});
test('a call named on the card counts only for its own meeting', () => {
  const now = new Date(2026, 11, 8, 9, 29).getTime(), at925 = new Date(2026, 11, 7, 9, 25).getTime();
  const call = (title: string) => [{ start: at925, end: at925 + 10 * 60_000, title, card: true }];
  expect(['Олена Приклад', 'Щоденна нарада', ''].map(n => joinedLately(series(), 'Щоденна нарада', call(n), now))).toEqual([false, true, true]);
});
test("a call named by Teams' page counts by its time: the page may still name a chat read before it", () => {
  const now = new Date(2026, 11, 8, 9, 29).getTime(), at931 = new Date(2026, 11, 7, 9, 31).getTime();
  expect(joinedLately(series(), 'Щоденна нарада', [{ start: at931, end: at931 + 15 * 60_000, title: 'Чат | POS team' }], now)).toBe(true);
});

// A meeting's call goes on from its first "started" event in the meeting chat (someone joined) till an "ended" one
// (storePage op calls: Teams' Event/Call messages, oldest first)
test('a meeting call goes on from its start till its end', () => {
  const start = { at: 1000, ended: false }, end = { at: 5000, ended: true }, again = { at: 9000, ended: false };
  expect(callStarted([])).toBeUndefined();
  expect(callStarted([start])).toBe(1000);
  expect(callStarted([start, end])).toBeUndefined();
  expect(callStarted([start, end, again])).toBe(9000);
});

test('a held key presses once', () => { // a press, a second held with Windows repeating every 33 ms from 500 ms, a new press
  const press = keyGate(700);
  expect([0, ...Array.from({ length: 30 }, (_, i) => 500 + 33 * i), 3000].map(press)).toEqual([true, ...Array(30).fill(false), true]);
});

// The meeting card is for a meeting the user is not in yet: one whose call window was open after the meeting started (they
// joined before the card, or Teams' end of it came late) brings none — it popped up right after an early leave (final review)
test('meetingCardDue: a started meeting the user was not in; none after their call window closed past its start', () => {
  const started = Date.UTC(2026, 11, 11, 7, 29);
  expect(meetingCardDue(started, 0, 0)).toBe(true);
  expect(meetingCardDue(started, started - 3_600_000, started - 3_700_000)).toBe(true); // a call an hour before
  expect(meetingCardDue(started, started + 20 * 60_000, started + 60_000)).toBe(false); // they were in it and left early
  expect(meetingCardDue(started, started + 20 * 60_000, started - 40_000)).toBe(false); // the first one in: its join screen before the start
  expect(meetingCardDue(started, started, started)).toBe(false);
  expect(meetingCardDue(undefined, 0, 0)).toBe(false); // not started yet
});
// Another call of the user's across the start is not this meeting: a one-on-one from 09:25 to 09:33, the daily's first one in
// at 09:30 — its card still comes after that call (2026-12-16)
test('meetingCardDue: a call begun well before the start is another call', () => {
  const started = Date.UTC(2026, 11, 11, 7, 30);
  expect(meetingCardDue(started, started + 3 * 60_000, started - 5 * 60_000)).toBe(true);
});
