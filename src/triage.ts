// "AI marks what needs no answer" (watcher.ts triage): the request about one message, the verdict in the AI's answer, whether
// Teams' local data has the card's message, the verdict onto its card, the marks taken off when it is switched off, and the
// count the settings show. Pure but for teams.plain: the tests load it.
import { plain, type Message } from './teams';
import type { Draft, Msg } from './shared/drafts';
import type { Trial } from './shared/ipc';
import { fenced, FENCED, chatLine } from './cite';

export const triageRequest = (title: string, lines: string[]) => ({
  system: 'Sort the newest message of a work chat the user received; "Me" is the user. Answer with one word: "reply" if it asks or waits for '
    + 'something from the user (a question, a request, a decision, a deadline), "fyi" if it only informs, "skip" if it needs nothing (thanks, ok, '
    + `an emoji, small talk). When unsure, "reply". ${FENCED}`,
  prompt: fenced([chatLine(title), 'The latest messages, the newest last:', ...lines].join('\n')),
});
// the first of the three words; none: no verdict (no mark, not counted)
export const verdict = (out: string) => /\b(reply|fyi|skip)\b/i.exec(out)?.[1]?.toLowerCase() as 'reply' | 'fyi' | 'skip' | undefined;
// The local data's newest message is the card's: the other side's, and it begins as the card's does (Teams' «…» cut aside, as
// drafts.ts wholeMsgs matches). Else the local data lags behind the list, or the card is only an emoji: its own text is sorted.
export function sameNewest(local: Message[], card: Msg) {
  const x = local.at(-1), head = plain(card.text.length >= 50 && card.text.endsWith('…') ? card.text.slice(0, -1) : card.text);
  return !!x && !!head && !x.mine && plain(x.text).startsWith(head);
}
// The verdict onto its card, unless a newer message joined it meanwhile (dropped, the card untouched): fyi and skip are the
// mark, and no "still waiting" reminder comes for it; reply is only counted
// on: the switch now — a verdict that comes after it went off marks nothing (unmark ran already)
// A card the user types a reply in (kept) gets none: the mark would move it under their hands (2026-12-16)
export function settle(d: Pick<Draft, 'last' | 'triage' | 'reminded' | 'kept'>, last: string, kind: 'reply' | 'fyi' | 'skip', day: string, on: boolean) {
  if (!on || d.last !== last || d.kept) return false;
  d.triage = { day, answer: kind === 'reply' };
  if (kind !== 'reply') d.reminded = true;
  return true;
}
// Switched off: the cards still waiting lose the mark, and their reminder counts from now (as after the quiet hours); handled
// cards keep theirs for the count. true when one changed.
export function unmark(drafts: Pick<Draft, 'status' | 'triage' | 'reminded' | 'at'>[], now: number) {
  let changed = false;
  for (const d of drafts) if (d.status === 'pending' && d.triage?.answer === false) { delete d.triage; d.reminded = false; d.at = now; changed = true; }
  return changed;
}
// The line under the setting, from the cards kept a week (base.ts): the last day before today with sorted cards (today, until
// there is one) — how many it sorted, how many it marked, and how many of those the user answered anyway (in Teams, or sent here)
export function trial(drafts: Pick<Draft, 'triage' | 'status'>[], today: string): Trial | null {
  const sorted = drafts.filter(d => d.triage);
  const days = [...new Set(sorted.map(d => d.triage!.day))].sort((a, b) => Date.parse(b) - Date.parse(a));
  const day = days.find(d => d !== today) ?? days[0];
  if (!day) return null;
  const on = sorted.filter(d => d.triage!.day === day), marked = on.filter(d => !d.triage!.answer);
  return { day, judged: on.length, marked: marked.length, answered: marked.filter(d => d.status === 'answered' || d.status === 'sent').length };
}
