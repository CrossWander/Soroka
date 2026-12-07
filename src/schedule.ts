// The status schedule's arithmetic (settings statusWindows; presence.ts sets the status): which window piece is in force
// now, and whether Teams' own label shows a status Teams set by itself; and until when Soroka is quiet, for the tray. Type
// imports only: the tests and the main process share it.
import type { StatusCategory, StatusWindow } from './shared/settings';
export type { StatusCategory } from './shared/settings';

// A window's days are calendar days: its times apply inside each ticked day. One past midnight (18:00–09:00) is the day's
// morning, from midnight to its end, and its evening, from its start to midnight (Teams' "Today"); equal times, the whole
// day. The key tells one piece from another, so each is set once; it names the window by its times and status, not its
// place in the list, so a window removed above it does not set it again.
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
  if (!status || !from || !to || !days.includes(now.getDay())) return null;
  const t = hhmm(now), today = atTime(now, '00:00'), tomorrow = atTime(now, '00:00', 1);
  const span = (start: Date, end: Date): Piece => ({ status, start, end, key: `${from}-${to} ${status}|${day(start)} ${hhmm(start)}` });
  if (from === to) return span(today, tomorrow);
  if (from < to) return t >= from && t < to ? span(atTime(now, from), atTime(now, to)) : null;
  return t < to ? span(today, atTime(now, to)) : t >= from ? span(atTime(now, from), tomorrow) : null;
}

// the first window in force, where windows overlap
export const statusWindow = (windows: readonly StatusWindow[], now: Date): Piece | null => {
  for (const w of windows) { const p = piece(w, now); if (p) return p; }
  return null;
};

// The end as Teams takes it: Teams keeps a status until a half-hour slot of today or "Today" (midnight); the nearest one,
// ties up (09:01 → 09:00, 14:15 → 14:30, 23:50 → midnight)
export const slotEnd = (end: Date): Date =>
  new Date(end.getFullYear(), end.getMonth(), end.getDate(), 0, Math.round((end.getHours() * 60 + end.getMinutes()) / 30) * 30);

// Whether the schedule may set this piece now, by the computer's clock however late: not yet set; not under the user's
// hands (Teams' window hidden, or not focused with the computer left); a minute or more before its end as Teams takes it
// (a job that waited in the queue; an end whose half hour is past). Asked before the queue and again in it.
export const due = (p: Piece, now: number, done: readonly string[], hands: { idle: boolean; inUse: boolean; focused: boolean }) =>
  !done.includes(p.key) && now < slotEnd(p.end).getTime() - 60_000 && (!hands.inUse || (!hands.focused && hands.idle));
// Soroka keeps the user available (presence.ts) except inside a piece it has set or given up on: then the status set, or
// Teams' own Away if setting failed, rather than a fake Available; to the end Teams took (slotEnd), then Teams' own status again
export const holdNudge = (p: Piece | null, done: readonly string[], now: number) =>
  !!p && done.includes(p.key) && now < slotEnd(p.end).getTime();

// ponytail: Available or Away, the statuses Teams sets by itself, by the last words of its avatar label in a ru/uk/en Teams
// ("Ваш профиль, состояние Доступен "); another UI language never reads as one, so the schedule waits. "Недоступен" is not.
// the status part of that label, for the log: what comes before its last comma (a profile, a name) stays out
export const statusWord = (label: string): string => label.split(',').at(-1)!.trim();
export const autoStatus = (label: string): boolean => /(?:^|[\s,])(доступен|доступний|available|нет на месте|немає на місці|away)$/i.test(label.trim());
