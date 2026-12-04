// The status schedule's arithmetic (settings: lunch*, offWork*; presence.ts sets the status): which window piece is in force
// now, and whether Teams' own label shows a status Teams set by itself. No imports: the tests and the main process share it.

// Teams' status categories Soroka may set, as its Duration panel names them
export type StatusCategory = 'BeRightBack' | 'Away' | 'Offline';
// A window crossing midnight is two pieces: to midnight (Teams' "Today"), and from midnight to its end. The key tells
// one piece from another, so each is set once.
export type Piece = { name: 'lunch' | 'offWork'; status: StatusCategory; start: Date; end: Date; key: string };
type Times = { lunchFrom: string; lunchTo: string; lunchStatus: string; offWorkFrom: string; offWorkTo: string; offWorkStatus: string };

// HH:MM strings; empty or equal ends: off
export const inRange = (a: string, b: string, now: string): boolean =>
  !!a && !!b && a !== b && (a < b ? now >= a && now < b : now >= a || now < b);

const hhmm = (d: Date) => d.toTimeString().slice(0, 5);
const day = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const atTime = (d: Date, t: string) => { const [h, m] = t.split(':').map(Number); return new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m); };
const nextMidnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);

function piece(name: Piece['name'], from: string, to: string, status: string, now: Date): Piece | null {
  if (!status || !inRange(from, to, hhmm(now))) return null;
  const crossing = from > to, beforeMidnight = hhmm(now) >= from;
  const start = crossing && !beforeMidnight ? atTime(now, '00:00') : atTime(now, from);
  const end = crossing && beforeMidnight ? nextMidnight(now) : atTime(now, to);
  return { name, status: status as StatusCategory, start, end, key: `${name}|${day(start)} ${hhmm(start)}` };
}

// lunch first, where the two overlap
export const statusWindow = (s: Times, now: Date): Piece | null =>
  piece('lunch', s.lunchFrom, s.lunchTo, s.lunchStatus, now) ?? piece('offWork', s.offWorkFrom, s.offWorkTo, s.offWorkStatus, now);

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
export const autoStatus = (label: string): boolean => /(?:^|[\s,])(доступен|доступний|available|нет на месте|немає на місці|away)$/i.test(label.trim());
