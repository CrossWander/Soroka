// The channels between the app's own pages and the main process: each one's arguments and result, each event's payload.
// Types only: the preload is sandboxed and cannot import at run time, so it keeps its literal lists, which tsc checks
// against these names both ways (Same). Exact types for what the pages moved to Vue use; the rest stay loose until their
// page moves. A result the page does not use is `unknown`.
import type { Settings } from './settings';
import type { Badge, Card, ChatItem, JiraIssue, Preset, Summary, SummaryAsk } from './drafts';

export type Frame = { top: number; right: number }; // the window-top band: its height, and the width Windows' — ☐ ✕ take
// an AI program known to the app: found here or not, signed in or not (loggedIn undefined: the program cannot tell); tools: an
// AI of ai.SEALED that may have a tool on after all — it answers on a click only
export type AiInfo = { id: string; name: string; path?: string; version?: string; loggedIn?: boolean; plan?: string; expiresAt?: string;
  api?: boolean; error?: string; tools?: boolean; ready: boolean };
export type Status = { teams: string; ai: AiInfo[]; ready: boolean; aiOff: boolean; quick: string[]; version: string;
  check: Record<string, boolean | null>; spent: number };
type Loose = (...a: any[]) => unknown;

export interface Invoke {
  'i18n:get': () => { lang: string; locale: string; name: string; strings: Record<string, string> };
  'settings:get': () => Settings;
  'settings:set': (patch: Partial<Settings>) => Settings;
  'settings:close': () => unknown;
  'status:get': () => Status;
  'models:get': () => Record<string, string>;
  'models:check': () => Record<string, string>;
  'agents:list': () => { id: string; name: string; now: boolean }[];
  'dir:pick': () => string | undefined;
  'jira:token': () => { user: string; other: boolean; bad: boolean } | null;
  'jira:tokenSet': (value: string) => unknown;
  'style:learn': () => string;
  'ai:login': (id: string) => unknown;
  'ai:install': (id: string) => unknown;
  'teams:show': () => unknown;
  'teams:check': () => unknown;
  'report:copy': () => unknown;
  'notify:test': () => unknown;
  'frame:get': () => Frame;
  // the panel: «Replies» (a card is its number n) and «Summary»
  'panel:tab': (tab: 'drafts' | 'summary') => unknown;
  'panel:close': () => unknown;
  'drafts:get': () => Card[];
  'drafts:badge': () => Badge;
  'draft:send': (n: string, text: string, quote: boolean) => unknown;
  'draft:suggest': (n: string, hint: string) => unknown;
  'draft:open': (n: string) => unknown;
  'draft:reject': (n: string) => unknown;
  'draft:snooze': (n: string, minutes: number) => unknown;
  'draft:handoff': (n: string) => unknown;
  'draft:keep': (n: string, text: string) => unknown;
  'react:open': (n: string) => unknown;
  'open:jira': (key: string) => unknown;
  'jira:issue': (key: string) => JiraIssue;
  'jira:login': () => unknown;
  'chats:list': () => ChatItem[];
  'summary:run': (chatId: string, title: string, period: string, ask: SummaryAsk) => Summary;
  'summary:stop': () => unknown;
  'summary:last': (chatId: string) => (Summary & { at: number }) | undefined;
  'summary:handoff': (chatId: string, title: string, period: string, ask: SummaryAsk) => unknown;
  'summary:agent': (chatId: string, title: string, period: string, ask: SummaryAsk) => string;
  // the pages not moved yet
  'draft:whole': Loose; 'draft:brief': Loose; 'draft:ask': Loose; 'draft:continue': Loose; 'draft:agent': Loose; 'react:get': Loose;
  'react:pick': Loose; 'ring:click': Loose; 'ring:dismiss': Loose; 'ring:size': Loose; 'share:sources': Loose; 'share:pick': Loose; 'toast:size': Loose; 'toast:hidden': Loose; 'toast:click': Loose;
  'toast:focus': Loose; 'toast:hold': Loose; 'strip:get': Loose; 'strip:act': Loose; 'strip:controls': Loose; 'strip:covered': Loose;
  'mini:size': Loose; 'mini:act': Loose; 'signin:size': Loose; 'signin:act': Loose; 'guide:get': Loose; 'guide:close': Loose;
  'guide:where': Loose; 'guide:sample': Loose;
}
export interface Events {
  frame: Frame;
  drafts: unknown; // the cards changed: the panel asks again
  'summary:preset': Preset;
  toast: unknown; 'toast:variants': unknown; 'toast:msgs': unknown; strip: unknown;
  ring: unknown; mini: unknown; signin: unknown;
}
export type Channel = keyof Invoke;
export type EventName = keyof Events; // not Event: that would shadow the DOM's type in the pages
export type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
