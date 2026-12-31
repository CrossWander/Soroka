// A stand-in for src/preload.ts in the harness, sandboxed as the real one (a renderer without the sandbox does not start on
// this machine): the same window.bridge (invoke/on), answered from fixture.json and the uk texts that stub-main.mts hands
// over. The URL hash may hold JSON overrides ({ settings: {...}, status: {...}, token: ... }); preset: the summary tab's preset,
// sent once the page has loaded, as main sends it (src/summary.ts showSummary). For any page: answers: { channel: result }
// for channels without a case below; atLoad: [[event, payload], ...] sent once it has loaded, as main sends a card's first
// state on did-finish-load; slow: { channel: ms }; fail: [channels].
// window.__stub: calls() — every invoke so far; emit(event, payload) — an event from "main".
// CommonJS, as a sandboxed preload is: it runs as stub-main.mts's stripped copy (a sandboxed renderer does not strip types).
// The fixture, its overrides and what the page passes are any: JSON from either side.
const { contextBridge, ipcRenderer } = require('electron') as typeof import('electron');
const { fixture, strings } = ipcRenderer.sendSync('stub:data');
const over = location.hash.length > 1 ? JSON.parse(decodeURIComponent(location.hash.slice(1))) : {};
for (const [k, v] of Object.entries(over)) fixture[k] = v && typeof v === 'object' && !Array.isArray(v) && fixture[k] ? { ...fixture[k], ...v } : v;
const settings = { ...fixture.settings };
const stops: Record<string, () => void> = {}; // summary:stop ends the run of its chat, as the app does
const calls: unknown[][] = [], listeners: Record<string, ((payload: unknown) => void)[]> = {};
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
contextBridge.exposeInMainWorld('bridge', {
  invoke: async (channel: string, ...args: any[]) => {
    calls.push([channel, ...args]);
    if (fixture.slow?.[channel]) await sleep(fixture.slow[channel]); // over: { slow: { channel: ms } }
    if (fixture.fail?.includes(channel)) { await sleep(100); throw new Error('stub: failed'); } // over: { fail: [channels] }
    switch (channel) {
      case 'i18n:get': return { lang: 'uk', locale: 'uk-UA', name: 'Ukrainian', strings };
      case 'settings:get': return { ...settings };
      case 'settings:set':
        if (args[0]?.jiraUrl === 'http://x' || args[0]?.jiraUrl?.length > 200) throw new Error(strings['err.jiraUrl']);
        Object.assign(settings, args[0]);
        return { ...settings };
      case 'status:get': return fixture.status;
      case 'models:get': return fixture.models;
      case 'models:check': await sleep(800); return fixture.models;
      case 'agents:list': return fixture.agents;
      case 'jira:token': return fixture.token;
      case 'jira:tokenSet': await sleep(300); return undefined;
      case 'mail:login': return fixture.mail;
      case 'mail:loginSet': case 'mail:remove': await sleep(300); return undefined;
      case 'style:learn': await sleep(800); return 'Коротко і по ділу.';
      case 'dir:pick': return 'C:\\Projects';
      case 'teams:check': await sleep(300); return {};
      case 'frame:get': return fixture.frame;
      case 'drafts:get': return fixture.drafts;
      case 'drafts:badge': return fixture.badge;
      case 'notices:get': return fixture.notices ?? [];
      case 'jira:issue': return fixture.jiraIssue;
      case 'chats:list': return fixture.chats;
      case 'takes:channels': return fixture.channels;
      case 'summary:last': return fixture.summaryLast?.[args[0]];
      case 'summary:clear': delete fixture.summaryLast?.[args[0]]; return undefined;
      case 'summary:run':
        await Promise.race([sleep(fixture.takes?.[args[0]] ?? 800), new Promise((_, no) => { stops[args[0]] = () => no(new Error(strings['err.stopped'])); })]); // over: { takes: { chatId: ms }, broken: [chatIds], summaries: { chatId: result } }
        if (fixture.broken?.includes(args[0])) throw new Error('stub: failed');
        return args[3]?.question ? { ...fixture.summary, text: `${fixture.answer} (${args[3].question})`, ...(args[3].code ? { resume: '0b1c2d3e-0000-4000-8000-000000000001' } : {}) } : fixture.summaries?.[args[0]] ?? fixture.summary;
      case 'summary:stop': stops[args[0]]?.(); return undefined;
      case 'summary:agent': await sleep(300); return 'Claude Code';
      case 'quick:get': return fixture.quick;
      // a message's at under a day: ms after today's midnight, so its day reads «today» on any run
      case 'quick:messages': return fixture.quickMsgs?.[args[0]]?.map((m: { at: number }) => (m.at < 864e5 ? { ...m, at: new Date().setHours(0, 0, 0, 0) + m.at } : m)) ?? null;
      default: return fixture.answers?.[channel];
    }
  },
  on: (event: string, fn: (payload: unknown) => void) => { (listeners[event] ??= []).push(fn); },
});
const emit = (event: string, payload: unknown) => { for (const fn of listeners[event] ?? []) fn(payload); };
// set(key, value): what the app answers from now on (a card list changed, before emit('drafts'))
contextBridge.exposeInMainWorld('__stub', { calls: () => JSON.parse(JSON.stringify(calls)), emit, set: (k: string, v: unknown) => { fixture[k] = v; } });
if (fixture.preset) addEventListener('load', () => setTimeout(() => emit('summary:preset', fixture.preset)));
if (fixture.atLoad) addEventListener('load', () => setTimeout(() => { for (const [event, payload] of fixture.atLoad) emit(event, payload); }));
