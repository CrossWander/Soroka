// Bridge for the app's own pages (answers, settings, summary, toast, the strip above Teams). The Teams page has teamsPreload.ts, with nothing of this.
import { contextBridge, ipcRenderer } from 'electron';
import type { Channel, EventName, Same } from './shared/ipc';

const CHANNELS = ['i18n:get', 'settings:get', 'settings:set', 'settings:close', 'status:get', 'ai:login', 'ai:install', 'teams:show', 'teams:check', 'report:copy', 'emoji:panel', 'notify:test', 'style:learn',
  'drafts:get', 'drafts:badge', 'draft:send', 'draft:suggest', 'draft:open', 'draft:reject', 'draft:copy', 'draft:snooze', 'panel:tab', 'panel:close', 'notices:get', 'notices:open', 'notices:read', 'calendar:get', 'calendar:join', 'react:open', 'react:get', 'react:pick', 'ring:click', 'ring:dismiss', 'ring:size',
  'chats:list', 'takes:places', 'summary:run', 'summary:stop', 'summary:at', 'summary:last', 'summary:clear', 'summary:open', 'summary:handoff', 'summary:reply', 'summary:resume', 'draft:handoff', 'models:get', 'models:check', 'open:jira', 'open:link', 'jira:issue', 'jira:login', 'jira:token', 'jira:tokenSet', 'mail:login', 'mail:loginSet', 'mail:remove', 'mail:open', 'share:sources', 'share:pick', 'sharing:get', 'sharing:act', 'sharing:box', 'sharing:drag', 'toast:size', 'toast:hidden', 'toast:click', 'toast:focus', 'toast:hold', 'draft:keep', 'strip:get', 'strip:act', 'strip:controls', 'strip:covered', 'frame:get', 'mini:size', 'mini:act', 'motion:state', 'signin:size', 'signin:act', 'draft:whole', 'draft:brief', 'draft:ask', 'draft:continue', 'agents:list', 'access:state', 'autosend:list', 'autosend:revoke', 'dir:pick', 'draft:agent', 'summary:agent', 'summary:nest', 'decisions:get', 'decisions:remove',
  'guide:get', 'guide:close', 'guide:where', 'quick:get', 'quick:messages', 'quick:pick', 'quick:spot', 'tray:get', 'tray:ready', 'tray:act', 'tray:recent', 'tray:status'] as const;
const EVENTS = ['drafts', 'notices', 'calendar', 'toast', 'toast:variants', 'toast:mark', 'toast:until', 'toast:msgs', 'summary:preset', 'summary:shown', 'strip', 'frame', 'ring', 'mini', 'signin', 'share', 'sharing', 'tray', 'motion', 'quick:going', 'quick:open'] as const;
// tsc stops here when these lists and the contract (shared/ipc.ts) differ, either way: a channel renamed, added or dropped on one side
type Expect<T extends true> = T;
export type ListsMatch = [Expect<Same<(typeof CHANNELS)[number], Channel>>, Expect<Same<(typeof EVENTS)[number], EventName>>];
contextBridge.exposeInMainWorld('bridge', {
  invoke: (channel: string, ...args: unknown[]) => {
    if (!(CHANNELS as readonly string[]).includes(channel)) throw new Error(`unknown channel ${channel}`);
    // the main process's own message, without Electron's "Error invoking remote method 'x': Error: " before it
    return ipcRenderer.invoke(channel, ...args).catch((e: Error) => { throw new Error(e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')); });
  },
  on: (event: string, fn: (payload: unknown) => void) => {
    if (!(EVENTS as readonly string[]).includes(event)) throw new Error(`unknown event ${event}`);
    ipcRenderer.on(event, (_e, payload) => fn(payload));
  },
});
