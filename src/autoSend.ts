// The user's leave for an agent to write into a one-on-one by itself until the day ends: given on the agent's card in
// «Відповіді» («Надіслати й дозволити до кінця дня», drafts.ts sendDraft) and nowhere else, never by the agent's own word. Per chat and per
// agent, by its project's whole folder (agent; another folder may have its name; tb.mts is itself), 10 messages a rolling hour a chat: a looping agent goes back to cards. Group chats and
// channels never: what the others write there could steer the agent (the user's pick, 2026-12-16). Node only: vitest loads it.
import type { AutoSend } from './shared/drafts';

const endOfDay = (now: number) => new Date(now).setHours(24, 0, 0, 0);
const same = (a: AutoSend, chatId: string, agent: string) => a.chatId === chatId && a.agent === agent;
export const live = (list: AutoSend[], now: number) => list.filter(a => a.until > now);
export const allowedFor = (list: AutoSend[], chatId: string, agent: string, now: number) => live(list, now).find(a => same(a, chatId, agent));
export const allow = (list: AutoSend[], a: Pick<AutoSend, 'chatId' | 'title' | 'project' | 'agent'>, now: number): AutoSend[] =>
  [...live(list, now).filter(x => !same(x, a.chatId, a.agent)), { ...a, until: endOfDay(now), sent: [] }];
export const revoke = (list: AutoSend[], chatId: string, project: string) => list.filter(a => a.chatId !== chatId || a.project !== project); // as it is named to the user: every folder of that name
// a slot of the hour, taken before the send
export function takeSlot(a: Pick<AutoSend, 'sent'>, now: number, most = 10) {
  a.sent = a.sent.filter(t => now - t < 3_600_000);
  if (a.sent.length >= most) return false;
  a.sent.push(now);
  return true;
}
