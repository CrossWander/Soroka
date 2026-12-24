// The mail's calendar behind ✉ (web/notices/Calendar.vue), of all the mailboxes that have one: a month at a time, read when it is
// looked at and kept in memory. The page gets the meetings without their links and gives back an id alone. The reminders have a
// read of their own, every 2 minutes (mail.ts mailWeek): its days, the week ahead, are taken from there when it is the newer one,
// or the only one. The log has counts, never a subject.
import { accounts, alive, calendarWord, lost, type Account } from './accounts';
import { handle, log, errorText } from './base';
import { inMeeting } from './calls';
import { t } from './i18n';
import { mailMeetings, mailWeek } from './mail';
import type { MailMeeting } from './mailbox';
import { goesOn, placeOf } from './meetingsDue';
import { openMeeting } from './notices';
import { panelTab, toPanel } from './panel';
import { dayAfter, monthDays, within, type Month } from './shared/calendar';
import { windowInUse } from './teamsWindow';

const FRESH = 55_000, SELDOM = 10 * 60_000 - 5_000; // SELDOM: a big calendar by a link; read again, and tried again, once a minute while it is looked at: a meeting just made is looked for here (the page asks every 30 s and when it is opened)
type Kept = { meetings: MailMeeting[]; at: number; tried: number; failed: Month['failed'] };
type Want = { key: string; days: number[] };
// Of one mailbox, by the account itself: another one's months are never found. ponytail: every month looked at stays till Soroka
// quits, some 30 KB each. One read at a time, then the month last looked at: with no VPN each takes 15 s, and the mailbox's letters and reminders wait
// their turn behind them (accounts.ts ask)
type State = { months: Map<string, Kept>; going: Want | null; next: Want | null; every: number; said: string }; // every: how long a month read is good for
const states = new WeakMap<Account, State>();

async function read(a: Account, s: State, { key, days }: Want) {
  const k = s.months.get(key)!, say = (line: string) => { if (line !== s.said) a.say(s.said = line); };
  let why = 'no answer';
  k.tried = Date.now();
  try {
    const r = await a.calendar!.ask(async m => { const got = await m.meetings(new Date(days[0]!), new Date(dayAfter(days.at(-1)!))); s.every = m.big?.() ? SELDOM : FRESH; return got; });
    if (!alive(a)) return;
    if (r?.value) {
      Object.assign(k, { meetings: r.value.filter(goesOn), at: Date.now(), failed: '' });
      return say(`the calendar read, ${k.meetings.length} meetings`);
    }
    if (r) why = r.why;
  } catch (e) { why = errorText(e); }
  k.failed = calendarWord(a); // till a read works: a new try does not take the word back
  say(`the calendar not read (${why})`);
}
async function reads(a: Account, s: State) {
  while ((s.going = s.next)) {
    s.next = null;
    await read(a, s, s.going);
    if (!s.next) s.going = null; // the page asks at once: this month is no longer being read
    toPanel('calendar');
  }
}

// One mailbox's month as it is known now; asks for it when it is time
function monthOf(a: Account, key: string, days: number[]) {
  const s: State = states.get(a) ?? { months: new Map(), going: null, next: null, every: FRESH, said: '' }, now = Date.now(), end = dayAfter(days.at(-1)!);
  states.set(a, s);
  const k = s.months.get(key) ?? { meetings: [], at: 0, tried: 0, failed: '' as const };
  s.months.set(key, k);
  // only while somebody can see it: the page lives on under another tab and in the tray
  if (now - k.at >= s.every && (now - k.tried >= FRESH || k.tried <= a.calendar!.backAt) && s.going?.key !== key && panelTab === 'notices' && windowInUse()) {
    s.next = { key, days };
    if (!s.going) void reads(a, s);
  }
  const week = mailWeek(a.id), newer = !k.at || week.at > k.at;
  const meetings = newer ? [...week.meetings.filter(m => goesOn(m) && within(m, days[0]!, end)), ...k.meetings.filter(m => !within(m, week.from, week.until))] : k.meetings;
  return { meetings, whose: a.name(), read: days.map(d => (newer && d >= week.from && d < week.until ? week.at : k.at)), failed: k.failed, reading: s.going?.key === key || s.next?.key === key };
}
handle('calendar:get', (_e, year, month): Month => {
  const days = monthDays(year, month), each = accounts().filter(a => a.calendar).map(a => monthOf(a, `${year}-${month}`, days));
  if (!each.length) return { meetings: [], read: days.map(() => 0), reading: false, failed: lost() ? 'mail.refused' : 'mail.notRead' };
  const links = new Map(mailMeetings().map(m => [m.id, m.link]));
  return { read: days.map((_, i) => Math.min(...each.map(m => m.read[i]!))), // a day is read once every mailbox's is
    failed: (['mail.refused', 'mail.linkGone', 'mail.notRead', 'mail.linkNotRead'] as const).find(why => each.some(m => m.failed === why)) ?? '', reading: each.some(m => m.reading),
    meetings: each.flatMap(({ meetings, whose }) => meetings.map(m => ({ id: m.id, title: m.subject || t('mail.meeting'), place: placeOf(m), ...(each.length > 1 ? { box: whose } : {}),
      start: m.start, end: m.end, allDay: m.allDay, join: !!links.get(m.id) && !inMeeting(m.subject) }))).sort((a, b) => +b.allDay - +a.allDay || a.start - b.start) };
});
let last = { id: '', at: 0 }; // a double click opens once
handle('calendar:join', (_e, id) => {
  const link = mailMeetings().find(m => m.id === id)?.link;
  if (!link || last.id === id && Date.now() - last.at < 1000) return;
  last = { id, at: Date.now() };
  log('mail: a meeting opened from the calendar');
  return openMeeting(link);
});
