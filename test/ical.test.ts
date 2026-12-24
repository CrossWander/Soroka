// The meetings of an iCal file (src/ical.ts): repeating, moved, cancelled and declined ones, their join links, and a file with one
// broken meeting in it. Made-up files; how one is fetched: test/icalLink.test.ts.
process.env.TZ = 'Europe/Kyiv'; // before any Date: a meeting with no zone is on the computer's own clock
import { expect, test } from 'vitest';
import { meetingsIn, type Job } from '../src/ical';

const ZONE = ['BEGIN:VTIMEZONE', 'TZID:Europe/Kyiv', 'BEGIN:DAYLIGHT', 'TZOFFSETFROM:+0200', 'TZOFFSETTO:+0300', 'DTSTART:19700329T030000', 'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU', 'END:DAYLIGHT',
  'BEGIN:STANDARD', 'TZOFFSETFROM:+0300', 'TZOFFSETTO:+0200', 'DTSTART:19701025T040000', 'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU', 'END:STANDARD', 'END:VTIMEZONE'];
const TOKYO = ['BEGIN:VTIMEZONE', 'TZID:Asia/Tokyo', 'BEGIN:STANDARD', 'TZOFFSETFROM:+0900', 'TZOFFSETTO:+0900', 'DTSTART:19700101T000000', 'END:STANDARD', 'END:VTIMEZONE'];
const file = (...events: string[][]) => ['BEGIN:VCALENDAR', 'VERSION:2.0', ...ZONE, ...TOKYO, ...events.flatMap(e => ['BEGIN:VEVENT', ...e, 'END:VEVENT']), 'END:VCALENDAR', ''].join('\r\n');
const day = (month: number, d: number, h = 0, m = 0) => new Date(2026, month - 1, d, h, m).getTime();
const DECEMBER = { from: day(11, 30), to: day(13, 4) };
const read = (events: string[][], o: Partial<Job> = {}) => meetingsIn({ text: file(...events), user: 'olena@example.test', gmail: false, of: 7, ...DECEMBER, ...o });
const when = (events: string[][], o?: Partial<Job>) => read(events, o).meetings.map(m => `${new Date(m.start).toISOString().slice(5, 16)} ${(m.end - m.start) / 60_000}`).sort();
const kyiv = (name: string, at: string) => `${name};TZID=Europe/Kyiv:${at}`;
const DAILY = ['UID:r', 'SUMMARY:Щоденна', kyiv('DTSTART', '20261221T100000'), kyiv('DTEND', '20261221T103000'), 'RRULE:FREQ=DAILY;COUNT=5'];

test('a single meeting: in UTC, in a zone, by its length, with no zone; one that touches the days asked for alone', () => {
  expect(when([['UID:a', 'DTSTART:20261224T080000Z', 'DTEND:20261224T083000Z']])).toEqual(['12-24T08:00 30']);
  expect(when([['UID:a', kyiv('DTSTART', '20261224T100000'), 'DURATION:PT45M']])).toEqual(['12-24T08:00 45']);
  expect(when([['UID:a', 'DTSTART;TZID=Asia/Tokyo:20261224T100000', 'DTEND;TZID=Asia/Tokyo:20261224T110000']])).toEqual(['12-24T01:00 60']);
  expect(when([['UID:a', 'DTSTART:20261224T100000', 'DTEND:20261224T103000']])).toEqual(['12-24T08:00 30']);
  expect(when([['UID:a', 'DTSTART;TZID=Nowhere/Named:20261224T100000', 'DTEND;TZID=Nowhere/Named:20261224T103000']])).toEqual(['12-24T08:00 30']); // not described in the file
  const one = [['UID:a', kyiv('DTSTART', '20261224T230000'), kyiv('DTEND', '20261225T010000')]];
  expect([[24, 25], [25, 26], [23, 24], [26, 27]].map(([f, t]) => when(one, { from: day(12, f!), to: day(12, t!) }).length)).toEqual([1, 1, 0, 0]);
  expect(when([['UID:a', 'DTSTART:20261224T080000Z']])).toEqual(['12-24T08:00 0']); // a mark in the calendar
  const midnight = [['UID:a', kyiv('DTSTART', '20261224T000000')]]; // of the day it begins, not of the one before
  expect([when(midnight, { from: day(12, 24), to: day(12, 25) }).length, when(midnight, { from: day(12, 23), to: day(12, 24) }).length]).toEqual([1, 0]);
});

test('all day: from the computer\'s midnight to midnight; several days; the day of one with no end', () => {
  const all = read([['UID:a', 'DTSTART;VALUE=DATE:20261224', 'DTEND;VALUE=DATE:20261227'], ['UID:b', 'DTSTART;VALUE=DATE:20261224']]).meetings;
  expect(all.map(m => [m.allDay, m.start, m.end])).toEqual([[true, day(12, 24), day(12, 27)], [true, day(12, 24), day(12, 25)]]);
  expect(read([DAILY]).meetings[0]!.allDay).toBe(false);
});

test('a repeating one: each of its times, over the change of the clock too; only the days asked for of a long one', () => {
  expect(when([DAILY])).toEqual(['12-21T08:00 30', '12-22T08:00 30', '12-23T08:00 30', '12-24T08:00 30', '12-25T08:00 30']);
  const autumn = { from: day(10, 1), to: day(11, 1) };
  expect(when([['UID:r', kyiv('DTSTART', '20261023T100000'), kyiv('DTEND', '20261023T103000'), 'RRULE:FREQ=DAILY;COUNT=4']], autumn)).toEqual(['10-23T07:00 30', '10-24T07:00 30', '10-25T08:00 30', '10-26T08:00 30']);
  const long = [['UID:r', kyiv('DTSTART', '20170102T100000'), kyiv('DTEND', '20170102T103000'), 'RRULE:FREQ=WEEKLY;BYDAY=MO,TH']];
  expect(when(long, { from: day(12, 21), to: day(12, 28) })).toEqual(['12-21T08:00 30', '12-24T08:00 30']);
  const night = [['UID:r', kyiv('DTSTART', '20261201T220000'), kyiv('DTEND', '20261202T060000'), 'RRULE:FREQ=DAILY']];
  expect(when(night, { from: day(12, 24), to: day(12, 25) })).toEqual(['12-23T20:00 480', '12-24T20:00 480']);
  const week = [['UID:r', 'DTSTART;VALUE=DATE:20261201', 'DTEND;VALUE=DATE:20261211', 'RRULE:FREQ=MONTHLY']]; // ten days long
  expect(read(week, { from: day(12, 9), to: day(12, 10) }).meetings.map(m => m.start)).toEqual([day(12, 1)]);
  expect(when([['UID:r', kyiv('DTSTART', '20261221T100000'), kyiv('DTEND', '20261221T103000'), 'RDATE;TZID=Europe/Kyiv:20261229T120000']])).toEqual(['12-21T08:00 30', '12-29T10:00 30']);
});

test('one of its times out; one moved, near and to another week; each once', () => {
  expect(when([[...DAILY, 'EXDATE;TZID=Europe/Kyiv:20261222T100000', 'EXDATE:20261223T080000Z']])).toEqual(['12-21T08:00 30', '12-24T08:00 30', '12-25T08:00 30']);
  const moved = (id: string, start: string, end: string) => ['UID:r', 'SUMMARY:Перенесена', id, kyiv('DTSTART', start), kyiv('DTEND', end)];
  expect(when([DAILY, moved(kyiv('RECURRENCE-ID', '20261223T100000'), '20261223T150000', '20261223T160000')])).toEqual(
    ['12-21T08:00 30', '12-22T08:00 30', '12-23T13:00 60', '12-24T08:00 30', '12-25T08:00 30']);
  const far = [DAILY, moved('RECURRENCE-ID:20261223T080000Z', '20261230T150000', '20261230T160000')]; // its time told in UTC
  expect(when(far)).toEqual(['12-21T08:00 30', '12-22T08:00 30', '12-24T08:00 30', '12-25T08:00 30', '12-30T13:00 60']);
  expect(when(far, { from: day(12, 28), to: day(13, 4) })).toEqual(['12-30T13:00 60']);
  expect(when(far, { from: day(12, 23), to: day(12, 24) })).toEqual([]);
  expect(when(far.slice(1))).toEqual(['12-30T13:00 60']); // the user is invited to that one alone
  const onwards = [DAILY, moved('RECURRENCE-ID;RANGE=THISANDFUTURE;TZID=Europe/Kyiv:20261223T100000', '20261223T150000', '20261223T160000')];
  expect(when(onwards)).toEqual(['12-21T08:00 30', '12-22T08:00 30', '12-23T13:00 60', '12-24T13:00 60', '12-25T13:00 60']);
  expect(read(onwards).meetings.map(m => m.subject).sort()).toEqual(['Перенесена', 'Перенесена', 'Перенесена', 'Щоденна', 'Щоденна']);
});

test('the ids: another for each time and each mailbox, the same at the next read, also of one moved', () => {
  const ids = (events: string[][], o?: Partial<Job>) => read(events, o).meetings.map(m => m.id);
  expect(new Set(ids([DAILY, ['UID:a', 'DTSTART:20261224T080000Z']])).size).toBe(6);
  expect(ids([DAILY], { from: day(12, 23), to: day(12, 24) })).toEqual([ids([DAILY])[2]]);
  expect(ids([DAILY], { of: 8 })[0]).not.toBe(ids([DAILY])[0]);
  const one = (hour: string) => ids([['UID:a', `DTSTART:20261224T${hour}0000Z`]]);
  expect(one('08')).toEqual(one('09'));
});

test('cancelled and declined are marked so: by the user\'s own answer, however Gmail writes the address', () => {
  const at = ['UID:a', 'DTSTART:20261224T080000Z', 'DTEND:20261224T083000Z'];
  const of = (more: string[], o?: Partial<Job>) => { const m = read([[...at, ...more]], o).meetings[0]!; return [m.cancelled, m.response]; };
  expect(of([])).toEqual([false, '']);
  expect(of(['STATUS:CANCELLED'])).toEqual([true, '']);
  expect(of(['STATUS:CONFIRMED', 'ATTENDEE;CN=Олена;PARTSTAT=DECLINED:mailto:Olena@Example.test'])).toEqual([false, 'Decline']);
  expect(of(['ATTENDEE;PARTSTAT=DECLINED:mailto:marko@example.test', 'ATTENDEE;PARTSTAT=ACCEPTED:mailto:olena@example.test'])).toEqual([false, '']);
  expect(of(['ATTENDEE;PARTSTAT=DECLINED:mailto:olena.pryklad+x@gmail.com'], { user: 'olenapryklad@gmail.com', gmail: true })).toEqual([false, 'Decline']);
  // one time of a repeating one alone
  const no = ['UID:r', kyiv('RECURRENCE-ID', '20261223T100000'), kyiv('DTSTART', '20261223T100000'), kyiv('DTEND', '20261223T103000'), 'STATUS:CANCELLED'];
  expect(read([DAILY, no]).meetings.map(m => m.cancelled).sort()).toEqual([false, false, false, false, true]);
});

test('the words and the join link: from the place, the description or the conference\'s own lines', () => {
  const MEET = 'https://meet.google.com/abc-defg-hij', at = ['UID:a', 'DTSTART:20261224T080000Z'];
  const link = (...more: string[]) => read([[...at, ...more]]).meetings[0]!.link;
  expect([link(`LOCATION:${MEET}`), link(`DESCRIPTION:Порядок денний\\n${MEET}\\nдалі`), link(`X-GOOGLE-CONFERENCE:${MEET}`), link(`CONFERENCE;VALUE=URI;FEATURE=VIDEO:${MEET}`), link(`URL:${MEET}`)]).toEqual(Array(5).fill(MEET));
  expect(link('X-MICROSOFT-SKYPETEAMSMEETINGURL:https://teams.microsoft.com/l/meetup-join/19%3ameeting_x%40thread.v2/0?context=1')).toMatch(/^https:\/\/teams/);
  expect(link('DESCRIPTION:без посилання')).toBe('');
  const m = read([[...at, 'SUMMARY:Звіт\\, план\\nна грудень', 'LOCATION:Кімната 5\\; поверх 2']]).meetings[0]!;
  expect([m.subject, m.place, m.changeKey]).toEqual(['Звіт, план на грудень', 'Кімната 5; поверх 2', '']);
  expect(read([at]).meetings[0]).toMatchObject({ subject: '', place: '' });
  expect(read([['UID:a', 'DTSTART:20261224T080000Z', `DESCRIPTION:${'довгий текст '.repeat(3)}`, ' https://meet.google', ' .com/abc-defg-hij']]).meetings[0]!.link).toBe(MEET); // a long line is folded
});

test('a broken meeting hides itself alone', () => {
  const good = ['UID:g', 'DTSTART:20261224T080000Z'];
  for (const broken of [['UID:b', 'DTSTART:20261224T090000Z', 'рядок без двокрапки'], ['UID:b', 'DTSTART:20261224T090000Z', 'RRULE:FREQ=OFTEN'], ['UID:b', 'DTSTART:2026-12-24'], ['UID:b', 'SUMMARY:без часу'],
    ['UID:r', 'RECURRENCE-ID:колись', 'DTSTART:20261224T090000Z']])
    expect([when([broken, good]), read([broken, good]).broken], broken.join()).toEqual([['12-24T08:00 0'], 1]);
  const zone = meetingsIn({ text: file(good).replace('BEGIN:VTIMEZONE\r\nTZID:Europe/Kyiv', 'BEGIN:VTIMEZONE\r\nне рядок'), user: '', gmail: false, of: 1, ...DECEMBER });
  expect([zone.meetings.length, zone.broken]).toEqual([1, 0]); // no meeting is lost by it
  expect(read([])).toEqual({ meetings: [], broken: 0 });
  expect(meetingsIn({ text: file(good).replace(/\r\n/g, '\n'), user: '', gmail: false, of: 1, ...DECEMBER }).meetings).toHaveLength(1); // some send bare line ends
});
