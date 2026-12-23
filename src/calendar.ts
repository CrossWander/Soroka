// The mail's calendar behind ✉ (web/notices/Calendar.vue): a month at a time, read when it is looked at and kept in memory. The
// page gets the meetings without their links and gives back an id alone. The reminders have a read of their own (mail.ts): its
// meetings, the week ahead, stand in for a month not read yet. The log has counts, never a subject.
import { handle, log, errorText } from './base';
import { inMeeting } from './calls';
import { calendarRequest, parseMeetings, type MailMeeting } from './ews';
import { t } from './i18n';
import { ask, mailBad, mailMeetings, mailSite } from './mail';
import { goesOn, placeOf } from './meetingsDue';
import { openMeeting } from './notices';
import { toPanel } from './panel';
import { dayAfter, monthDays, onDay, type Month } from './shared/calendar';

const FRESH = 5 * 60_000, AGAIN = 60_000; // read again when older than FRESH; after one that failed, once a minute
type Kept = { meetings: MailMeeting[]; at: number; tried: number; failed: Month['failed'] };
type Want = { key: string; days: number[] };
// By the mailbox too: another one's months are never found. ponytail: every month looked at stays till Soroka quits, some 30 KB each
const months = new Map<string, Kept>();
// One read at a time, then the month last looked at: with no VPN each takes 15 s, and the letters and the reminders wait their
// turn behind them (mail.ts ask)
let going: Want | null = null, next: Want | null = null;
let said = '';
const say = (line: string) => { if (line !== said) log(said = line); };

async function read({ key, days }: Want) {
  const k = months.get(key)!;
  let why = 'no answer';
  k.tried = Date.now();
  try {
    const r = await ask(calendarRequest(new Date(days[0]!), new Date(dayAfter(days.at(-1)!))));
    const list = r?.status === 200 ? parseMeetings(r.text) : null;
    if (list) {
      Object.assign(k, { meetings: list.filter(goesOn), at: Date.now(), failed: '' });
      return say(`mail: the calendar read, ${k.meetings.length} meetings`);
    }
    if (r) why = String(r.status);
  } catch (e) { why = errorText(e); }
  k.failed = mailBad() ? 'refused' : 'away'; // till a read works: a new try does not take the word back
  say(`mail: the calendar not read (${why})`);
}
async function reads() {
  while ((going = next)) {
    next = null;
    await read(going);
    if (!next) going = null; // the page asks at once: this month is no longer being read
    toPanel('calendar');
  }
}

handle('calendar:get', (_e, year, month): Month => {
  const site = mailSite();
  if (!site) return { meetings: [], at: 0, reading: false, failed: 'away' };
  const key = `${site.savedAt}|${year}-${month}`, days = monthDays(year, month), now = Date.now();
  const k = months.get(key) ?? { meetings: [], at: 0, tried: 0, failed: '' as const };
  months.set(key, k);
  if (now - k.at >= FRESH && now - k.tried >= AGAIN && going?.key !== key) {
    next = { key, days };
    if (!going) void reads();
  }
  const links = new Map(mailMeetings().map(m => [m.id, m.link]));
  const list = k.at ? k.meetings : mailMeetings().filter(m => goesOn(m) && days.some(d => onDay(m, d)));
  return { at: k.at, failed: k.failed, reading: going?.key === key || next?.key === key,
    meetings: [...list].sort((a, b) => +b.allDay - +a.allDay || a.start - b.start).map(m => ({ id: m.id, title: m.subject || t('mail.meeting'), place: placeOf(m),
      start: m.start, end: m.end, allDay: m.allDay, join: !!links.get(m.id) && !inMeeting(m.subject) })) };
});
let last = { id: '', at: 0 }; // a double click opens once
handle('calendar:join', (_e, id) => {
  const link = mailMeetings().find(m => m.id === id)?.link;
  if (!link || last.id === id && Date.now() - last.at < 1000) return;
  last = { id, at: Date.now() };
  log('mail: a meeting opened from the calendar');
  return openMeeting(link);
});
