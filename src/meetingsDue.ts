// Which of the mail's meetings (mail.ts) to remind of now. Apart from Electron, tested alone (test/meetingsDue.test.ts).
import type { MailMeeting } from './mailbox';
import { SOON } from './shared/calendar';

const START = 10 * 60_000;
// cancelled: the server's mark, or the word the mail puts before the subject (uk, ru, en) where the mark is missing
const CANCELLED = /^\s*(?:скасовано|отменено|cancell?ed)\s*:/i;

// A reminder already out: once per meeting and start, so a meeting moved to another time reminds again
// (beside: told of while another's start card was up)
export type Shown = { what: 'soon' | 'start' | 'beside'; m: MailMeeting };
// One meeting may be in two calendars, the work one and the user's own: there it has another id, so it is known by its start and
// the join link, or by the subject where one of them has no link
const word = (m: MailMeeting) => m.subject.trim().toLowerCase();
export const same = (a: MailMeeting, b: MailMeeting) => a.start === b.start && (a.id === b.id || (a.link && b.link ? a.link === b.link : word(a) === word(b)));
export const isShown = (shown: readonly Shown[], what: Shown['what'], m: MailMeeting) => shown.some(s => s.what === what && same(s.m, m));

// Neither cancelled nor declined: the user wants to see nothing of those (2026-12-23)
export const goesOn = (m: MailMeeting) => !m.cancelled && !CANCELLED.test(m.subject) && m.response !== 'Decline';

// The user's own, or one they said yes to: anyone's invitation comes to the calendar by itself, titled as its sender likes
export const sure = (m: MailMeeting) => m.response === 'Accept' || m.response === 'Organizer';

// What became of the meetings between two reads, in numbers alone, for the log: '' nothing. from: the first day of the new read;
// until: the end of the one before
export function changes(before: MailMeeting[], now: MailMeeting[], from: number, until: number) {
  const was = new Map(before.map(m => [m.id, m])), is = new Set(now.map(m => m.id)), n = { new: 0, moved: 0, 'called off': 0, changed: 0, gone: before.filter(m => !is.has(m.id) && m.end > from).length };
  for (const m of now) {
    const b = was.get(m.id);
    if (!b) { if (m.start < until) n.new++; }
    else if (goesOn(b) && !goesOn(m)) n['called off']++; // cancelled or declined
    else if (b.start !== m.start || b.end !== m.end) n.moved++;
    else if (b.subject !== m.subject || b.place !== m.place || goesOn(b) !== goesOn(m)) n.changed++;
  }
  return Object.entries(n).filter(([, k]) => k).map(([what, k]) => `${k} ${what}`).join(', ');
}

// soon: from 15 minutes before the start; start: for its first 10 minutes, while it goes on
export function due(meetings: MailMeeting[], now: number, shown: readonly Shown[]) {
  const on = meetings.filter(m => goesOn(m) && !m.allDay && m.end > now).sort((a, b) => a.start - b.start || +sure(b) - +sure(a)); // of two alike the sure one has the card
  return {
    soon: on.filter(m => now >= m.start - SOON && now < m.start && !isShown(shown, 'soon', m)),
    start: on.filter(m => now >= m.start && now < m.start + START && !isShown(shown, 'start', m)),
  };
}

// «10:00–10:30», local time
const hhmm = (at: number) => { const d = new Date(at); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
export const span = (m: MailMeeting) => `${hhmm(m.start)}–${hhmm(m.end)}`;
// The place without the link in it (the Join button's)
export const placeOf = (m: MailMeeting) => m.place.replace(/[;,]?\s*https?:\S+/g, '').trim();
