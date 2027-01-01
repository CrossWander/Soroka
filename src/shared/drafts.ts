// The cards in "Replies" and the summaries: what the main process keeps (state.json) and the panel's pages show. Types only:
// tsc compiles it for the main process, the pages import it as types.

// kind, what the card is for: incoming — a message to the user; fyi — a group's message that only "Every message in group
// chats" brought (no AI reply unasked, no reminder); request — made by "Suggest reply" or a Claude session on any chat;
// improve — "Improve my text": `last` is the user's own unsent text from the compose box, and sending replaces it; nudge — a
// reminder about the user's own question nobody answered (`last`), closed when an answer comes. A new message in the chat
// makes any but improve an incoming card.
// remindAt: snoozed until then; reminded: the "still waiting for your answer" reminder went out; answered: the user replied
// in Teams itself; read: read it there
// urgent: an @mention or a keyword hit, never sorted; triage: "AI marks…" sorted it on that day (toDateString), answer false:
// it waits for nothing from the user (the mark)
// hushed: came in quiet hours, announced when they end; preview: the chat's last message when a card made by request was
// first seen in the list (a new one of the user's own closes the card)
// kept: `text` is the user's own, typed in a card or in "Replies" (draft:keep): it stays over the chat's next message and goes
// without the AI label
export type Draft = { chatId: string; title: string; note: string; last: string; text: string; variants?: string[]; busy?: boolean; error?: string;
  context?: string[]; kind: 'incoming' | 'fyi' | 'request' | 'improve' | 'nudge'; status: 'pending' | 'sent' | 'rejected' | 'answered' | 'read'; at: number;
  remindAt?: number; reminded?: boolean; urgent?: boolean; triage?: { day: string; answer: boolean }; hushed?: boolean; preview?: string; msgs?: Msg[]; kept?: boolean;
  from?: 'ai'; project?: string; direct?: boolean; back?: boolean; failed?: boolean; ready?: number; opened?: boolean; ask?: Asked; post?: string;
  since?: number; later?: Later[]; sentAt?: number; agentReply?: AgentReply; files?: SendFile[]; to?: string; alike?: string; quote?: Quote; agent?: string; take?: Take };
// from: an AI session's draft (POST /draft), project: whose (tb.mts: «Claude»), direct: into a one-on-one (its card may give the
// agent leave to write there by itself today: src/autoSend.ts); post: a reply into this channel post's thread (chatId: the channel;
// src/channelPost.ts), from an agent the post was handed to; back: came back by a reminder (its snooze ended, or "still no answer");
// to: on an agent's card, where it goes: the chat's kind and whole title, or the post's channel, the agent's own note beside it; alike: which chat it is,
// when others are titled so or alike (api.ts findOne); agent: whose it is for the leave (src/autoSend.ts)
// take: no agent wrote it, Soroka looked into the code for it itself (src/takeLook.ts): what it says of that look
// failed: its send failed; ready: when a result the user asked for (variants, improved text) came, or failed (src/badge.ts)
// opened: the app opened its chat for it (drafts mode, read on screen): the chat read then says nothing of the user
// msgs: the messages of an incoming card, as they came one by one (the chat list's preview, or the opened chat's text in
// drafts mode); who: their author in a group; me: the message the card came for in a group (the mention, the keyword)
// from: the author's id there, for «Не в ШІ» (src/filters.ts): a new name does not take one off the list; never given to an AI, here and in Later
export type Msg = { who?: string; from?: string; text: string; time: string; me?: boolean };
// sentAt: when an agent's card was sent; agentReply: a new message's card in a chat where an agent's message went (a question
// or a reply, within 3 days before it: src/askAnswers.ts agentReplyTo) — its project, its send, whether it asked
export type AgentReply = { project: string; at: number; question: boolean };
// files: what an agent's reply takes along (src/agentFiles.ts), as the user was shown it: size, at: its time of change; another by the send, it is
// shown anew instead
export type SendFile = { path: string; size: number; at: number };
// quote: the message an agent's reply quotes (src/quotes.ts), over its text on the card, where the user can take it off. id: Teams' id of it, its time in
// ms; from: its author's id there; text: its first words
export type Quote = { id: string; from: string; who: string; text: string; mine?: true };
// What the card of an answer Soroka prepared says over it, for the user alone, never sent. files: what the answer rests on, branch: theirs; pictures: how many of
// the question's it was not given; marked: when «Взяв у роботу» was written there; unmarked: it could not be, or Teams did not say; others: who answered already, adds: there is something to add to that;
// why: with no answer (text ''), why none is given; with one, why it waits for the user where Soroka answers by itself
export type Take = { files: string[]; branch: string; pictures?: number; marked?: number; unmarked?: 'no' | 'unsure'; adds?: true; others?: { who: string; at: number }[]; why?: TakeWhy };
export type TakeWhy = 'none' | 'answered' | 'password' | 'failed' | 'files' | 'promise' | 'people' | 'code' | 'other' | 'written' | 'command' | 'restart' | 'late' | 'link';
// since: when the agent got the chat or the post (a hand-off, a read through the local API), later: what was written there after
// it, newest last, 10 at most — on the agent's card, and Send looks again before it goes (src/later.ts); at: Teams' time in ms
export type Later = { who: string; from?: string; text: string; at: number; mine?: boolean };
// an agent's leave to write into a one-on-one by itself until `until` (src/autoSend.ts); agent: whose, by its project's folder; sent: its messages' times this hour
export type AutoSend = { chatId: string; title: string; project: string; agent: string; until: number; sent: number[] };
// ask: a question an agent asks a colleague through Soroka (MCP ask_colleague): from which project, the question as asked, when;
// sent: when the user sent the card; seen: the chat's list entry at the last read on screen; answers: found so far, kept
// so a later message in the chat or a restart does not lose them (src/asks.ts)
// carded: the reactions to it the user got a card for (asks.ts watchReactions)
export type Asked = { project: string; question: string; at: number; sent?: number; seen?: string; answers?: Answer[]; carded?: string[] };
// A colleague's message after the question: its Teams id, its author; hidden: the author is on the «Не в ШІ» list, no text;
// reaction: a reaction to the question instead, its emoji
export type Answer = { id: string; who: string; text: string; hidden?: boolean; reaction?: string };

// marks: for one chat, what its messages carry for a look into code ("Look into it in the agent" stands out then);
// resume: the Claude Code session a code question ran, which «Продовжити в Claude» opens; refs: the messages its points come from
// found: an answer over all the chats (src/askAll.ts): the talks found and how many of them the AI read, in how many chats and channels
// (none found: how many were searched), the words, the days when the question named them, how many could not be read
// posts: of a channel (src/channelSummary.ts), how many of its period's posts the summary is made from, and how many early replies of long threads were left out; count: their messages
export type Summary = { text: string; count: number; from: string; marks?: string[]; resume?: string; refs?: Ref[]; found?: Found; posts?: { read: number; of: number; cut: number } };
export type Found = { talks: number; read: number; chats: number; channels: number; words: string; days?: number; skipped: number };
// A message a point of a summary comes from (src/cite.ts). at: where in the text its link stands, after the point's full stop; chat, mid:
// the message in Teams, its id being its time (ms); who: its author, '' the user, none where the line names them itself (without AI);
// post: the channel post whose thread it is in (chat: the channel); wait: an open question's, how many days it waits since that message
export type Ref = { at: number; chat: string; mid: string; who?: string; post?: string; wait?: number };
// A decision of a summary, kept (src/decisions.ts). refs: its messages, as Ref's; at: the latest one's time; by: the later decision that changed
// it; gone: the user took it out: its words' prints, no words are kept
export type Decision = { id: string; chat: string; title: string; text: string; refs: Omit<Ref, 'at' | 'wait'>[]; at: number; by?: string; gone?: string[] };
// The questions asked about a chat in Soroka, and the AI's answers
export type Talk = { q: string; a: string; refs?: Ref[]; found?: Found };

// A card as the panel gets it (drafts:get): with its number, without the transcript, which stays in the main process;
// sending: it is going out now, the panel locks it; here: a toast led to it, the panel brings it into view; took: what its take says, in words (none is saved)
export type Card = Omit<Draft, 'context'> & { n: string; sending?: boolean; here?: boolean; took?: string[] };
// The mark on ▤ and on the "Replies" tab (src/badge.ts): red with the count, or a dot
export type Badge = { red: number; dot: boolean };
// A chat to pick in the summary tab (chats:list), the channels after them (type 'channel'); open: the one open in Teams now
export type ChatItem = { id: string; title: string; type: string; open?: boolean };
// What the summary tab asks for besides the chat and the period: the ticked chats, a question, without AI, the talk so far;
// code: «дивитись код» ticked — Claude Code answers with the project's code; channel: what is picked is one
export type SummaryAsk = { chats?: { id: string; title: string }[]; question?: string; plain?: boolean; history?: Talk[]; code?: boolean; channel?: boolean };
// What the summary tab opens with (summary:preset): the chat, a result made already, or a card's question with its talk;
// resume: a code answer's session, for «Продовжити в Claude»; title: the chat's name, for one not in chats:list; at: when the result was made
export type Preset = { chatId?: string; title?: string; result?: Summary & { at?: number }; period?: string; history?: Talk[]; resume?: string };
// An issue key's name and status from Jira as the user, or that Jira asks for a sign-in; null: no address, no such issue
export type JiraIssue = { summary: string; status: string } | { login: true } | null;
// One thing in the nest (summary:nest): an issue, a file or a link of the last days. label: the issue key, the file's name, the
// link's words or address; url '' for a key seen only in text; n: messages that had it; chat, at, author, mine: of the newest
export type NestItem = { kind: 'task' | 'file' | 'link'; label: string; url: string; n: number; chat: string; at: number; author: string; mine: boolean };
