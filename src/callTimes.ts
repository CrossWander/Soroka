// A call's times and name (calls.ts keeps them in state.calls; api.ts GET /calls gives a day of them). Pure: no Electron, no state.
import type { StoreMeeting, StoreCallEvent } from './storePage';
// epoch ms; title: the call's name (callName), '' when none; card: named on Soroka's ring card, not by Teams' page title
export type CallRecord = { start: number; end: number; title: string; card?: boolean };
const pad = (n: number) => String(n).padStart(2, '0');
const hm = (at: number) => new Date(at).toTimeString().slice(0, 5);
export const dayOf = (at: number) => { const d = new Date(at); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
// the calls that started on a day of the computer's calendar
export const callsOn = (calls: readonly CallRecord[], day: string) => calls.filter(c => dayOf(c.start) === day)
  .map(c => ({ start: hm(c.start), end: hm(c.end), minutes: Math.round((c.end - c.start) / 60_000), title: c.title }));
// as the call page's title names it: Teams' unread count, its Chat app before the name («Чат | Echo», 2026-12-16), its join
// screen's (2026-12-29; seen in Russian only: once joined the name stands alone) and its own name off; Teams' name alone names no call
export const callName = (title: string) => {
  const name = title.replace(/^\(\d+\)\s*/, '').replace(/^(Чат|Chat|Присоединение к собранию)\s*\|\s*/i, '').replace(/\s*\|\s*Microsoft Teams\s*$/i, '');
  return /^Microsoft Teams$/i.test(name) ? '' : name;
};

// ---------- a Teams meeting series on a day (calls.ts meeting card) ----------
// A meeting chat's series as storePage picks it (StoreChat.meeting, seen 2026-12-05). Weekly series only, the user's are
// all such ("Mon–Fri", "every two weeks on Tuesday"). Its time is the first start's local clock time, which holds across
// summer time; the organizer's time zone is taken to be the computer's.
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const dayNo = (d: Date) => Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000); // calendar days, no DST step
export function meetingOn(m: StoreMeeting, day: Date): { start: number; end: number } | null {
  const first = new Date(Date.parse(m.startTime ?? ''));
  if (m.isCancelled || m.eventType !== 'RecurringMaster' || m.patternType !== 'Weekly' || !m.days?.includes(WEEKDAYS[day.getDay()])
    || Number.isNaN(first.getTime()) || dayNo(day) < dayNo(first)) return null;
  if (m.endDate && dayOf(day.getTime()) > m.endDate.slice(0, 10)) return null; // past its last day, by the date Teams writes (its time may be 00:00 UTC)
  const weeks = (dayNo(day) - day.getDay() - (dayNo(first) - first.getDay())) / 7; // Sunday to Sunday
  if (weeks % Math.max(1, m.interval ?? 1)) return null;
  const start = new Date(day.getFullYear(), day.getMonth(), day.getDate(), first.getHours(), first.getMinutes()).getTime();
  return { start, end: start + Math.max(0, (Date.parse(m.endTime ?? '') || 0) - first.getTime()) };
}
// The user goes to this series: a call window of theirs opened from 10 minutes before one of its occurrences to its end, in
// the last 28 days (state.calls); a call named on the card only if it is this meeting's (one name holds the other), so a
// one-on-one taken at 09:25 is not the daily meeting. Teams' page title may still name a chat read before the call ("Чат |
// POS team", 2026-12-09): such a call counts by its time alone.
export function joinedLately(m: StoreMeeting, title: string, calls: readonly CallRecord[], now: number) {
  const ours = (c: CallRecord) => !c.card || c.title.includes(title) || title.includes(c.title);
  for (let i = 1; i <= 28; i++) {
    const d = new Date(now); d.setDate(d.getDate() - i);
    const o = meetingOn(m, d);
    if (o && calls.some(c => ours(c) && c.start >= o.start - 10 * 60_000 && c.start <= o.end)) return true;
  }
  return false;
}
// A meeting's call going on: when it started, if the last of its events in the meeting chat (oldest first) is a start
export const callStarted = (events: readonly StoreCallEvent[]) => { const e = events.at(-1); return e && !e.ended ? e.at : undefined; };
// The meeting card (calls.ts meetingLook) only for a started meeting the user is not in: none once a call of theirs closed
// after its start (they joined before the card and left early, or Teams' end of the meeting came late). A call begun more than
// a minute before the start is another one (a one-on-one across it: the card never came, 2026-12-16); the first one in opens
// its join screen a moment before. callEnded, callBegan: the user's last call, 0 none.
export const meetingCardDue = (started: number | undefined, callEnded: number, callBegan: number) =>
  started !== undefined && (callEnded < started || callBegan < started - 60_000);
// A key's presses from its events: the first is one; an event within gap ms of the one before (a press, or a held key's
// repeat) is none, and pushes the gap on.
export function keyGate(gap: number): (at: number) => boolean {
  let last = -Infinity;
  return at => { const press = at - last > gap; last = at; return press; };
}
