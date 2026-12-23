// The mail's calendar behind ✉ (web/notices/Calendar.vue): a month at a time, read when it is looked at and kept in memory. The
// page gets the meetings without their links and gives back an id alone. The reminders have a read of their own, every 10 minutes
// (mail.ts mailWeek): its days, the week ahead, are taken from there when it is the newer one, or the only one. The log has
// counts, never a subject.
import { handle, log, errorText } from './base';
import { inMeeting } from './calls';
import { calendarRequest, parseMeetings, type MailMeeting } from './ews';
import { t } from './i18n';
import { ask, mailBack, mailMeetings, mailRefused, mailSite, mailWeek } from './mail';
import { goesOn, placeOf } from './meetingsDue';
import { openMeeting } from './notices';
import { panelTab, toPanel } from './panel';
import { dayAfter, monthDays, within, type Month } from './shared/calendar';
import { windowInUse } from './teamsWindow';

const FRESH = 5 * 60_000, AGAIN = 55_000; // read again when older than FRESH; after one that failed, once a minute (the page asks every 30 s)
type Kept = { meetings: MailMeeting[]; at: number; tried: number; failed: Month['failed'] };
type Want = { key: string; days: number[] };
// By the mailbox too: another one's months are never found. ponytail: every month looked at stays till Soroka quits, some 30 KB each
const months = new Map<string, Kept>();
// One read at a time, then the month last looked at: with no VPN each takes 15 s, and the letters and the reminders wait their
// turn behind them (mail.ts ask)
let going: Want | null = null, next: Want | null = null;
let said = '';
const say = (line: string) => { if (line !== said) log(said = line); };

const reason = () => (mailRefused() ? 'refused' : 'away');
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
  k.failed = reason(); // till a read works: a new try does not take the word back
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
  const site = mailSite(), days = monthDays(year, month), end = dayAfter(days.at(-1)!), now = Date.now();
  if (!site) return { meetings: [], read: days.map(() => 0), reading: false, failed: reason() };
  const key = `${site.savedAt}|${year}-${month}`;
  const k = months.get(key) ?? { meetings: [], at: 0, tried: 0, failed: '' as const };
  months.set(key, k);
  // only while somebody can see it: the page lives on under another tab and in the tray
  if (now - k.at >= FRESH && (now - k.tried >= AGAIN || k.tried <= mailBack()) && going?.key !== key && panelTab === 'notices' && windowInUse()) {
    next = { key, days };
    if (!going) void reads();
  }
  const links = new Map(mailMeetings().map(m => [m.id, m.link]));
  const week = mailWeek(), newer = !k.at || week.at > k.at;
  const list = newer ? [...week.meetings.filter(m => goesOn(m) && within(m, days[0]!, end)), ...k.meetings.filter(m => !within(m, week.from, week.until))] : [...k.meetings];
  return { read: days.map(d => (newer && d >= week.from && d < week.until ? week.at : k.at)), failed: k.failed, reading: going?.key === key || next?.key === key,
    meetings: list.sort((a, b) => +b.allDay - +a.allDay || a.start - b.start).map(m => ({ id: m.id, title: m.subject || t('mail.meeting'), place: placeOf(m),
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
