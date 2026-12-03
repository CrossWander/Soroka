// The channels between the app's own pages and the main process: each one's arguments and result, each event's payload.
// Types only: the preload is sandboxed and cannot import at run time, so it keeps its literal lists, which tsc checks
// against these names both ways (Same). Exact types for what the pages moved to Vue use; the rest stay loose until their
// page moves. A result the page does not use is `unknown`.
import type { Settings } from './settings';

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
  // the pages not moved yet
  'drafts:get': Loose; 'drafts:badge': Loose; 'draft:send': Loose; 'draft:suggest': Loose; 'draft:open': Loose; 'draft:reject': Loose;
  'draft:snooze': Loose; 'draft:handoff': Loose; 'draft:keep': Loose; 'draft:whole': Loose; 'draft:brief': Loose; 'draft:ask': Loose;
  'draft:continue': Loose; 'draft:agent': Loose; 'panel:tab': Loose; 'panel:close': Loose; 'react:open': Loose; 'react:get': Loose;
  'react:pick': Loose; 'ring:click': Loose; 'ring:dismiss': Loose; 'ring:size': Loose; 'chats:list': Loose; 'summary:run': Loose;
  'summary:stop': Loose; 'summary:last': Loose; 'summary:handoff': Loose; 'summary:agent': Loose; 'open:jira': Loose; 'jira:issue': Loose;
  'jira:login': Loose; 'share:sources': Loose; 'share:pick': Loose; 'toast:size': Loose; 'toast:hidden': Loose; 'toast:click': Loose;
  'toast:focus': Loose; 'toast:hold': Loose; 'strip:get': Loose; 'strip:act': Loose; 'strip:controls': Loose; 'strip:covered': Loose;
  'mini:size': Loose; 'mini:act': Loose; 'signin:size': Loose; 'signin:act': Loose; 'guide:get': Loose; 'guide:close': Loose;
  'guide:where': Loose; 'guide:sample': Loose;
}
export interface Events {
  frame: Frame;
  drafts: unknown; toast: unknown; 'toast:variants': unknown; 'toast:msgs': unknown; 'summary:preset': unknown; strip: unknown;
  ring: unknown; mini: unknown; signin: unknown;
}
export type Channel = keyof Invoke;
export type EventName = keyof Events; // not Event: that would shadow the DOM's type in the pages
export type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
