// The meetings of an iCal file (RFC 5545) between two times, a repeating one as each of its times. The rules of repeats and zones
// are ical.js'. Slow on a big calendar (8000 meetings: seconds), so it runs in a thread of its own (icalWorker.ts). Apart from Electron.
import ICAL from 'ical.js';
import { linkIn, oneLine, plainAddress, type MailMeeting } from './mailbox';

// from, to: epoch ms; user: whose calendar it is, for their own answer to an invitation; of: the mailbox's id
export type Job = { text: string; from: number; to: number; user: string; gmail: boolean; of: number };
const LINKED = ['location', 'description', 'conference', 'x-google-conference', 'x-microsoft-skypeteamsmeetingurl', 'url'];
const DAY = 86_400_000;

const LENGTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

// A zone by the computer's own list, for a file that names one and does not describe it; throws where nobody knows it (Outlook's
// «FLE Standard Time»): then it is the computer's own clock
function known(name: string) {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: name, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
  const shift = (at: number) => { const p = Object.fromEntries(f.formatToParts(at).map(x => [x.type, +x.value])); return Date.UTC(p.year!, p.month! - 1, p.day, p.hour, p.minute, p.second) - at; };
  const zone = new ICAL.Timezone({ tzid: name });
  zone.utcOffset = t => { const wall = Date.UTC(t.year, t.month - 1, t.day, t.hour, t.minute, t.second); return shift(wall - shift(wall)) / 1000; };
  return zone;
}
// A rule of days no month of its has, the 30th of February: the library looks for the next one for ever.
// ponytail: this one alone; any other endless rule ends with the thread after 30 s, and the whole calendar with it (icalLink.ts)
const never = (rule: Record<string, unknown>) => {
  const list = (x: unknown) => (x === undefined ? [] : [x].flat().map(Number)), months = list(rule.bymonth), days = list(rule.bymonthday);
  return !!months.length && !!days.length && !months.some(m => days.some(d => Math.abs(d) <= LENGTH[m - 1]!));
};

// broken: the events that could not be read, left out
export function meetingsIn({ text, from, to, user, gmail, of }: Job): { meetings: MailMeeting[]; broken: number } {
  const found = new Map<string, MailMeeting>(), me = plainAddress(user, gmail), zones = new Set<string>();
  const events: { v: ICAL.Component; uid: string }[] = [];
  let broken = 0;
  // Block by block: the library throws at a whole file for one bad line in it. What is no line of a file at all is dropped first: the
  // rest of a description with its line break as it was typed
  for (const [block, name] of text.matchAll(/^BEGIN:(VEVENT|VTIMEZONE)\r?$[\s\S]*?^END:\1\r?$/gm)) {
    try {
      const v = new ICAL.Component(ICAL.parse(block.split(/\r?\n/).filter(l => /^(?:[ \t]|[\w-]+[;:])/.test(l)).join('\r\n')) as unknown[]);
      if (name === 'VEVENT') { events.push({ v, uid: String(v.getFirstPropertyValue('uid') ?? '') }); continue; }
      const id = String(v.getFirstPropertyValue('tzid'));
      ICAL.TimezoneService.register(new ICAL.Timezone(v), id);
      zones.add(id);
    } catch { if (name === 'VEVENT') broken++; }
  }
  for (const [, quoted, plain] of text.matchAll(/;TZID=(?:"([^"\r\n]+)"|([^:;\r\n]+))/g)) {
    const id = (quoted ?? plain)!;
    if (!zones.has(id)) try { zones.add(id); ICAL.TimezoneService.register(known(id), id); } catch { /* the computer's own */ }
  }
  const ms = (t: ICAL.Time) => t.toJSDate().getTime();
  // The times of a repeating one that have a line of their own, by the time each had before: listed by that line alone, whatever
  // became of it. onwards: those that move all the times after them too
  const moved = new Map<string, { times: Set<number>; onwards: ICAL.Component[] }>();
  for (const { v, uid } of events) {
    const id = v.getFirstProperty('recurrence-id');
    if (!id) continue;
    const m = moved.get(uid) ?? { times: new Set(), onwards: [] };
    moved.set(uid, m);
    try { m.times.add(ms(id.getFirstValue() as unknown as ICAL.Time)); if (id.getParameter('range') && !Number.isNaN(ms(new ICAL.Event(v).startDate))) m.onwards.push(v); } catch { /* counted below */ }
  }
  const all = (v: ICAL.Component, name: string) => v.getAllProperties(name).map(p => String(p.getFirstValue() ?? '')), str = (v: ICAL.Component, name: string) => all(v, name)[0] ?? '';
  // time: which of a repeating one's times it is, by the time it had before any move; '' of a single one
  function add(v: ICAL.Component, uid: string, time: string, startDate: ICAL.Time, endDate: ICAL.Time) {
    const start = ms(startDate), end = ms(endDate);
    if (Number.isNaN(start) || Number.isNaN(end)) throw new Error('no time');
    if (start >= to || (end <= from && start < from)) return;
    const mine = v.getAllProperties('attendee').find(a => [String(a.getFirstValue()).replace(/^mailto:/i, ''), a.getParameter('email')].some(x => typeof x === 'string' && plainAddress(x, gmail) === me));
    let id = `${of}:${uid}:${time}`;
    if ((found.get(id)?.start ?? start) !== start) id += `:${start}`; // two with one id, or with none
    found.set(id, { id, changeKey: '', subject: oneLine(str(v, 'summary')), start, end, place: oneLine(str(v, 'location')), cancelled: /^cancelled$/i.test(str(v, 'status')),
      response: /^declined$/i.test(String(mine?.getParameter('partstat'))) ? 'Decline' : '', allDay: startDate.isDate, link: linkIn(LINKED.flatMap(name => all(v, name)).join('\n')) });
  }
  for (const { v, uid } of events) {
    try {
      const own = v.hasProperty('recurrence-id'), m = own ? undefined : moved.get(uid), e = new ICAL.Event(v, { exceptions: m?.onwards ?? [] });
      if (!e.startDate) throw new Error('no time');
      if (own || !e.isRecurring()) { add(v, uid, own ? String(ms(e.recurrenceId)) : '', e.startDate, e.endDate); continue; }
      const rules = v.getAllProperties('rrule').map(p => (p.getFirstValue() as unknown as ICAL.Recur).toJSON() as Record<string, unknown>), start = ms(e.startDate);
      if ((!rules.length || rules.some(never)) && !m?.times.has(start)) add(v, uid, String(start), e.startDate, e.endDate); // the library forgets it beside an RDATE
      if (rules.some(never)) continue;
      // The times long before are passed by their date alone, the zone's sum takes longer
      const since = new Date(from - (ms(e.endDate) - start) - 2 * DAY), until = new Date(to + 2 * DAY);
      const dayNo = (d: Date) => d.getFullYear() * 10_000 + (d.getMonth() + 1) * 100 + d.getDate(), first = dayNo(since), last = dayNo(until);
      const times = e.iterator();
      for (let t = times.next(); t; t = times.next()) {
        const d = t.year * 10_000 + t.month * 100 + t.day;
        if (d < first) continue;
        if (d > last) break;
        const time = ms(t);
        if (m?.times.has(time)) continue;
        const o = e.getOccurrenceDetails(t);
        add(o.item.component, uid, String(time), o.startDate, o.endDate);
      }
    } catch { broken++; }
  }
  return { meetings: [...found.values()], broken };
}
