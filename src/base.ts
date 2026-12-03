// Soroka's base, shared by the rest of the app: its data folder and log, the guard of its own IPC, the settings,
// the cards' state, the local API's token and the queue of the Teams page.
import { app, ipcMain, nativeTheme } from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import * as ai from './ai';
import { migrate } from './shared/settings';
import type { Channel, Invoke } from './shared/ipc';

// Until 0.9.1 the app was called TeamsBridge: its data (Teams sign-in, settings, token) moves to the new name once.
// While the old app still runs and holds the folder, this run keeps using it and the move is tried at the next start.
const legacy = path.join(app.getPath('appData'), 'TeamsBridge');
if (fs.existsSync(path.join(legacy, 'settings.json')) && !fs.existsSync(path.join(app.getPath('userData'), 'settings.json'))) {
  try { fs.rmdirSync(app.getPath('userData')); } catch { /* not there yet, or not empty */ }
  try { fs.renameSync(legacy, app.getPath('userData')); } catch { app.setPath('userData', legacy); }
}
if (!app.requestSingleInstanceLock()) app.exit(0);
app.disableHardwareAcceleration(); // nothing here needs the GPU process
app.commandLine.appendSwitch('lang', 'ru-RU'); // the app's own Teams UI language; selectors don't depend on it
// A computer of 8 GB or less (Windows counts a bit under 8 of 8), where Soroka's ~800 MB are felt: Chromium's settings for
// weak devices, ~80 MB less (measured); main.ts does more (tick, trimRam). SOROKA_LOW_MEMORY=1 turns it on anywhere.
export const lowMemory = os.totalmem() <= 8.5 * 2 ** 30 || process.env.SOROKA_LOW_MEMORY === '1';
if (lowMemory) app.commandLine.appendSwitch('enable-low-end-device-mode');

export const data = app.getPath('userData');
export const file = (name: string) => path.join(data, name);
export const ui = (name: string) => path.join(__dirname, '..', 'ui', name);
export const built = (name: string) => path.join(__dirname, 'ui', name, 'index.html'); // a page on Vue, built from web/ by Vite
// A page of the app's own: a file of its ui folders (ui/, and dist/ui/ of the built ones), not any file: page (an HTML file
// dropped on a window goes there too)
const UI_DIRS = [path.join(__dirname, '..', 'ui'), path.join(__dirname, 'ui')].map(d => (d + path.sep).toLowerCase());
export const ownPage = (url = '') => { try { const f = fileURLToPath(url).toLowerCase(); return UI_DIRS.some(d => f.startsWith(d)); } catch { return false; } }; // not a file: URL
try { if (!fs.existsSync(file('soroka.log'))) fs.renameSync(file('bridge.log'), file('soroka.log')); } catch { /* no log of the old name */ } // bridge.log until 0.9.5
// a log past 2 MB starts over at the app's start; the one before stays as *.old.log
for (const name of ['soroka.log', 'events.log']) try { if (fs.statSync(file(name)).size > 2 << 20) fs.renameSync(file(name), file(name.replace('.log', '.old.log'))); } catch { /* none yet */ }
export const log = (...parts: unknown[]) => fs.appendFileSync(file('soroka.log'), `${new Date().toISOString()} ${parts.join(' ')}\n`);
export const readJson = <T>(name: string, fallback: T): T => { try { return { ...fallback, ...JSON.parse(fs.readFileSync(file(name), 'utf8')) }; } catch { return { ...fallback }; } };
// a new file, then a rename: a crash in the middle leaves the old one whole, not half a file
export const writeJson = (name: string, value: unknown) => {
  const tmp = file(`${name}.tmp`);
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2));
  try { fs.renameSync(tmp, file(name)); } catch { fs.writeFileSync(file(name), fs.readFileSync(tmp)); fs.rmSync(tmp, { force: true }); } // held open by another program
};
export const errorText = (e: unknown) => (e as Error).message;
// The app's own pages only (ownPage): a web page in one of its windows never reaches these, wherever it navigated.
// Typed by the channel contract (shared/ipc.ts): a channel the pages cannot call, or a handler of the wrong shape, breaks the build.
export const handle = <C extends Channel>(channel: C, fn: (e: Electron.IpcMainInvokeEvent, ...a: Parameters<Invoke[C]>) => ReturnType<Invoke[C]> | Promise<Awaited<ReturnType<Invoke[C]>>>) =>
  ipcMain.handle(channel, (e, ...a) => { if (!ownPage(e.senderFrame?.url)) throw new Error('not allowed'); return fn(e, ...(a as Parameters<Invoke[C]>)); }); // typed as the contract says; what a page sends is not checked here
// What fails also goes to soroka.log (chat names and errors, never message texts): a run that failed unseen can be traced.
export const logged = <A extends unknown[], T>(what: string, fn: (...a: A) => T | Promise<T>) => async (...a: A) => {
  try { return await fn(...a); } catch (e) { log(`${what}:`, errorText(e)); throw e; }
};

// ---------- settings & state ----------
// Each setting — its kind, default, check, texts and what it means — is in shared/settings.ts.
export type { Settings } from './shared/settings';
// The first start on this computer: settings.json alone missed a user who never changed a setting (only updateSettings
// writes it), and they got the first-run welcome on every start.
export const firstRun = !fs.existsSync(file('settings.json')) && !fs.existsSync(file('state.json'));
export const settings = migrate(readJson<Record<string, unknown>>('settings.json', {}));
// The theme of every window, Teams' page included: its pages follow prefers-color-scheme, which nativeTheme sets.
nativeTheme.themeSource = (settings.theme || 'system') as 'system' | 'light' | 'dark';

// kind, what the card is for: incoming — a message to the user; fyi — a group's message that only "Every message in group
// chats" brought (no AI reply unasked, no reminder); request — made by "Suggest reply" or a Claude session on any chat;
// improve — "Improve my text": `last` is the user's own unsent text from the compose box, and sending replaces it; nudge — a
// reminder about the user's own question nobody answered (`last`), closed when an answer comes. A new message in the chat
// makes any but improve an incoming card.
// remindAt: snoozed until then; reminded: the "still waiting for your answer" reminder went out; answered: the user replied
// in Teams itself; read: read it there
// urgent: an @mention or a keyword hit, never held back; held: "AI sorts" found it waits for nothing from the user
// hushed: came in quiet hours, announced when they end; preview: the chat's last message when a card made by request was
// first seen in the list (a new one of the user's own closes the card)
// kept: `text` is the user's own, typed in a card or in "Replies" (draft:keep): it stays over the chat's next message and goes
// without the AI label
export type Draft = { chatId: string; title: string; note: string; last: string; text: string; variants?: string[]; busy?: boolean; error?: string;
  context?: string[]; kind: 'incoming' | 'fyi' | 'request' | 'improve' | 'nudge'; status: 'pending' | 'sent' | 'rejected' | 'answered' | 'read'; at: number;
  remindAt?: number; reminded?: boolean; urgent?: boolean; held?: boolean; hushed?: boolean; preview?: string; msgs?: Msg[]; kept?: boolean;
  from?: 'ai'; back?: boolean; failed?: boolean; ready?: number; opened?: boolean };
// from: an AI session's draft (POST /draft); back: came back by a reminder (its snooze ended, or "still no answer");
// failed: its send failed; ready: when a result the user asked for (variants, improved text) came, or failed (src/badge.ts)
// opened: the app opened its chat for it (drafts mode, read on screen): the chat read then says nothing of the user
// msgs: the messages of an incoming card, as they came one by one (the chat list's preview, or the opened chat's text in
// drafts mode); who: their author in a group; me: the message the card came for in a group (the mention, the keyword)
export type Msg = { who?: string; text: string; time: string; me?: boolean };
// seen: per chat, the last message announced ("time|preview"); models: last result of "Check models"; digestDay: date of the last daily digest
export const state = readJson('state.json', { nextDraft: 1, drafts: {} as Record<string, Draft>, seen: {} as Record<string, string>,
  models: {} as Record<string, string>, digestDay: '', summaries: {} as Record<string, Summary & { at: number }>, // summaries: the last one per chat
  spent: { day: '', tokens: 0 }, // spent: Claude's tokens today, as Claude Code reports them
  activitySeen: [] as string[], reactions: [] as string[], // activitySeen: Activity items already looked at; reactions: the user's recent ones
  asked: {} as Record<string, { title: string; text: string; at: number; told?: boolean }>, // asked: per chat, the user's own question still unanswered
  checkWarned: '', // checkWarned: "version|missing parts" the self-check last warned about
  toolsOk: [] as string[], // toolsOk: the AIs with tools of their own the user let read chats
  callBounds: null as Electron.Rectangle | null, // callBounds: where the user left the call window
  miniAt: null as { x: number; y: number } | null, // miniAt: where the user left the call's compact view
  miniMode: '', // miniMode: 'bar' when the user folded the compact view to its buttons
  lastDir: '' }); // lastDir: the project folder last picked for an agent, where the next pick starts
state.models = Object.fromEntries(Object.entries(state.models).map(([m, s]) => [m.includes(':') ? m : `claude:${m}`, s])); // before 0.10: Claude's only
ai.setup(data);
ai.usage.onSpent = tokens => {
  const day = new Date().toDateString();
  if (state.spent.day !== day) state.spent = { day, tokens: 0 };
  state.spent.tokens += tokens;
  saveState();
};
for (const d of Object.values(state.drafts)) delete d.busy; // a run cut short by a restart
// cards saved before kind: its four flags (an answer joined to a nudge had both incoming and nudge: it is incoming)
for (const d of Object.values(state.drafts) as (Draft & Partial<Record<'incoming' | 'fyi' | 'improve' | 'nudge', boolean>>)[]) if (!d.kind) {
  d.kind = d.improve ? 'improve' : d.incoming ? (d.fyi ? 'fyi' : 'incoming') : d.nudge ? 'nudge' : 'request';
  delete d.incoming; delete d.fyi; delete d.improve; delete d.nudge;
}
// the state stays small: handled cards a week, the last message seen of the 300 latest chats
for (const [n, d] of Object.entries(state.drafts)) if (d.status !== 'pending' && Date.now() - d.at > 7 * 86_400_000) delete state.drafts[n];
state.seen = Object.fromEntries(Object.entries(state.seen).slice(-300));
export const saveState = () => writeJson('state.json', state);
export const waiting = () => Object.entries(state.drafts).filter(([, d]) => d.status === 'pending'); // snoozed ones too
// The cards in the answers window: a snoozed one stays out until its time
export const pending = () => waiting().filter(([, d]) => !(d.remindAt && d.remindAt > Date.now()))
  .map(([n, { context, ...d }]) => ({ n, ...d })); // the transcript stays in the main process

// marks: for one chat, what its messages carry for a look into code ("Look into it in the agent" stands out then)
export type Summary = { text: string; count: number; from: string; marks?: string[] };

const tokenFile = file('token.txt');
// a missing or short token (hand-made) is replaced: 48 hex characters
if (!fs.existsSync(tokenFile) || fs.readFileSync(tokenFile, 'utf8').trim().length < 32) { fs.mkdirSync(data, { recursive: true }); fs.writeFileSync(tokenFile, crypto.randomBytes(24).toString('hex')); }
export const TOKEN = fs.readFileSync(tokenFile, 'utf8').trim();

// One page = one thing at a time.
let chain: Promise<unknown> = Promise.resolve();
export const serial = <T>(fn: () => Promise<T>): Promise<T> => { const r = chain.then(fn); chain = r.catch(() => {}); return r; };
