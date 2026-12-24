// The mail's calendar as its page gets it (src/calendar.ts), and what both sides must count alike: the days of a month's grid
// and which day a meeting is on.
export type Meeting = { id: string; title: string; place: string; start: number; end: number; allDay: boolean; join: boolean; box?: string }; // join: its link is known; box: whose it is, when there are several calendars
// read: when each day of the grid (monthDays) was read, 0 never: a long meeting of a day read may be on one that was not;
// failed: why the last try gave none, as a text's key
export type Month = { meetings: Meeting[]; read: number[]; reading: boolean; failed: '' | 'mail.refused' | 'mail.linkGone' | 'mail.notRead' | 'mail.linkNotRead' };

export const SOON = 15 * 60_000; // before its start: the reminder's card, and Join in the calendar
// Each day's start, whole weeks from a Monday; month 0–11. By the clock: a day may have 23 or 25 hours
export function monthDays(year: number, month: number) {
  const before = (new Date(year, month, 1).getDay() + 6) % 7, days = new Date(year, month + 1, 0).getDate();
  return Array.from({ length: Math.ceil((before + days) / 7) * 7 }, (_, i) => new Date(year, month, 1 - before + i).getTime());
}
export const dayAfter = (day: number) => { const d = new Date(day); return d.setDate(d.getDate() + 1); };
export const within = (m: { start: number; end: number }, from: number, until: number) => m.start < until && (m.end > from || m.start >= from);
// One past midnight or of several days is on each of them; day: its start
export const onDay = (m: { start: number; end: number }, day: number) => within(m, day, dayAfter(day));
