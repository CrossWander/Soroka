// The meetings of an iCal file (RFC 5545) between two times, a repeating one as each of its times. The rules of repeats and zones
// are ical.js'. Slow on a big calendar (8000 meetings: seconds), so it runs in a thread of its own (icalWorker.ts). Apart from Electron.
import ICAL from 'ical.js';
import { linkIn, oneLine, plainAddress, type MailMeeting } from './mailbox';

// from, to: epoch ms; user: whose calendar it is, for their own answer to an invitation; of: the mailbox's id
export type Job = { text: string; from: number; to: number; user: string; gmail: boolean; of: number };
const LINKED = ['location', 'description', 'conference', 'x-google-conference', 'x-microsoft-skypeteamsmeetingurl', 'url'];
const DAY = 86_400_000;

// broken: the events that could not be read, left out
export function meetingsIn({ text, from, to, user, gmail, of }: Job): { meetings: MailMeeting[]; broken: number } {
  const found = new Map<string, MailMeeting>(), me = plainAddress(user, gmail);
  const events: { v: ICAL.Component; uid: string }[] = [], moved = new Map<string, ICAL.Component[]>();
  let broken = 0;
  // Block by block: the library throws at a whole file for one bad line in it. A zone that is not described, or not readable, is
  // the computer's own then
  for (const [block, name] of text.matchAll(/^BEGIN:(VEVENT|VTIMEZONE)\r?$[\s\S]*?^END:\1\r?$/gm)) {
    try {
      const v = new ICAL.Component(ICAL.parse(block) as unknown[]);
      if (name === 'VTIMEZONE') { ICAL.TimezoneService.register(new ICAL.Timezone(v), v.getFirstPropertyValue('tzid') as string); continue; }
      const uid = String(v.getFirstPropertyValue('uid') ?? '');
      if (v.hasProperty('recurrence-id')) moved.set(uid, [...moved.get(uid) ?? [], v]);
      events.push({ v, uid });
    } catch { if (name === 'VEVENT') broken++; }
  }
  const str = (v: ICAL.Component, name: string) => String(v.getFirstPropertyValue(name) ?? '');
  // time: which of a repeating one's times it is, by the time it had before any move; '' of a single one
  function add(v: ICAL.Component, uid: string, time: string, startDate: ICAL.Time, endDate: ICAL.Time) {
    const start = startDate.toJSDate().getTime(), end = endDate.toJSDate().getTime();
    if (Number.isNaN(start) || Number.isNaN(end)) throw new Error('no time');
    if (start >= to || (end <= from && start < from)) return;
    const mine = v.getAllProperties('attendee').find(a => plainAddress(String(a.getFirstValue()).replace(/^mailto:/i, ''), gmail) === me);
    const id = `${of}:${uid}:${time}`;
    found.set(id, { id, changeKey: '', subject: oneLine(str(v, 'summary')), start, end, place: oneLine(str(v, 'location')), cancelled: /^cancelled$/i.test(str(v, 'status')),
      response: /^declined$/i.test(String(mine?.getParameter('partstat'))) ? 'Decline' : '', allDay: startDate.isDate, link: linkIn(LINKED.map(name => str(v, name)).join('\n')) });
  }
  const timeOf = (t: ICAL.Time) => String(t.toJSDate().getTime());
  for (const { v, uid } of events) {
    try {
      const single = v.hasProperty('recurrence-id'), e = new ICAL.Event(v, { exceptions: single ? [] : moved.get(uid) ?? [] }); // without them it looks through the whole file for each
      if (!e.startDate) throw new Error('no time');
      if (single || !e.isRecurring()) { add(v, uid, single ? timeOf(e.recurrenceId) : '', e.startDate, e.endDate); continue; }
      if (!v.hasProperty('rrule')) add(v, uid, timeOf(e.startDate), e.startDate, e.endDate); // the library forgets it beside an RDATE
      // One moved is found twice, here and by itself above or below, with the same id: by itself it is there when it came from
      // outside the days asked for. The times long before are passed by their date alone, the zone's sum takes longer
      const since = new Date(from - (e.endDate.toJSDate().getTime() - e.startDate.toJSDate().getTime()) - 2 * DAY), until = new Date(to + 2 * DAY);
      const dayNo = (d: Date) => d.getFullYear() * 10_000 + (d.getMonth() + 1) * 100 + d.getDate(), first = dayNo(since), last = dayNo(until);
      const times = e.iterator();
      for (let t = times.next(); t; t = times.next()) {
        const d = t.year * 10_000 + t.month * 100 + t.day;
        if (d < first) continue;
        if (d > last) break;
        const o = e.getOccurrenceDetails(t);
        add(o.item.component, uid, timeOf(t), o.startDate, o.endDate);
      }
    } catch { broken++; }
  }
  return { meetings: [...found.values()], broken };
}
