// Which of the mail's meetings (mail.ts) to remind of now. Apart from Electron, tested alone (test/meetingsDue.test.ts).
import type { MailMeeting } from './mailbox';
import { SOON } from './shared/calendar';

const START = 10 * 60_000;
// cancelled: the server's mark, or the word the mail puts before the subject (uk, ru, en) where the mark is missing
const CANCELLED = /^\s*(?:скасовано|отменено|cancell?ed)\s*:/i;

// a reminder already out: once per meeting and start, so a meeting moved to another time reminds again
// (beside: told of while another's start card was up)
export const dueKey = (what: 'soon' | 'start' | 'beside', m: MailMeeting) => `${what}|${m.id}|${m.start}`;

// Neither cancelled nor declined: the user wants to see nothing of those (2026-12-23)
export const goesOn = (m: MailMeeting) => !m.cancelled && !CANCELLED.test(m.subject) && m.response !== 'Decline';

// soon: from 15 minutes before the start; start: for its first 10 minutes, while it goes on
export function due(meetings: MailMeeting[], now: number, shown: ReadonlySet<string>) {
  const on = meetings.filter(m => goesOn(m) && !m.allDay && m.end > now);
  return {
    soon: on.filter(m => now >= m.start - SOON && now < m.start && !shown.has(dueKey('soon', m))),
    start: on.filter(m => now >= m.start && now < m.start + START && !shown.has(dueKey('start', m))),
  };
}

// «10:00–10:30», local time
const hhmm = (at: number) => { const d = new Date(at); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
export const span = (m: MailMeeting) => `${hhmm(m.start)}–${hhmm(m.end)}`;
// The place without the link in it (the Join button's)
export const placeOf = (m: MailMeeting) => m.place.replace(/[;,]?\s*https?:\S+/g, '').trim();
