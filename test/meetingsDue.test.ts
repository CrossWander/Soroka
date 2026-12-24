// Which reminders of the mail's meetings are due (src/meetingsDue.ts): a short one from 15 minutes before, «Зараз» for the
// first 10 minutes; each once per meeting and start.
process.env.TZ = 'Europe/Kyiv'; // before any Date: the times are shown in local time
import { expect, test } from 'vitest';
import { changes, due, span, type Shown } from '../src/meetingsDue';
import type { MailMeeting } from '../src/mailbox';

const MIN = 60_000, T = Date.parse('2026-12-23T08:00:00Z');
const meeting = (o: Partial<MailMeeting> = {}): MailMeeting => ({ id: 'A', changeKey: 'K', subject: 'Звіт', start: T, end: T + 30 * MIN, place: '', cancelled: false, response: 'Accept', allDay: false, ...o });
const at = (now: number, m = meeting(), shown: Shown[] = []) => { const d = due([m], now, shown); return d.soon.length ? 'soon' : d.start.length ? 'start' : ''; };

test('soon from 15 minutes before, start for the first 10 minutes, nothing around them', () => {
  expect([-16 * MIN, -15 * MIN, -1, 0, 10 * MIN - 1, 10 * MIN].map(d => at(T + d))).toEqual(['', 'soon', 'soon', 'start', 'start', '']);
});

test('each once; moved to another time, both again', () => {
  const m = meeting();
  expect(at(T - 5 * MIN, m, [{ what: 'soon', m }])).toBe('');
  expect(at(T, m, [{ what: 'soon', m }])).toBe('start');
  expect(at(T, m, [{ what: 'soon', m }, { what: 'start', m }])).toBe('');
  expect(at(T + 45 * MIN, meeting({ start: T + 60 * MIN, end: T + 90 * MIN }), [{ what: 'soon', m }, { what: 'start', m }])).toBe('soon');
  expect(at(T, meeting({ subject: 'Звіт, інша назва', link: 'https://meet.google.com/abc' }), [{ what: 'start', m }])).toBe(''); // renamed meanwhile
});

test('a meeting of two calendars is one: by its link, else by its name; another at the same time is another', () => {
  const link = 'https://teams.microsoft.com/meet/1', shown: Shown[] = [{ what: 'start', m: meeting({ link }) }], other = (o: Partial<MailMeeting>) => at(T, meeting({ id: 'B', ...o }), shown);
  expect([other({ subject: 'звіт ', link }), other({ subject: 'FW: Звіт', link }), other({}), other({ link: '' })]).toEqual(['', '', '', '']);
  expect([other({ link: 'https://teams.microsoft.com/meet/2' }), other({ subject: 'Інша' })]).toEqual(['start', 'start']);
  expect(at(T + 60 * MIN, meeting({ id: 'B', link, start: T + 60 * MIN, end: T + 90 * MIN }), shown)).toBe('start');
});

test('none for a meeting cancelled, declined, over or all day long', () => {
  for (const o of [{ cancelled: true }, { response: 'Decline' }, { allDay: true }]) expect([at(T - 5 * MIN, meeting(o)), at(T, meeting(o))]).toEqual(['', '']);
  expect(at(T + 6 * MIN, meeting({ end: T + 5 * MIN }))).toBe(''); // a short one, over already
  // the server's own mark missing, the mail's word for it in the subject (the user, 2026-12-23: «главное чтобы не показывал отменённые»)
  for (const subject of ['Отменено: Звіт', 'Скасовано: Звіт', 'Canceled: Report', 'Cancelled: Report', ' отменено:Звіт']) expect(at(T, meeting({ subject }))).toBe('');
  expect(at(T, meeting({ subject: 'Розбір: чому скасовано: звіт' }))).toBe('start'); // the word inside a subject is no mark
});

test('any other answer reminds: the user\'s own, not answered, maybe', () => {
  for (const response of ['Organizer', 'Tentative', 'NoResponseReceived', 'Unknown', '']) expect(at(T, meeting({ response }))).toBe('start');
});

test('span: the local time, from and to', () => expect(span(meeting())).toBe('10:00–10:30'));

test('what became of the meetings since the last read, in numbers alone; the days that came and went with the week are no change', () => {
  const DAY = 24 * 60 * MIN, from = T - 8 * 60 * MIN, until = from + 8 * DAY, now = (...list: MailMeeting[]) => changes([meeting(), meeting({ id: 'B' }), meeting({ id: 'C' })], list, from, until);
  const [A, B, C] = [meeting(), meeting({ id: 'B' }), meeting({ id: 'C' })];
  expect([now(A, B, C), now(C, B, A), now(A, B, { ...C, changeKey: 'K2', link: 'https://meet.google.com/abc', response: 'Tentative' })]).toEqual(['', '', '']);
  expect([now(A, B), now(A, B, C, meeting({ id: 'D' }))]).toEqual(['1 gone', '1 new']);
  expect([{ start: T + MIN }, { end: T + 45 * MIN }].map(o => now(A, B, { ...C, ...o }))).toEqual(['1 moved', '1 moved']);
  expect([{ cancelled: true }, { response: 'Decline' }, { subject: 'Скасовано: Звіт', start: T + MIN }].map(o => now(A, B, { ...C, ...o }))).toEqual(['1 called off', '1 called off', '1 called off']);
  expect([{ subject: 'Інша' }, { place: 'Кімната 5' }].map(o => now(A, B, { ...C, ...o }))).toEqual(['1 changed', '1 changed']);
  expect(changes([{ ...A, cancelled: true }], [A], from, until)).toBe('1 changed'); // on again
  expect(changes([{ ...A, cancelled: true }], [{ ...A, cancelled: true }], from, until)).toBe(''); // said once
  expect(now({ ...A, start: T + MIN }, { ...B, start: T + MIN }, meeting({ id: 'D' }))).toBe('1 new, 2 moved, 1 gone');
  // a day later: yesterday's are not gone, the new last day's are not new
  expect(changes([A, meeting({ id: 'E', start: T + DAY, end: T + DAY + MIN })], [meeting({ id: 'E', start: T + DAY, end: T + DAY + MIN }), meeting({ id: 'F', start: until, end: until + MIN })], from + DAY, until)).toBe('');
});
