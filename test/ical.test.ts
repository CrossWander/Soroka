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
  expect(when([['UID:a', 'DTSTART;TZID=Nowhere/Named:20261224T100000', 'DTEND;TZID=Nowhere/Named:20261224T103000']])).toEqual(['12-24T08:00 30']); // nobody knows it
  // named, but not described in the file: the computer knows it, summer and winter
  const by = (zone: string, d: string, at = '10', of = '') => meetingsIn({ text: file(['UID:a', `DTSTART;TZID=${zone}:${d}T${at}0000`]).replace('BEGIN:VEVENT', `${of}BEGIN:VEVENT`), user: '', gmail: false, of: 1, from: day(1, 1), to: day(13, 4) })
    .meetings.map(m => new Date(m.start).toISOString().slice(5, 16)).join();
  expect([by('Europe/London', '20261224'), by('"Europe/Paris"', '20260701'), by('America/New_York', '20260308', '05')]).toEqual(['12-24T10:00', '07-01T08:00', '03-08T09:00']); // the last one hours after its change of the clock
  const own = ['BEGIN:VTIMEZONE', 'TZID:Europe/Rome', 'BEGIN:STANDARD', 'TZOFFSETFROM:+0500', 'TZOFFSETTO:+0500', 'DTSTART:19700101T000000', 'END:STANDARD', 'END:VTIMEZONE', ''].join('\r\n');
  expect(by('Europe/Rome', '20261224', '10', own)).toBe('12-24T05:00'); // described in the file: as it says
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

test('a moved time that cannot be read hides itself alone; one told in another zone is still that time', () => {
  const rest = ['12-21T08:00 30', '12-22T08:00 30', '12-24T08:00 30', '12-25T08:00 30'];
  const cancelled = ['UID:r', kyiv('RECURRENCE-ID', '20261223T100000'), 'STATUS:CANCELLED']; // with no time of its own
  for (const events of [[DAILY, cancelled], [cancelled, DAILY]]) expect(when(events)).toEqual(rest);
  const lost = read([DAILY, ['UID:r', 'RECURRENCE-ID:колись', kyiv('DTSTART', '20261223T150000')]]);
  expect([lost.meetings.length, lost.broken]).toEqual([5, 1]); // which one it was nobody can tell
  const tokyo = ['UID:r', 'RECURRENCE-ID;TZID=Asia/Tokyo:20261223T170000', kyiv('DTSTART', '20261230T150000'), kyiv('DTEND', '20261230T160000')];
  for (const events of [[DAILY, tokyo], [tokyo, DAILY]]) expect(when(events)).toEqual([...rest, '12-30T13:00 60']);
  expect(when([DAILY, tokyo], { from: day(12, 21), to: day(12, 28) })).toEqual(rest);
  const hourly = ['UID:r', kyiv('DTSTART', '20261223T100000'), kyiv('DTEND', '20261223T103000'), 'RRULE:FREQ=HOURLY;COUNT=8']; // its last one at 17:00 too, but here
  expect(when([hourly, tokyo]).slice(-2)).toEqual(['12-23T15:00 30', '12-30T13:00 60']);
  expect(when([DAILY, ['UID:r', 'RECURRENCE-ID;RANGE=THISANDFUTURE;TZID=Europe/Kyiv:20261223T100000']])).toEqual(rest);
});

test('a rule that never comes true: its own first time alone, and at once', () => {
  const never = (rule: string) => when([['UID:n', kyiv('DTSTART', '20261224T120000'), kyiv('DTEND', '20261224T123000'), `RRULE:${rule}`], DAILY]).length;
  expect(['FREQ=DAILY;BYMONTH=2;BYMONTHDAY=30', 'FREQ=YEARLY;BYMONTH=2,4;BYMONTHDAY=31', 'FREQ=MONTHLY;BYMONTH=6;BYMONTHDAY=-31'].map(never)).toEqual([6, 6, 6]);
  const first = ['UID:n', kyiv('RECURRENCE-ID', '20261224T120000'), kyiv('DTSTART', '20261224T180000')]; // moved, and it is all there is
  expect(when([['UID:n', kyiv('DTSTART', '20261224T120000'), 'RRULE:FREQ=DAILY;BYMONTH=2;BYMONTHDAY=30'], first])).toEqual(['12-24T16:00 0']);
  expect(when([['UID:n', 'DTSTART;VALUE=DATE:20240229', 'RRULE:FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=29']], { from: day(1, 1), to: new Date(2028, 2, 2).getTime() })).toHaveLength(1);
});

// The scan of 2026-12-30: anyone's invitation is in this file, and one that the library never finishes took the whole calendar with it
test('a rule, a zone or a length with no end to it costs its own meeting alone, and at once', () => {
  const at = kyiv('DTSTART', '20261222T120000'), end = kyiv('DTEND', '20261222T123000'), began = Date.now(); // a Tuesday
  for (const bad of [[at, end, 'RRULE:FREQ=DAILY;INTERVAL=7;BYDAY=MO'], [at, end, 'RRULE:FREQ=DAILY;BYDAY=1MO'], [at, end, 'RRULE:FREQ=DAILY;INTERVAL=2000000000'],
    [at, end, 'RRULE:FREQ=MINUTELY'], [at, end, `RRULE:FREQ=DAILY;BYHOUR=${[...Array(24).keys()].join()};BYMINUTE=${[...Array(60).keys()].join()}`],
    [at, end, 'RRULE:FREQ=SECONDLY;BYMONTH=2;BYMONTHDAY=30'], [kyiv('DTSTART', '00010101T120000'), 'RRULE:FREQ=SECONDLY'], [at, 'DURATION:P99999999999D'], [kyiv('DTSTART', '99990101T120000'), 'RRULE:FREQ=DAILY']]) {
    const got = when([['UID:bad', ...bad], DAILY]);
    expect(got.filter(m => m !== '12-22T10:00 30'), bad.join()).toHaveLength(5); // the daily one whole; of the bad one its first time at most
    expect(got.length, bad.join()).toBeLessThanOrEqual(6);
  }
  // however long one is: its length is the sender's too, and once lifted the count
  for (const often of ['MINUTELY', 'HOURLY', 'MINUTELY;COUNT=20', 'DAILY;BYHOUR=1,2,3,4,5,6,7,8,9,10,11']) expect(when([['UID:long', at, 'DURATION:P1200D', `RRULE:FREQ=${often}`], DAILY]), often).toHaveLength(6);
  const tens = (begun: string) => when([['UID:ten', kyiv('DTSTART', begun), 'DURATION:P1200D', 'RRULE:FREQ=DAILY;BYHOUR=9,10,11,12,13,14,15,16,17,18']], { from: day(12, 1), to: day(12, 9) }).length;
  expect([tens('20261205T090000'), tens('20240105T090000')]).toEqual([40, 1]); // ten a day are meetings; of years of them, each of 1200 days, the first alone
  const spring = { from: new Date(2026, 2, 27).getTime(), to: new Date(2026, 3, 1).getTime() }; // the clocks go on by an hour on the 29th
  expect(when([['UID:s', kyiv('DTSTART', '20260327T090000'), 'RRULE:FREQ=DAILY;BYHOUR=9,10,11,12,13,14,15,16,17,18']], spring)).toHaveLength(50);
  const zone = (rule: string) => file(DAILY, ['UID:z', 'DTSTART;TZID=Чужа зона:20261224T120000']).replace('BEGIN:VEVENT', ['BEGIN:VTIMEZONE', 'TZID:Чужа зона', 'BEGIN:STANDARD',
    'TZOFFSETFROM:+0200', 'TZOFFSETTO:+0300', 'DTSTART:19700101T000000', `RRULE:${rule}`, 'END:STANDARD', 'END:VTIMEZONE', 'BEGIN:VEVENT'].join('\r\n'));
  for (const rule of ['FREQ=SECONDLY', 'FREQ=DAILY;INTERVAL=7;BYDAY=MO']) // begun on a Thursday
    expect(meetingsIn({ text: zone(rule), user: '', gmail: false, of: 1, ...DECEMBER }).meetings, rule).toHaveLength(6); // the zone's own on the computer's clock
  expect(Date.now() - began).toBeLessThan(5000);
});
test('a time years ahead leaves its zone right for the others; three times a day is still a meeting', () => {
  expect(when([['UID:far', kyiv('DTSTART', '99990701T120000')], ['UID:far2', kyiv('DTSTART', '20261201T120000'), 'RRULE:FREQ=YEARLY;INTERVAL=900'], DAILY])).toHaveLength(6);
  expect(when([['UID:far', kyiv('DTSTART', '99990701T120000')], ['UID:a', kyiv('DTSTART', '20261224T100000')]])).toEqual(['12-24T08:00 0']);
  expect(when([['UID:t', kyiv('DTSTART', '20261221T090000'), 'RRULE:FREQ=DAILY;BYHOUR=9,13,17;COUNT=6']])).toHaveLength(6);
  expect(when([['UID:old', kyiv('DTSTART', '19950105T100000'), 'RRULE:FREQ=DAILY'], ['UID:born', 'DTSTART;VALUE=DATE:16041224', 'RRULE:FREQ=YEARLY']])).toHaveLength(36); // each day for 31 years; a birthday with no year
});
test('END:VEVENT after a line separator inside somebody\'s words is no end of a meeting', () => {
  const words = (s: string) => [`UID:${s.length}`, 'DTSTART:20261224T080000Z', `DESCRIPTION:${s}`];
  for (const nl of ['\u2028', '\u2029', '\r'])
    expect(when([words(`a${nl}END:VEVENT${nl}BEGIN:VTIMEZONE${nl}b`), DAILY, words(`a${nl}END:VTIMEZONE${nl}b`)])).toHaveLength(5 + 2);
});

test('the ids: another for each time and each mailbox, the same at the next read, also of one moved', () => {
  const ids = (events: string[][], o?: Partial<Job>) => read(events, o).meetings.map(m => m.id);
  expect(new Set(ids([DAILY, ['UID:a', 'DTSTART:20261224T080000Z']])).size).toBe(6);
  expect(ids([DAILY], { from: day(12, 23), to: day(12, 24) })).toEqual([ids([DAILY])[2]]);
  expect(ids([DAILY], { of: 8 })[0]).not.toBe(ids([DAILY])[0]);
  const one = (hour: string) => ids([['UID:a', `DTSTART:20261224T${hour}0000Z`]]);
  expect(one('08')).toEqual(one('09'));
  const alike = [['DTSTART:20261224T080000Z', 'SUMMARY:Перша'], ['DTSTART:20261224T090000Z', 'SUMMARY:Друга'], ['UID:z', 'DTSTART:20261224T100000Z'], ['UID:z', 'DTSTART:20261224T110000Z']]; // no id, or one for two
  expect([read(alike).meetings.length, new Set(ids(alike)).size]).toEqual([4, 4]);
});

test('cancelled and declined are marked so: by the user\'s own answer, however Gmail writes the address', () => {
  const at = ['UID:a', 'DTSTART:20261224T080000Z', 'DTEND:20261224T083000Z'];
  const of = (more: string[], o?: Partial<Job>) => { const m = read([[...at, ...more]], o).meetings[0]!; return [m.cancelled, m.response]; };
  expect(of([])).toEqual([false, 'Organizer']); // no one else in it: the user's own
  expect(of(['STATUS:CANCELLED'])).toEqual([true, 'Organizer']);
  expect(of(['ORGANIZER:mailto:Olena@Example.test', 'ATTENDEE;PARTSTAT=ACCEPTED:mailto:marko@example.test'])).toEqual([false, 'Organizer']);
  // somebody's invitation, not answered: nothing is taken from it for another meeting (mail.ts linkOf)
  for (const theirs of [['ORGANIZER:mailto:x@evil.test'], ['ORGANIZER:mailto:x@evil.test', 'ATTENDEE;PARTSTAT=NEEDS-ACTION:mailto:olena@example.test'], ['X-MICROSOFT-CDO-BUSYSTATUS:TENTATIVE'], ['STATUS:TENTATIVE']])
    expect(of(theirs), theirs.join()).toEqual([false, '']);
  // an answer of the sender's own making is none: «constructor» gave a function, which no message to another thread can carry
  for (const made of ['CONSTRUCTOR', '__PROTO__', 'TOSTRING', 'X-YES'])
    expect(of(['ORGANIZER:mailto:x@evil.test', `ATTENDEE;PARTSTAT=${made}:mailto:olena@example.test`]), made).toEqual([false, '']);
  expect(of(['STATUS:CONFIRMED', 'ATTENDEE;CN=Олена;PARTSTAT=DECLINED:mailto:Olena@Example.test'])).toEqual([false, 'Decline']);
  expect(of(['ATTENDEE;PARTSTAT=DECLINED:mailto:marko@example.test', 'ATTENDEE;PARTSTAT=ACCEPTED:mailto:olena@example.test'])).toEqual([false, 'Accept']);
  expect(of(['ATTENDEE;PARTSTAT=DECLINED:mailto:olena.pryklad+x@gmail.com'], { user: 'olenapryklad@gmail.com', gmail: true })).toEqual([false, 'Decline']);
  expect(of(['ATTENDEE;CN=Олена;EMAIL="olena@example.test";PARTSTAT=DECLINED:/a1b2c3/principal/'])).toEqual([false, 'Decline']); // iCloud's way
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
  expect(link('CONFERENCE;VALUE=URI;FEATURE=PHONE:tel:+380000000000', `CONFERENCE;VALUE=URI;FEATURE=VIDEO:${MEET}`)).toBe(MEET);
  const m = read([[...at, 'SUMMARY:Звіт\\, план\\nна грудень', 'LOCATION:Кімната 5\\; поверх 2']]).meetings[0]!;
  expect([m.subject, m.place, m.changeKey]).toEqual(['Звіт, план на грудень', 'Кімната 5; поверх 2', '']);
  expect(read([at]).meetings[0]).toMatchObject({ subject: '', place: '' });
  expect(read([['UID:a', 'DTSTART:20261224T080000Z', `DESCRIPTION:${'довгий текст '.repeat(3)}`, ' https://meet.google', ' .com/abc-defg-hij']]).meetings[0]!.link).toBe(MEET); // a long line is folded
});

test('a broken meeting hides itself alone', () => {
  const good = ['UID:g', 'DTSTART:20261224T080000Z'];
  for (const broken of [['UID:b', 'DTSTART:20261224T090000Z', 'RRULE:FREQ=OFTEN'], ['UID:b', 'DTSTART:2026-12-24'], ['UID:b', 'SUMMARY:без часу'],
    ['UID:r', 'RECURRENCE-ID:колись', 'DTSTART:20261224T090000Z']])
    expect([when([broken, good]), read([broken, good]).broken], broken.join()).toEqual([['12-24T08:00 0'], 1]);
  // a line break as it was typed inside the words: the rest of them is no line of the file
  const typed = ['UID:r', 'SUMMARY:Перенесена', 'DESCRIPTION:Порядок денний', 'перше: звіт', '', 'друге', kyiv('RECURRENCE-ID', '20261223T100000'), kyiv('DTSTART', '20261223T150000'), kyiv('DTEND', '20261223T153000')];
  expect([when([DAILY, typed]), read([DAILY, typed]).broken]).toEqual([['12-21T08:00 30', '12-22T08:00 30', '12-23T13:00 30', '12-24T08:00 30', '12-25T08:00 30'], 0]);
  const zone = meetingsIn({ text: file(good).replace('FREQ=YEARLY;BYMONTH=3', 'FREQ=OFTEN;BYMONTH=3'), user: '', gmail: false, of: 1, ...DECEMBER });
  expect([zone.meetings.length, zone.broken]).toEqual([1, 0]); // no meeting is lost by it
  expect(read([])).toEqual({ meetings: [], broken: 0 });
  expect(meetingsIn({ text: file(good).replace(/\r\n/g, '\n'), user: '', gmail: false, of: 1, ...DECEMBER }).meetings).toHaveLength(1); // some send bare line ends
});
