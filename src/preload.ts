// Bridge for the app's own pages (answers, settings, summary, toast, the strip above Teams). The Teams page gets no preload.
import { contextBridge, ipcRenderer } from 'electron';

const CHANNELS = ['i18n:get', 'settings:get', 'settings:set', 'settings:close', 'status:get', 'ai:login', 'ai:install', 'teams:show', 'teams:check', 'report:copy', 'notify:test', 'style:learn',
  'drafts:get', 'drafts:badge', 'draft:send', 'draft:suggest', 'draft:open', 'draft:reject', 'draft:snooze', 'panel:tab', 'panel:close','react:open', 'react:get', 'react:pick', 'ring:click', 'ring:dismiss', 'ring:size',
  'chats:list', 'summary:run', 'summary:stop', 'summary:last', 'summary:handoff', 'draft:handoff', 'models:get', 'models:check', 'open:jira', 'jira:issue', 'jira:login', 'jira:token', 'jira:tokenSet', 'share:sources', 'share:pick', 'toast:size', 'toast:hidden', 'toast:click', 'toast:focus', 'toast:hold', 'draft:keep', 'strip:get', 'strip:act', 'strip:controls', 'strip:covered', 'frame:get', 'mini:size', 'mini:act', 'signin:size', 'signin:act', 'draft:whole', 'draft:brief', 'draft:ask', 'draft:continue', 'agents:list', 'dir:pick', 'draft:agent', 'summary:agent',
  'guide:get', 'guide:close', 'guide:where', 'guide:sample'];
const EVENTS = ['drafts', 'toast', 'toast:variants', 'toast:msgs', 'summary:preset', 'strip', 'frame', 'ring', 'mini', 'signin'];
contextBridge.exposeInMainWorld('bridge', {
  invoke: (channel: string, ...args: unknown[]) => {
    if (!CHANNELS.includes(channel)) throw new Error(`unknown channel ${channel}`);
    // the main process's own message, without Electron's "Error invoking remote method 'x': Error: " before it
    return ipcRenderer.invoke(channel, ...args).catch((e: Error) => { throw new Error(e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')); });
  },
  on: (event: string, fn: (payload: unknown) => void) => {
    if (!EVENTS.includes(event)) throw new Error(`unknown event ${event}`);
    ipcRenderer.on(event, (_e, payload) => fn(payload));
  },
});
