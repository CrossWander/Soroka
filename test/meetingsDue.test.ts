// Which reminders of the mail's meetings are due (src/meetingsDue.ts): a short one from 15 minutes before, «Зараз» for the
// first 10 minutes; each once per meeting and start.
process.env.TZ = 'Europe/Kyiv'; // before any Date: the times are shown in local time
import { expect, test } from 'vitest';
import { due, dueKey, span } from '../src/meetingsDue';
import type { MailMeeting } from '../src/mailbox';

const MIN = 60_000, T = Date.parse('2026-12-23T08:00:00Z');
const meeting = (o: Partial<MailMeeting> = {}): MailMeeting => ({ id: 'A', changeKey: 'K', subject: 'Звіт', start: T, end: T + 30 * MIN, place: '', cancelled: false, response: 'Accept', allDay: false, ...o });
const at = (now: number, m = meeting(), shown: string[] = []) => { const d = due([m], now, new Set(shown)); return d.soon.length ? 'soon' : d.start.length ? 'start' : ''; };

test('soon from 15 minutes before, start for the first 10 minutes, nothing around them', () => {
  expect([-16 * MIN, -15 * MIN, -1, 0, 10 * MIN - 1, 10 * MIN].map(d => at(T + d))).toEqual(['', 'soon', 'soon', 'start', 'start', '']);
});

test('each once; moved to another time, both again', () => {
  const m = meeting();
  expect(at(T - 5 * MIN, m, [dueKey('soon', m)])).toBe('');
  expect(at(T, m, [dueKey('soon', m)])).toBe('start');
  expect(at(T, m, [dueKey('soon', m), dueKey('start', m)])).toBe('');
  expect(at(T + 45 * MIN, meeting({ start: T + 60 * MIN, end: T + 90 * MIN }), [dueKey('soon', m), dueKey('start', m)])).toBe('soon');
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
