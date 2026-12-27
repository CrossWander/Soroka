// The user's leave for an agent to write into a one-on-one by itself until the day ends: given on the agent's card in
// «Відповіді» («Надіслати й дозволити до кінця дня», drafts.ts sendDraft) or with the checkbox of Soroka's question in the agent's
// session (api.ts sendQuestion), never by the agent's own word. Per chat and per agent
// (its project; tb.mts is «Claude»), 10 messages a rolling hour a chat: a looping agent goes back to cards. Group chats and
// channels never: what the others write there could steer the agent (the user's pick, 2026-12-16). Node only: vitest loads it.
import type { AutoSend } from './shared/drafts';

const endOfDay = (now: number) => new Date(now).setHours(24, 0, 0, 0);
const same = (a: AutoSend, chatId: string, project: string) => a.chatId === chatId && a.project === project;
export const live = (list: AutoSend[], now: number) => list.filter(a => a.until > now);
export const allowedFor = (list: AutoSend[], chatId: string, project: string, now: number) => live(list, now).find(a => same(a, chatId, project));
export const allow = (list: AutoSend[], a: Pick<AutoSend, 'chatId' | 'title' | 'project'>, now: number): AutoSend[] =>
  [...live(list, now).filter(x => !same(x, a.chatId, a.project)), { ...a, until: endOfDay(now), sent: [] }];
export const revoke = (list: AutoSend[], chatId: string, project: string) => list.filter(a => !same(a, chatId, project));
// a slot of the hour, taken before the send
export function takeSlot(a: Pick<AutoSend, 'sent'>, now: number) {
  a.sent = a.sent.filter(t => now - t < 3_600_000);
  if (a.sent.length >= 10) return false;
  a.sent.push(now);
  return true;
}
