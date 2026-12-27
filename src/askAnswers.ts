// An agent's question to a colleague (MCP ask_colleague) and the colleague's answers: what the API gives the agent, and the
// rules that find the answers in the chat. Node only: it loads in vitest; asks.ts reads the chat and keeps the card.
import type { AgentReply, Answer, Asked, Draft } from './shared/drafts';
import { withFiles } from './shared/files';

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
// The limit kept: a slot is taken before the send, so notes sent at the same time count each; a send that fails gives it back
export function noteGate() {
  let times: number[] = [];
  return {
    take(now: number) { const next = noteAllowed(times, now); if (next) times = next; return !!next; },
    giveBack(now: number) { const i = times.lastIndexOf(now); if (i >= 0) times.splice(i, 1); },
  };
}

// The colleague's messages after the question: not the user's, their Teams id (the server's time in ms) past the send less
// 5 s of clock drift — a message in the 5 s before the click is taken too. In a group every such message counts. A reaction
// on the question itself too (the user's ask, 2026-12-16), put after the same moment; who unnamed is `other` (a one-on-one's
// other person), else "(someone)". The question is the user's message nearest to the send, a minute off at most; one on their
// later message is no answer: a joke's 😆 was carded for three old questions, its 👍 read as a yes (2026-12-24). In time
// order, the last 20.
type Read = { id: string; author: string; mine: boolean; text: string; reactions?: { key: string; who: string; at: number }[] };
export function answersIn(msgs: Read[], sent: number, hidden: (who: string) => boolean, other = ''): Answer[] {
  const after = sent - 5000;
  const said = msgs.filter(m => !m.mine && Number(m.id) > after).map(m => ({ at: Number(m.id), id: m.id, who: m.author, text: m.text }));
  const off = (m: Read) => Math.abs(Number(m.id) - sent), [q] = msgs.filter(m => m.mine && off(m) < 60_000).sort((a, b) => off(a) - off(b));
  const reacted = (q?.reactions ?? []).filter(r => r.at > after)
    .map(r => { const e = emoji(r.key); return { at: r.at, id: `${q!.id}:${r.key}:${r.at}`, who: r.who || other || '(someone)', text: `${e} (reaction: ${agreed(e) ? 'a yes' : 'not a plain yes'})`, reaction: e }; });
  return [...said, ...reacted].sort((a, b) => a.at - b.at).slice(-20)
    .map(({ at: _, ...a }): Answer => (hidden(a.who) ? { id: a.id, who: a.who, text: '', hidden: true } : a));
}
// A reaction brings the user a card of its own (asks.ts watchReactions): it changes nothing in the chat list, so no chat card
// comes for it. Watched 3 days after the question went; each reaction carded once; the title says who, with what. 👍 and ❤️
// are a yes (the user, 2026-12-16): no card, the agent reads them so; any other the user should look at.
export const AGENT_WATCH_MS = 3 * 86_400_000; // an answer often comes the next day, the agent long gone (2026-12-21)
export const watched = (ask: Asked, now: number) => !!ask.sent && now - ask.sent <= AGENT_WATCH_MS;
// The agent's message a new one in the chat answers (its card says so; «↗ Агент» starts from it): the latest agent's card
// sent into this chat at or before the message (at: its time, ms), 3 days at most
export function agentReplyTo(drafts: Record<string, Pick<Draft, 'chatId' | 'status' | 'from' | 'project' | 'sentAt' | 'ask'>>, chatId: string, at: number): AgentReply | undefined {
  let best: AgentReply | undefined;
  for (const d of Object.values(drafts)) {
    const sent = d.sentAt ?? d.ask?.sent;
    if (d.chatId !== chatId || d.status !== 'sent' || d.from !== 'ai' || !sent || sent > at || at - sent > AGENT_WATCH_MS || (best && best.at >= sent)) continue;
    best = { project: d.project ?? '', at: sent, question: !!d.ask };
  }
  return best;
}
export const agreed = (e: string) => ['👍', '❤'].includes(e.replace(/[\u{1F3FB}-\u{1F3FF}️]/gu, '')); // any skin tone, either heart
export const newReactions = (found: Answer[], carded: string[]) => found.filter(a => a.reaction && !agreed(a.reaction) && !carded.includes(a.id));
export const reactionTitle = (list: Answer[]) => list.map(a => `${a.who} ${a.reaction}`).join(' · ');
// a reaction's kind as its emoji: Teams' names for its six, an emoji's code ("1f44d_thumbsup"), else the name itself
const NAMED: Record<string, string> = { like: '👍', heart: '❤️', laugh: '😆', surprised: '😮', sad: '😢', angry: '😡' };
export function emoji(key: string) {
  const code = /^([0-9a-f]{4,6}(?:-[0-9a-f]{4,6})*)_/i.exec(key)?.[1];
  return NAMED[key] ?? (code ? String.fromCodePoint(...code.split('-').map(h => parseInt(h, 16))) : key);
}

// The answers kept so far and those found now, by id: one that scrolled out of the read stays; the last 20, as found
export const mergeAnswers = (kept: Answer[], found: Answer[]) => [...kept, ...found.filter(f => !kept.some(k => k.id === f.id))].slice(-20);

// «Не в ШІ» decided as the answers are handed out, not only when found: a person, or the whole chat, put on the list since
export const hideAnswers = (answers: Answer[], hide: (who: string) => boolean) =>
  answers.map(a => (hide(a.who) ? { id: a.id, who: a.who, text: '', hidden: true } : a));

// Whether to read the chat at this look: once the question went; from Teams' local data at every look (cheap, no chat opened);
// on screen only when the chat's list entry (its time and preview) changed since the last read — reading on screen opens the
// chat, and right after the click the newest message is the question itself
export const readNow = (ask: Asked, entryKey: string, local: boolean) => !!ask.sent && (local || entryKey !== ask.seen);

// The question as the agent gets it; hide: who is on «Не в ШІ» now (the chat itself there: everyone)
export function questionView(n: string, d: Draft, now: number, inCall?: boolean, hide: (who: string) => boolean = () => false): Question {
  const ask = d.ask!, answers = hideAnswers(ask.answers ?? [], hide);
  const state = answers.length ? 'answered' : d.status === 'pending' ? 'unsent' : ask.sent ? 'sent' : 'rejected';
  return { n, chat: d.title, question: ask.question, state, fresh: now - ask.at < FRESH_MS, answers, ...(inCall ? { inCall } : {}) };
}

// A snoozed question back on time: a plain toast with the question, which opens «Відповіді» (watcher.ts announce) — no
// Reply, quick replies, ✨ or reactions: whatever went from there would go instead of the question. An agent's reply with files
// the same: a toast's Reply does not show them, and they would leave the computer unseen (review of 2026-12-27)
export const askToast = (d: Draft) => ({ title: d.note, message: d.ask?.question ?? withFiles(d.text, d.files), tone: 'accent' as const, long: true });

// A card that answers its chat — what a new message joins, what "Suggest a reply" fills: not «Improve my text», not an agent's question, nor its reply with files
export const replyCard = (d: Pick<Draft, 'kind' | 'ask' | 'files'>) => d.kind !== 'improve' && !d.ask && !d.files;
