// Soroka's base, shared by the rest of the app: its data folder and log, the guard of its own IPC, the settings,
// the cards' state, the local API's token, the queue of the Teams page, the app's icon and its pages' preload.
import { app, ipcMain, nativeImage, nativeTheme, safeStorage } from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import * as ai from './ai';
import * as icon from './icon';
import { readSealed, writeSealed } from './sealed';
import { migrate } from './shared/settings';
import type { Channel, Invoke } from './shared/ipc';
import type { AutoSend, Draft, Summary } from './shared/drafts';
import type { CallRecord } from './callTimes';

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

export const data = app.getPath('userData');
export const file = (name: string) => path.join(data, name);
export const built = (name: string) => path.join(__dirname, 'ui', name, 'index.html'); // a page on Vue, built from web/ by Vite
// A page of the app's own: a file of its pages' folder (dist/ui/, built from web/), not any file: page (an HTML file dropped on
// a window goes there too)
const UI_DIR = (path.join(__dirname, 'ui') + path.sep).toLowerCase();
export const ownPage = (url = '') => { try { return fileURLToPath(url).toLowerCase().startsWith(UI_DIR); } catch { return false; } }; // not a file: URL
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
export const forLog = (e: unknown) => (e as { plain?: string }).plain ?? errorText(e); // plain: the same without the chat's name (filters.ts keptFromAi)
// The app's own pages only (ownPage): a web page in one of its windows never reaches these, wherever it navigated.
// Typed by the channel contract (shared/ipc.ts): a channel the pages cannot call, or a handler of the wrong shape, breaks the build.
export const handle = <C extends Channel>(channel: C, fn: (e: Electron.IpcMainInvokeEvent, ...a: Parameters<Invoke[C]>) => ReturnType<Invoke[C]> | Promise<Awaited<ReturnType<Invoke[C]>>>) =>
  ipcMain.handle(channel, (e, ...a) => { if (!ownPage(e.senderFrame?.url)) throw new Error('not allowed'); return fn(e, ...(a as Parameters<Invoke[C]>)); }); // typed as the contract says; what a page sends is not checked here
// What fails also goes to soroka.log (no chat names, no texts): a run that failed unseen can be traced.
export const logged = <A extends unknown[], T>(what: string, fn: (...a: A) => T | Promise<T>) => async (...a: A) => {
  try { return await fn(...a); } catch (e) { log(`${what}:`, forLog(e)); throw e; }
};

// ---------- settings & state ----------
// Each setting — its kind, default, check, texts and what it means — is in shared/settings.ts.
export type { Settings } from './shared/settings';
// The first start on this computer: settings.json alone missed a user who never changed a setting (only updateSettings
// writes it), and they got the first-run welcome on every start.
export const firstRun = !fs.existsSync(file('settings.json')) && !fs.existsSync(file('state.json'));
export const settings = migrate(readJson<Record<string, unknown>>('settings.json', {}));
// Saving memory (settings.saveMemory): always, never, or by itself on a computer of 8 GB or less (Windows counts a bit under 8
// of 8), where Soroka's ~800 MB are felt. Chromium's settings for weak devices, ~80 MB less (measured), taken at the start alone;
// pageLoad.ts and memory.ts do more (reloadIfNeeded, trimRam). SOROKA_LOW_MEMORY=1 turns it on anywhere.
export const lowMemory = process.env.SOROKA_LOW_MEMORY === '1' || (settings.saveMemory === 'auto' ? os.totalmem() <= 8.5 * 2 ** 30 : settings.saveMemory === 'on');
if (lowMemory) app.commandLine.appendSwitch('enable-low-end-device-mode');
// The theme of every window, Teams' page included: its pages follow prefers-color-scheme, which nativeTheme sets.
nativeTheme.themeSource = (settings.theme || 'system') as 'system' | 'light' | 'dark';

// The cards and the summaries, shared with the pages (shared/drafts.ts).
export type { Draft, Msg, Summary } from './shared/drafts';
import type { Decision } from './shared/drafts';
import type { Item } from './takeRules';
// seen: per chat, the last message announced ("time|preview"); models: last result of "Check models"; digestDay: date of the last daily digest
export const state = readJson('state.json', { nextDraft: 1, drafts: {} as Record<string, Draft>, seen: {} as Record<string, string>,
  models: {} as Record<string, string>, digestDay: '', summaries: {} as Record<string, Summary & { at: number }>, // summaries: the last one per chat
  decisions: [] as Decision[], decisionsFilled: false, // decisions: of the summaries, a year (decisions.ts); decisionsFilled: from the summaries kept before it
  spent: { day: '', tokens: 0 }, // spent: Claude's tokens today, as Claude Code reports them
  activitySeen: [] as string[], reactions: [] as string[], // activitySeen: Activity items already looked at; reactions: the user's recent ones
  asked: {} as Record<string, { title: string; text: string; at: number; told?: boolean }>, // asked: per chat, the user's own question still unanswered
  checkWarned: '', // checkWarned: "version|missing parts" the self-check last warned about
  statusSet: [] as string[], statusWarned: '', // the status schedule's pieces set (presence.ts); "version|step" last said failed
  quietUntil: 0, // quietUntil: the end of «Тиша на годину» from the tray (ms), 0 when off
  aiKept: {} as Record<string, string>, // aiKept: by the id of a chat, a channel or a person, the entry of «Не в ШІ» that matched its name (filters.ts)
  // takes: the questions Soroka takes itself (takes.ts): since when, by the setting («direct» or a channel's id); those of the last day, ids and times alone; what became of them today, in counts
  takes: { on: {} as Record<string, number>, items: [] as Item[], day: '', count: {} as Record<string, number> },
  toolsOk: [] as string[], // toolsOk: the AIs with tools of their own the user let read chats
  autoSend: [] as AutoSend[], // autoSend: the agents the user let write into a one-on-one by itself today (autoSend.ts)
  callBounds: null as Electron.Rectangle | null, // callBounds: where the user left the call window
  zoom: 1, // Teams' (zoom.ts)
  chatBounds: null as Electron.Rectangle | null, contentBounds: null as Electron.Rectangle | null, // where the user left a chat's own window, and a shared screen's
  miniAt: null as { x: number; y: number } | null, // miniAt: where the user left the call's compact view
  miniMode: '', // miniMode: 'bar' when the user folded the compact view to its buttons
  shareTabY: null as number | null, sharePanelAt: null as { x: number; y: number } | null, // where the user left the controls of their own share: the tab, from the top of its screen; the panel (ownShare.ts)
  calls: [] as CallRecord[], // calls: the call window's start, end and the call's name, 60 days (calls.ts popOutCall, GET /calls)
  missedSeen: [] as string[], missedFrom: Date.now(), // missedSeen: Teams' call ids told as missed; missedFrom: the first start with these cards, no call before it told (calls.ts missedLook)
  lastDir: '' }); // lastDir: the project folder last picked for an agent, where the next pick starts
state.models = Object.fromEntries(Object.entries(state.models).map(([m, s]) => [m.includes(':') ? m : `claude:${m}`, s])); // before 0.10: Claude's only
ai.setup(data);
ai.usage.onSpent = tokens => {
  const day = new Date().toDateString();
  if (state.spent.day !== day) state.spent = { day, tokens: 0 };
  state.spent.tokens += tokens;
  saveState();
};
// What is about chats — names, texts — is not kept plain: these eight lie in texts.bin, encrypted (sealed.ts), the rest in state.json. Encryption
// works only once the app is ready, so they are read then, before any other module's turn (this file is loaded first).
const TEXTS = ['drafts', 'seen', 'asked', 'summaries', 'decisions', 'calls', 'autoSend', 'aiKept'] as const, BIN = file('texts.bin');
const texts = () => Object.fromEntries(TEXTS.map(k => [k, state[k]]));
let written: string | null | undefined; // the texts as last written; undefined: not read yet; null: Windows cannot encrypt, in memory only
let held = false;
export const textsOpen = () => written !== undefined; // not: held by another program, or before the start
const idle = (cards: Record<string, Draft> = {}) => { for (const d of Object.values(cards)) delete d.busy; }; // a run cut short by a restart
idle(state.drafts);
const plainCards = new Set(Object.keys(state.drafts)); // state.json's own: of the same number, the newer of a kept one
// kept, then what state.json had: 0.37.0 kept them there, and after a step back to it those are the newer. An equal item of a list once: a
// stop between the two writes leaves the same in both
const joined = (kept: unknown, now: object) => (Array.isArray(now) ? [...new Map([...(kept as unknown[] | undefined ?? []), ...now].map(x => [JSON.stringify(x), x])).values()] : { ...(kept as object), ...now });
function openTexts(): boolean {
  if (written !== undefined) return true;
  if (!safeStorage.isEncryptionAvailable()) { written = null; log('state: Windows cannot encrypt here: the cards and summaries last till the app stops'); }
  else try {
    const kept = fs.existsSync(BIN) ? readSealed(BIN) : {};
    idle(kept.drafts);
    // a card made while they did not read may have a kept one's number (a save cut short before): the kept one, which nothing here knows yet, gets another
    let free = Math.max(state.nextDraft, ...Object.keys({ ...kept.drafts, ...state.drafts }).map(n => +n + 1));
    for (const n of Object.keys(state.drafts)) if (!plainCards.has(n) && kept.drafts?.[n]) kept.drafts[free++] = kept.drafts[n];
    Object.assign(state, Object.fromEntries(TEXTS.map(k => [k, joined(kept[k], state[k])])));
    // the counter lies in the other file: a stop between the two writes, or that one lost, would give a waiting card's number to a new one
    state.nextDraft = Math.max(state.nextDraft, ...Object.keys(state.drafts).map(n => +n + 1));
    written = '';
  } catch (e) {
    const { code, name } = e as NodeJS.ErrnoException;
    if (code) { // tried again at the next save
      if (!held) log(`state: the kept texts do not read yet (${code}): the cards and summaries are not saved till they do`);
      held = true;
      return false;
    }
    try { fs.renameSync(BIN, file('texts.bad.bin')); } catch { /* written over then */ }
    log(`state: the kept texts not readable (${name}), put aside as texts.bad.bin`); // the name alone: a JSON error quotes the text
    written = '';
  }
  tidy();
  return true;
}
function tidy() {
  // cards saved before kind: its four flags (an answer joined to a nudge had both incoming and nudge: it is incoming)
  for (const d of Object.values(state.drafts) as (Draft & Partial<Record<'incoming' | 'fyi' | 'improve' | 'nudge', boolean>>)[]) if (!d.kind) {
    d.kind = d.improve ? 'improve' : d.incoming ? (d.fyi ? 'fyi' : 'incoming') : d.nudge ? 'nudge' : 'request';
    delete d.incoming; delete d.fyi; delete d.improve; delete d.nudge;
  }
  // cards the old "AI sorts" held back: the hourly round-up is gone, so those still waiting come as the "while it was quiet" card
  // (watcher.ts remind)
  for (const d of Object.values(state.drafts) as (Draft & { held?: boolean })[]) if (d.held) { delete d.held; if (d.status === 'pending') d.hushed = true; }
  // the state stays small: handled cards a week, the last message seen of the 300 latest chats
  for (const [n, d] of Object.entries(state.drafts)) if (d.status !== 'pending' && Date.now() - d.at > 7 * 86_400_000) delete state.drafts[n];
  state.seen = Object.fromEntries(Object.entries(state.seen).slice(-300));
  state.calls = state.calls.filter(c => Date.now() - c.start < 60 * 86_400_000); // a whole past month stays
}
export const saveState = () => {
  if (!app.isReady() || (!openTexts() && moving)) return; // moving: state.json has the only copy of them
  const own = texts(), now = JSON.stringify(own);
  if (written != null && now !== written) { writeSealed(BIN, own); written = now; } // first: state.json loses them only once they are here
  writeJson('state.json', { ...state, ...Object.fromEntries(TEXTS.map(k => [k, undefined])) });
};
const moving = TEXTS.some(k => Object.keys(state[k]).length); // else nothing is written at the start: a first one is told by no state.json (firstRun)
void app.whenReady().then(() => {
  // held for a moment (an antivirus, a backup): a second of tries in this same turn, the other modules ask for the cards right after it
  for (let n = 0; !openTexts() && n < 10; n++) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
  if (moving) saveState();
}).catch(e => log('state: not saved at the start:', errorText(e)));
export const waiting = () => Object.entries(state.drafts).filter(([, d]) => d.status === 'pending'); // snoozed ones too
// The cards in the answers window: a snoozed one stays out until its time
export const pending = () => waiting().filter(([, d]) => !(d.remindAt && d.remindAt > Date.now()))
  .map(([n, { context, ...d }]) => ({ n, ...d })); // the transcript stays in the main process

const tokenFile = file('token.txt');
// a missing or short token (hand-made) is replaced: 48 hex characters
if (!fs.existsSync(tokenFile) || fs.readFileSync(tokenFile, 'utf8').trim().length < 32) { fs.mkdirSync(data, { recursive: true }); fs.writeFileSync(tokenFile, crypto.randomBytes(24).toString('hex')); }
export const TOKEN = fs.readFileSync(tokenFile, 'utf8').trim();

// One page = one thing at a time. fn is called with nothing: then(fn) would hand it the task before's result
// (serial(store.readChats) took it for its onDiffer).
let chain: Promise<unknown> = Promise.resolve();
export const serial = <T>(fn: () => Promise<T>): Promise<T> => { const r = chain.then(() => fn()); chain = r.catch(() => {}); return r; };

export const preload = path.join(__dirname, 'preload.js');

// Icons at 1×, 1.5× and 2× so the tray stays sharp at any display scaling.
export function image(size: number, opts?: Parameters<typeof icon.draw>[1]) {
  const img = nativeImage.createFromBuffer(icon.png(size, opts), { scaleFactor: 1 });
  for (const scale of [1.5, 2]) img.addRepresentation({ scaleFactor: scale, buffer: icon.png(Math.round(size * scale), opts) });
  return img;
}
export const APP_ICON = image(64);
export const APP_ICON_URL = `data:image/png;base64,${icon.png(72).toString('base64')}`;
