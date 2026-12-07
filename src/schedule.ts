// The status schedule's arithmetic (settings statusWindows; presence.ts sets the status): which window piece is in force
// now, and whether Teams' own label shows a status Teams set by itself; and until when Soroka is quiet, for the tray. Type
// imports only: the tests and the main process share it.
import type { StatusCategory, StatusWindow } from './shared/settings';
export type { StatusCategory } from './shared/settings';

// A window belongs to the weekday it starts on. One crossing midnight is two pieces: to midnight (Teams' "Today"), and
// from midnight to its end. The key tells one piece from another, so each is set once; it names the window by its times
// and status, not its place in the list, so a window removed above it does not set it again.
export type Piece = { status: StatusCategory; start: Date; end: Date; key: string };

// HH:MM strings; empty or equal ends: off (the quiet hours)
export const inRange = (a: string, b: string, now: string): boolean =>
  !!a && !!b && a !== b && (a < b ? now >= a && now < b : now >= a || now < b);

export const hhmm = (d: Date) => d.toTimeString().slice(0, 5);
const day = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const atTime = (d: Date, t: string, plusDays = 0) => { const [h, m] = t.split(':').map(Number); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + plusDays, h, m); };

// Until when Soroka is quiet, for the tray: the tray's hour (until, ms; it runs while until > now) and the quiet hours
// from–to (as inRange; once past `to` they end tomorrow); the later end when both run, null when neither. Teams' "Do not
// disturb" is not here: it has no end.
export function quietState(now: Date, until: number, from: string, to: string): { till: Date | null; hour: boolean } {
  const t = hhmm(now), hour = until > now.getTime();
  const ends = [...(hour ? [until] : []), ...(inRange(from, to, t) ? [atTime(now, to, t >= to ? 1 : 0).getTime()] : [])];
  return { till: ends.length ? new Date(Math.max(...ends)) : null, hour };
}

function piece({ days, from, to, status }: StatusWindow, now: Date): Piece | null {
  if (!status || !from || !to) return null;
  const t = hhmm(now), allDay = from === to, crossing = from > to || (allDay && from !== '00:00'); // 00:00–00:00: the calendar day
  const startDay = t >= from && (crossing || allDay || t < to) ? atTime(now, '00:00')
    : crossing && t < to ? atTime(now, '00:00', -1) : null; // past midnight: the window began yesterday
  if (!startDay || !days.includes(startDay.getDay())) return null;
  const start = atTime(startDay, from), end = atTime(startDay, to, crossing || allDay ? 1 : 0);
  // the piece of today: from today's midnight at the earliest, to the next one at the latest
  const today = atTime(now, '00:00'), tomorrow = atTime(now, '00:00', 1);
  const pStart = start < today ? today : start, pEnd = end > tomorrow ? tomorrow : end;
  return { status, start: pStart, end: pEnd, key: `${from}-${to} ${status}|${day(pStart)} ${hhmm(pStart)}` };
}

// the first window in force, where windows overlap
export const statusWindow = (windows: readonly StatusWindow[], now: Date): Piece | null => {
  for (const w of windows) { const p = piece(w, now); if (p) return p; }
  return null;
};

// Whether the schedule may set this piece now: not yet set; at its start, or later once the computer is left (switched on at
// 08:40 inside 19:00–09:00, the user is at it: no Offline); not under the user's hands (Teams' window hidden, or not focused
// with the computer left); before its end (a job that waited in the queue). Asked before the queue and again in it.
export const due = (p: Piece, now: number, done: readonly string[], hands: { idle: boolean; inUse: boolean; focused: boolean }) =>
  !done.includes(p.key) && now < p.end.getTime() && (now - p.start.getTime() <= 30 * 60_000 || hands.idle)
  && (!hands.inUse || (!hands.focused && hands.idle));
// Soroka keeps the user available (presence.ts) except inside a piece it has set or given up on: then the status set, or
// Teams' own Away if setting failed, rather than a fake Available
export const holdNudge = (p: Piece | null, done: readonly string[]) => !!p && done.includes(p.key);

// ponytail: Available or Away, the statuses Teams sets by itself, by the last words of its avatar label in a ru/uk/en Teams
// ("Ваш профиль, состояние Доступен "); another UI language never reads as one, so the schedule waits. "Недоступен" is not.
// the status part of that label, for the log: what comes before its last comma (a profile, a name) stays out
export const statusWord = (label: string): string => label.split(',').at(-1)!.trim();
export const autoStatus = (label: string): boolean => /(?:^|[\s,])(доступен|доступний|available|нет на месте|немає на місці|away)$/i.test(label.trim());
