// The channels between the app's own pages and the main process: each one's arguments and result, each event's payload.
// Types only: the preload is sandboxed and cannot import at run time, so it keeps its literal lists, which tsc checks
// against these names both ways (Same). A result the page does not use is `unknown`.
import type { Settings, TakeChannel } from './settings';
import type { AutoSend, Badge, Card, ChatItem, Decision, JiraIssue, Msg, NestItem, Preset, SendFile, Summary, SummaryAsk, Talk } from './drafts';
import type { GuideState, MiniAct, MiniView, ReactInfo, RingView, ShareSource, SharingAct, SharingBox, SharingView, SignInState, StripState, ToastView, TrayAct, TrayView } from './windows';
import type { StatusPick } from './status';
import type { MotionMsg } from './motion';
import type { Month } from './calendar';
import type { MailBox, MailForm } from './mail';
import type { Notice } from './notices';
import type { QuickMsg, QuickState } from './quick';

export type Frame = { top: number; right: number }; // the window-top band: its height, and the width Windows' — ☐ ✕ take
// an AI program known to the app: found here or not, signed in or not (loggedIn undefined: the program cannot tell); tools: an
// AI of ai.SEALED that may have a tool on after all — it answers on a click only
export type AiInfo = { id: string; name: string; path?: string; version?: string; loggedIn?: boolean; plan?: string; expiresAt?: string;
  api?: boolean; error?: string; tools?: boolean; ready: boolean };
// "AI marks…"'s count under its setting (triage.ts trial): on day, judged sorted, marked of them, answered of the marked anyway
export type Trial = { day: string; judged: number; marked: number; answered: number };
// agent: one the cards' «↗ Агент» goes to (agentuse pickAgent), for the summary tab's; takes: the looks Soroka began by itself today, by the channel's or the chat's id, itself: there is a chat where it writes by itself (takes.ts)
export type Status = { teams: string; ai: AiInfo[]; ready: boolean; aiOff: boolean; quick: string[]; version: string;
  check: Record<string, boolean | null>; spent: number; triage: Trial | null; agent: boolean; takes: Record<string, number>; itself: boolean };

export interface Invoke {
  'i18n:get': () => { lang: string; locale: string; name: string; strings: Record<string, string> };
  'settings:get': () => Settings;
  'settings:set': (patch: Partial<Settings>) => Settings;
  'settings:close': () => unknown;
  'status:get': () => Status;
  'models:get': () => Record<string, string>;
  'models:check': () => Record<string, string>;
  'agents:list': () => { id: string; name: string; now: boolean }[];
  'autosend:list': () => AutoSend[]; // the agents let write into a one-on-one by themselves today (autoSend.ts)
  'autosend:revoke': (chatId: string, project: string) => AutoSend[]; // one taken back: the rest
  'access:state': () => Record<string, string | null>; // «Доступ агентів»: per program found, null = not run yet, '' = added, else the error
  'dir:pick': () => string | undefined;
  'jira:token': () => { user: string; other: boolean; bad: boolean } | null;
  'jira:tokenSet': (value: string) => unknown;
  // the mailboxes connected (accounts.ts); a login is saved after the mail took it, id: in place of that mailbox's
  'mail:login': () => MailBox[];
  'mail:loginSet': (value: MailForm, id?: number) => unknown;
  'mail:remove': (id: number) => unknown;
  'mail:open': (id: number) => unknown; // the whole mailbox, in the browser
  'style:learn': (work: boolean) => string; // work: the way they answer at work (workStyle), else the style of Soroka's replies
  'ai:login': (id: string) => unknown;
  'ai:install': (id: string) => unknown;
  'teams:show': () => unknown;
  'teams:check': () => unknown;
  'report:copy': () => unknown;
  'emoji:panel': () => unknown; // Windows' own panel of emoji, at the caret (rows/Taken.vue)
  'notify:test': () => unknown;
  'frame:get': () => Frame;
  // the panel: «Replies» (a card is its number n) and «Summary»
  'panel:tab': (tab: 'drafts' | 'summary') => unknown;
  'panel:close': () => unknown;
  // the mail's list (notices.ts), newest first; a line is opened by its id
  'notices:get': () => Notice[];
  'notices:open': (id: string) => unknown;
  'notices:read': (ids: string[]) => unknown; // these letters, marked read in the mailbox
  // the mail's calendar (calendar.ts): a month, 0–11, as it is known now; the event `calendar` when a read of one ends
  'calendar:get': (year: number, month: number) => Month;
  'calendar:join': (id: string) => unknown;
  'drafts:get': () => Card[];
  'drafts:badge': () => Badge;
  'draft:send': (n: string, text: string, quote: boolean, allow?: boolean, files?: SendFile[]) => unknown; // quote: the card's own (Draft.quote), else the other side's latest message; allow: the agent's leave for today (autoSend.ts); files: those the card shows
  'draft:suggest': (n: string, hint: string) => { variants: string[]; error?: string }; // hint: what the reply must say
  'draft:open': (n: string) => unknown;
  'draft:reject': (n: string) => unknown;
  'draft:copy': (text: string) => unknown;
  'draft:snooze': (n: string, minutes: number) => unknown;
  'draft:handoff': (n: string) => unknown;
  'draft:keep': (n: string, text: string) => unknown;
  'react:open': (n: string) => unknown;
  'open:jira': (key: string) => unknown;
  'open:link': (url: string) => unknown; // a web page only (WEB_LINK), where Teams' links open
  'jira:issue': (key: string) => JiraIssue;
  'jira:login': () => unknown;
  'chats:list': () => ChatItem[];
  'takes:places': () => TakeChannel[]; // the channels and chats to choose from, for the questions Soroka takes itself
  'summary:run': (chatId: string, title: string, period: string, ask: SummaryAsk) => Summary;
  'summary:stop': (chatId: string) => unknown; // each chat has a run of its own (summary.ts summaryRuns)
  'summary:at': (chatId: string) => unknown; // the chat picked in the tab: what ends in another comes as a toast
  'summary:last': (chatId: string) => (Summary & { at: number }) | undefined;
  'summary:clear': (chatId: string) => unknown; // the summary kept for the chat goes
  'summary:open': (chatId: string, mid: string, post?: string) => unknown; // a point's link: the chat at the message it comes from, or the channel post's thread
  'summary:handoff': (chatId: string, title: string, period: string, ask: SummaryAsk) => unknown;
  'summary:agent': (chatId: string, title: string, period: string, ask: SummaryAsk) => string;
  'decisions:get': () => Decision[]; // of the summaries, kept (src/decisions.ts)
  'decisions:remove': (id: string) => Decision[]; // for good; those left
  'summary:nest': () => NestItem[] | null; // the nest (summary.ts nest): null without Teams' local data
  'summary:reply': (chatId: string, title: string, answer: string) => unknown; // «Відповісти в чат»: reply variants from an answer (drafts.ts replyFrom)
  'summary:resume': (session: string) => unknown; // «Продовжити в Claude»: a code answer's Claude Code session in a terminal (agents.resume)
  // the quick view of the chats during a call (web/quick): null while Teams' saved data cannot be read
  'quick:get': () => QuickState | null;
  'quick:messages': (id: string) => QuickMsg[] | null; // null: not read, the page keeps what it shows
  'quick:pick': (id: string) => unknown; // the chat the loaded Teams opens
  'quick:spot': (chat: string, at: { mid: string; at: number } | null) => unknown; // where the user stopped in its messages; null: at the newest
  // the small windows
  'guide:get': () => GuideState;
  'guide:close': (to?: 'settings' | 'ai') => unknown; // to: the settings in its place
  'guide:where': () => unknown;
  'react:get': (n: string) => ReactInfo;
  'react:pick': (n: string, id: string, tab: number, quiet?: boolean) => unknown; // the toast's quick reactions too
  'share:sources': () => { sources: ShareSource[]; fresh: boolean }; // fresh: read just now; else the call's earlier list (or none), the fresh one comes as 'share'
  'share:pick': (id: string) => unknown;
  'sharing:get': () => SharingView | null; // the controls of the user's own share
  'sharing:act': (what: SharingAct) => unknown;
  'sharing:box': (box: SharingBox) => unknown;
  'sharing:drag': (what: 'start' | 'move' | 'end') => unknown;
  'tray:get': () => TrayView; // the tray icon's panel
  'tray:ready': () => unknown; // drawn: it can be shown
  'tray:act': (what: TrayAct) => unknown;
  'tray:recent': (at: number) => unknown; // one of its recent notifications, by its time
  'tray:status': (pick: StatusPick) => unknown; // done, or an error; the new one comes as 'tray'
  'signin:act': (name: 'go' | 'later' | 'show') => unknown;
  'signin:size': (height: number) => unknown;
  'strip:get': () => StripState;
  'strip:act': (name: string) => unknown;
  'strip:controls': (width: number) => unknown;
  'strip:covered': () => unknown;
  'ring:click': (i: number, title: string) => unknown; // i: the button's index in Teams' toast; title: the card it was on
  'ring:dismiss': (title: string) => unknown;
  'ring:size': (height: number) => unknown;
  'mini:act': (what: MiniAct) => unknown;
  'mini:size': (width: number, height: number) => unknown;
  'motion:state': (what: 'ready' | 'done') => unknown; // the overlay page: its first frame drawn, its last one
  // the message card: its window, and what it asks about its chat (n: its draft)
  'toast:size': (height: number) => unknown;
  'toast:hidden': () => unknown;
  'toast:focus': () => unknown;
  'toast:hold': (on?: boolean) => unknown; // false: the mouse left it (a card that counts down)
  'toast:click': (action: number, msg?: number) => unknown; // action -1: the card itself; msg: which of its messages, by index
  'draft:whole': (n: string) => Msg[];
  'draft:brief': (n: string) => { text: string; msgs: Msg[] };
  'draft:ask': (n: string, question: string) => { text: string; msgs: Msg[] };
  'draft:continue': (n: string, talk: Talk) => unknown;
  'draft:agent': (n: string, period: string) => string; // the agent's name
}
export interface Events {
  frame: Frame;
  drafts: unknown; // the cards changed: the panel asks again
  notices: 'open' | null | undefined; // the mail's list changed: its page asks again; open: ✉ was pressed, the letters come up
  calendar: unknown; // a month of the mail's calendar was read, or could not be: its page asks again
  'summary:preset': Preset;
  'summary:shown': unknown; // its tab was pressed: another chat may be open in Teams than when its page last came up
  toast: ToastView; 'toast:msgs': { n: string; msgs: Msg[]; marks: string[] }; 'toast:variants': { n: string; variants: string[]; error?: string }; 'toast:mark': { n: string }; 'toast:until': number | null;
  strip: StripState; ring: RingView | null; mini: MiniView; signin: SignInState; share: ShareSource[]; sharing: SharingView | null; tray: TrayView; motion: MotionMsg;
  'quick:going': null; // the quick view fades out: Teams has the chat
  'quick:open': string; // a card's chat clicked while the quick view is up: shown in it too
}
export type Channel = keyof Invoke;
export type EventName = keyof Events; // not Event: that would shadow the DOM's type in the pages
export type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
