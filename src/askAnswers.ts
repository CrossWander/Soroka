// An agent's question to a colleague (MCP ask_colleague) and the colleague's answers: what the API gives the agent, and the
// rules that find the answers in the chat. Node only: it loads in vitest; asks.ts reads the chat and keeps the card.
import type { Answer, Asked, Draft } from './shared/drafts';

// unsent: the card waits for the user's «Надіслати»; rejected: the user turned it down, or it went after a day untouched;
// sent: no answer yet; answered: one or more. fresh: younger than FRESH_MS, the agent may keep waiting. inCall: Soroka
// did not read the chat, the user is in a call (the chats page waits unloaded)
export type Question = { n: string; chat: string; question: string; state: 'unsent' | 'rejected' | 'sent' | 'answered'; fresh: boolean; answers: Answer[]; inCall?: boolean };
export const FRESH_MS = 600_000;

// The notes' limit, a rolling hour: the hour's times with this one added, or null when 20 went already
export function noteAllowed(times: number[], now: number): number[] | null {
  const hour = times.filter(t => now - t < 3_600_000);
  return hour.length >= 20 ? null : [...hour, now];
}

// The colleague's messages after the question: not the user's, their Teams id (the server's time in ms) past the send less
// 5 s of clock drift — a message in the 5 s before the click is taken too. In a group every such message counts. The last 20.
export function answersIn(msgs: { id: string; author: string; mine: boolean; text: string }[], sent: number, hidden: (who: string) => boolean): Answer[] {
  return msgs.filter(m => !m.mine && Number(m.id) > sent - 5000).slice(-20)
    .map(m => (hidden(m.author) ? { id: m.id, who: m.author, text: '', hidden: true } : { id: m.id, who: m.author, text: m.text }));
}

// The answers kept so far and those found now, by id: one that scrolled out of the read stays
export const mergeAnswers = (kept: Answer[], found: Answer[]) => [...kept, ...found.filter(f => !kept.some(k => k.id === f.id))];

// Whether to read the chat at this look: once the question went; from Teams' local data at every look (cheap, no chat opened);
// on screen only when the chat's list entry (its time and preview) changed since the last read — reading on screen opens the
// chat, and right after the click the newest message is the question itself
export const readNow = (ask: Asked, entryKey: string, local: boolean) => !!ask.sent && (local || entryKey !== ask.seen);

// The question as the agent gets it
export function questionView(n: string, d: Draft, now: number, inCall?: boolean): Question {
  const ask = d.ask!, answers = ask.answers ?? [];
  const state = answers.length ? 'answered' : d.status === 'pending' ? 'unsent' : ask.sent ? 'sent' : 'rejected';
  return { n, chat: d.title, question: ask.question, state, fresh: now - ask.at < FRESH_MS, answers, ...(inCall ? { inCall } : {}) };
}

// A card that answers its chat — what a new message joins, what "Suggest a reply" fills: not «Improve my text», not an agent's question
export const replyCard = (d: Pick<Draft, 'kind' | 'ask'>) => d.kind !== 'improve' && !d.ask;
