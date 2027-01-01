// Every setting once: its kind, default, allowed values or check, its texts and where it shows. The main process takes
// the type, the defaults, the check (updateSettings) and the old-file fixes from here; the settings page takes its rows.
// No imports: tsc compiles it for the main process, Vite bundles the same source into the pages.

// short: the note's short form, `note` its whole text; whenOn: the note shows only while the switch is on
type Text = { name: string; note?: string; short?: string; ph?: string; whenOn?: true };
type Choice<V extends string> = { value: V; key?: string; label?: string }; // key: a text key; label: a name as it is (a language, a product)
type Ai = 'ready' | 'on'; // hidden without a ready AI (data-ai), or while "Do not use AI" is on (data-ai-on)
// Teams' status categories the schedule may set (schedule.ts, teams.ts STATUS_AT), as its Duration panel names them
export type StatusCategory = 'BeRightBack' | 'Away' | 'Offline' | 'DoNotDisturb';
// A window of the status schedule: the weekdays it applies on (JavaScript's: 0 Sunday … 6 Saturday), its times (HH:MM or
// '': off) and the status ('': off)
export type StatusWindow = { days: number[]; from: string; to: string; status: '' | StatusCategory };
export const WINDOWS_MAX = 10;
// Where Soroka takes questions (takes.ts): a channel, a group chat or a one-on-one, its id as Teams names it and the name it had when it was
// added. does: what it writes there by itself, none until the user turns it on: 'mark' «taken» alone, 'own' the answer too; never in a one-on-one.
// wait: the seconds somebody else has to take it first, not for a one-on-one; perDay: how many questions a day from there
export type TakeChannel = { id: string; title: string; does?: 'mark' | 'own'; wait?: number; perDay?: number };
export const TAKE_WAITS = [0, 30, 60, 120, 300], TAKE_LIMITS = [3, 5, 10, 20, 50, 100];
export const takeWait = (c?: TakeChannel) => c?.wait ?? 60, takeLimit = (c: Pick<TakeChannel, 'id' | 'perDay'>) => c.perDay ?? (takeKind(c.id) === 'direct' ? 20 : 10);
export const CHANNELS_MAX = 50;
export const CHANNEL_ID = /^19:[\w.-]{1,200}@thread\.(?:tacv2|skype)$/;
export const takeKind = (id: string) => (CHANNEL_ID.test(id) ? 'channel' : /^19:[\w.-]{1,200}@thread\.v2$/.test(id) ? 'group' : /^19:[\w.-]{1,200}@unq\.gbl\.spaces$/.test(id) ? 'direct' : '');
export const hasWords = (s: string) => /[\p{L}\p{N}]/u.test(s);
export const writesItself = (s: Pick<Settings, 'aiOff' | 'takeChannels'>) => !s.aiOff && !!s.takeChannels?.some(c => c.does); // Soroka may write somewhere with no click (takes.ts)
export type Entry =
  | { kind: 'switch'; default: boolean; text: Text; ai?: Ai }
  | { kind: 'text'; default: string; text: Text; ai?: Ai; max: number; long?: true; pattern?: RegExp }
  | { kind: 'time'; default: string; text: Text; ai?: Ai }
  | { kind: 'choice'; default: string; text: Text; ai?: Ai; choices: readonly Choice<string>[] }
  | { kind: 'model'; default: string; text: Text; ai?: Ai } // one of the models the AIs ready offer (main: usable())
  | { kind: 'agent'; default: string; text: Text; ai?: Ai } // '' or an agent found on this computer (main: detectAgents())
  | { kind: 'windows'; default: StatusWindow[]; text: Text; ai?: Ai } // the status schedule (StatusSchedule.vue draws it)
  | { kind: 'days'; default: number[]; text: Text; ai?: Ai } // weekdays, as a window's
  | { kind: 'channels'; default: TakeChannel[]; text: Text; ai?: Ai }; // Takes.vue draws them

const on = (d: boolean, text: Text, ai?: Ai) => ({ kind: 'switch' as const, default: d, text, ai });
const text = (max: number, text: Text, o: { long?: true; pattern?: RegExp; ai?: Ai } = {}) => ({ kind: 'text' as const, default: '', max, text, ...o });
const time = (text: Text, d = '') => ({ kind: 'time' as const, default: d, text });
const choice = <const V extends string>(choices: readonly Choice<V>[], d: NoInfer<V> | '', text: Text, ai?: Ai) => ({ kind: 'choice' as const, default: d, choices, text, ai });
const model = (d: string, name: string) => ({ kind: 'model' as const, default: d, text: { name }, ai: 'ready' as const });
const keys = <const V extends string>(prefix: string, values: readonly V[]) => values.map(value => ({ value, key: `${prefix}${value}` }));
const REMIND = [{ value: '', key: 'set.remindNever' }, ...keys('set.remind', ['60', '240', '1440'] as const)];
// the status schedule's windows (schedule.ts, presence.ts): Teams' status categories; '' leaves the window off
export const STATUS = [{ value: '', key: 'set.status.none' }, ...keys('set.status.', ['BeRightBack', 'Away', 'Offline', 'DoNotDisturb'] as const satisfies readonly StatusCategory[])];
const SCHEDULE = { name: 'set.statusSchedule', short: 'set.statusScheduleShort', note: 'set.statusScheduleNote' };
// A call's key (calls.ts callKeys), as Electron names it: Ctrl, Alt or Win (Super) — one at least — in this order with
// Shift, and a letter, a digit or F1–F24. Held only while a call window is open; '' turns it off.
const CALL_KEY = /^(?=Ctrl\+|Alt\+|(?:Shift\+)?Super\+)(?:Ctrl\+)?(?:Alt\+)?(?:Shift\+)?(?:Super\+)?(?:[A-Z0-9]|F(?:[1-9]|1\d|2[0-4]))$/;
const callKey = (d: string, name: string) => ({ kind: 'text' as const, default: d, max: 40, text: { name }, pattern: CALL_KEY });
const WEEKDAYS = [1, 2, 3, 4, 5];

export const SCHEMA = {
  // what the AI does with a new message; the notification itself always comes
  wakeMode: choice(keys('set.wake.', ['notify', 'drafts', 'monitor'] as const), 'notify', { name: 'set.action', note: 'set.note.{value}' }, 'ready'),
  draftModel: model('claude:claude-haiku-5-5', 'set.modelReplies'),
  summaryModel: model('claude:claude-opus-5-6', 'set.modelSummary'),
  label: on(true, { name: 'set.label' }, 'ready'),
  autostart: on(false, { name: 'set.autostart' }),
  summaryBackground: on(true, { name: 'set.summaryBackground' }),
  style: text(3000, { name: 'set.styleNote', ph: 'set.stylePlaceholder' }, { long: true, ai: 'ready' }),
  // how the user answers at work: the agent gets it with a hand-off (agentuse.ts)
  workStyle: text(3000, { name: 'set.workStyle', ph: 'set.workStylePh' }, { long: true, ai: 'ready' }),
  // what goes into a channel post's thread at the press on «↗ Агент» (agentuse.ts writeMark); '' = post.taken
  takenText: text(200, { name: 'set.taken', note: 'set.takenNote', ph: 'post.taken' }, { ai: 'on' }),
  // '' = the system's language, resolved at start (main.ts); the page offers the three
  language: choice([{ value: 'uk', label: 'Українська' }, { value: 'en', label: 'English' }, { value: 'ru', label: 'Русский' }] as const, '', { name: 'set.language' }),
  onlyFrom: text(1000, { name: 'set.onlyFrom', ph: 'set.onlyFromPh' }),
  keywords: text(1000, { name: 'set.keywords', ph: 'set.keywordsPh' }),
  quietFrom: time({ name: 'set.quiet', note: 'set.quietNote' }),
  quietTo: time({ name: 'set.quiet', note: 'set.quietNote' }),
  digestAt: time({ name: 'set.digest', note: 'set.digestNote' }),
  jiraUrl: text(200, { name: 'set.jira', ph: 'set.jiraPh' }, { pattern: /^https:\/\/[^\s/]+(\/\S*)?$/ }),
  muteFrom: text(1000, { name: 'set.muteFrom', ph: 'set.muteFromPh' }),
  groups: on(false, { name: 'set.groups', note: 'set.groupsNote' }),
  quietDnd: on(true, { name: 'set.quietDnd' }),
  tones: text(3000, { name: 'set.tones', note: 'set.tonesNote', ph: 'set.tonesPh' }, { long: true, ai: 'ready' }),
  // minutes a personal message may wait for an answer before a reminder; '' = never
  remindAfter: choice(REMIND, '240', { name: 'set.remindPersonal', note: 'set.remindNote' }),
  // the same for the user's own question that nobody answered
  followUpAfter: choice(REMIND, '240', { name: 'set.followUp', short: 'set.followUpShort', note: 'set.followUpNote' }),
  quickReplies: text(500, { name: 'set.quick', short: 'set.quickShort', note: 'set.quickNote', ph: 'quick.default' }, { long: true }),
  triage: on(false, { name: 'set.triage', short: 'set.triageShort', note: 'set.triageNote' }, 'ready'),
  // the model "AI marks…" asks (watcher.ts triage): a fast one will do, one word a message
  triageModel: { ...model('claude:claude-haiku-5-5', 'set.triageModel'), text: { name: 'set.triageModel', note: 'set.triageModelNote' } },
  // where web links from Teams and the cards open: '' a window of the app, 'browser' the default browser
  links: choice([{ value: '', key: 'set.linksApp' }, { value: 'browser', key: 'set.linksBrowser' }] as const, '', { name: 'set.links', note: 'set.linksNote' }),
  // the button of Teams' Office menu (the dotted grid top left); false hides it
  officeMenu: on(true, { name: 'set.officeMenu', note: 'set.officeMenuNote' }),
  activity: on(true, { name: 'set.activity' }), // mentions in channels, from Teams' Activity
  // the sound of a card (toast.ts ding): for the user's own (a personal message, a mention of them), for every card, or none
  cardSound: choice(keys('set.sound.', ['important', 'all', 'off'] as const), 'important', { name: 'set.cardSound', note: 'set.cardSoundNote' }),
  // '' = the system's
  theme: choice([{ value: '', key: 'set.themeSystem' }, { value: 'light', key: 'set.themeLight' }, { value: 'dark', key: 'set.themeDark' }] as const, '', { name: 'set.theme', note: 'set.themeNote' }),
  aiSkip: text(1000, { name: 'set.aiSkip', short: 'set.aiSkipShort', note: 'set.aiSkipNote', ph: 'set.aiSkipPh' }, { ai: 'ready' }),
  // the site "Open in AI chat" opens; '' = the one of the model's provider, else claude.ai
  webChat: choice([{ value: '', key: 'set.webAuto' }, { value: 'claude', label: 'Claude' }, { value: 'chatgpt', label: 'ChatGPT' }, { value: 'gemini', label: 'Gemini' },
    { value: 'm365', label: 'Microsoft 365 Copilot' }, { value: 'github', label: 'GitHub Copilot' }] as const, '', { name: 'set.webChat', note: 'set.webNote' }, 'on'),
  aiOff: on(false, { name: 'set.aiOff', note: 'set.aiOffNote', whenOn: true }), // no AI at all: the app only notifies, no AI program starts
  // the user's AI agent a card's chat goes to (agents.ts), '' = none chosen; projectDir: the folder it opens in, or
  // projectAsk: a folder picked each time; handoffKeep: hours the files handed over to it stay (a day: a request left in
  // the agent's field still finds its chat.md)
  agent: { kind: 'agent' as const, default: '', text: { name: 'set.agent' }, ai: 'on' as const },
  // agentAccess: Soroka's MCP server (`Soroka.exe --mcp`) added to the AI programs found (agentAccess.ts); off: taken out
  agentAccess: on(false, { name: 'set.agentAccess', note: 'set.agentAccessNote' }, 'on'),
  projectDir: text(500, { name: 'set.projectDir' }, { ai: 'on' }),
  projectAsk: on(false, { name: 'set.projectAsk' }, 'on'),
  handoffKeep: choice(keys('set.keep', ['1', '24', '168'] as const), '24', { name: 'set.handoffKeep', note: 'set.handoffNote' }, 'on'),
  // questions about the code answered on a card by Claude Code, looked up with no click (takes.ts); takePerDay: its looks a day, in all of them together
  takeChannels: { kind: 'channels' as const, default: [] as TakeChannel[], text: { name: 'set.takeChannels', note: 'set.takeChannelsNote' }, ai: 'on' as const },
  takePerDay: choice([{ value: '5', label: '5' }, { value: '10', label: '10' }, { value: '20', label: '20' }, { value: '50', label: '50' }, { value: '100', label: '100' }] as const, '50', { name: 'set.takePerDay', note: 'set.takePerDayNote' }, 'on'),
  // which cards come over a full-screen app (filters.screenBusy): calls (none), urgent, all
  fullScreen: choice([{ value: 'calls', key: 'set.fullCalls' }, { value: 'urgent', key: 'set.fullUrgent' }, { value: 'all', key: 'set.fullAll' }] as const,
    'urgent', { name: 'set.fullScreen', note: 'set.fullScreenNote' }),
  // what Teams says of the user (presence.ts): '' available while the computer is in use, as Teams desktop; 'always' always
  presence: choice([{ value: '', key: 'set.presenceComputer' }, { value: 'always', key: 'set.presenceAlways' }] as const, '', { name: 'set.presence', note: 'set.presenceNote' }),
  // the weekdays Soroka touches the status on at all (presence.ts); on the others Teams is left to itself (Presence.vue)
  presenceDays: { kind: 'days' as const, default: WEEKDAYS, text: { name: 'set.presenceDays' } },
  // the status Soroka sets in Teams for these days and hours, until their end (presence.ts); one row (StatusSchedule.vue)
  statusWindows: { kind: 'windows' as const, text: SCHEDULE, default: [
    { days: WEEKDAYS, from: '13:00', to: '14:00', status: '' }, { days: WEEKDAYS, from: '19:00', to: '09:00', status: '' }] as StatusWindow[] },
  // a weak connection in a call: others' video off, once a call (calls.ts popOutCall)
  poorNetVideo: on(true, { name: 'set.poorNetVideo', note: 'set.poorNetVideoNote' }),
  // Win+L in a call: the user's microphone, camera and shared screen off (callLock.ts)
  lockMedia: on(false, { name: 'set.lockMedia', note: 'set.lockMediaNote' }),
  // the controls of the user's own share at the screen's edge (ownShare.ts, web/sharing)
  shareLook: choice(keys('set.shareLook.', ['tab', 'card', 'panel'] as const), 'tab', { name: 'set.shareLook', note: 'set.shareLookNote' }),
  // how the call window comes and goes (calls.ts popOutCall, callMotion.ts): in the main window's place, out of the button
  // the call started from, out of the tray icon, or at once
  callMotion: choice(keys('set.callMotion.', ['main', 'button', 'tray', 'off'] as const), 'main', { name: 'set.callMotion', note: 'set.callMotionNote' }),
  // a call in a window Teams opens for it itself (callMode.ts), the chats staying in the main one; off: the page moves (popOutCall)
  teamsCallWindow: on(true, { name: 'set.teamsCallWindow', note: 'set.teamsCallWindowNote' }),
  // auto: by the computer's memory (base.ts lowMemory); read at the start
  saveMemory: choice(keys('set.saveMemory.', ['auto', 'on', 'off'] as const), 'auto', { name: 'set.saveMemory', note: 'set.saveMemoryNote' }),
  // the keys of Teams' desktop app in place of its web page's, and its arrows back and forward (callMode.ts)
  desktopKeys: on(true, { name: 'set.desktopKeys', note: 'set.desktopKeysNote' }),
  // a card a minute before a recurring meeting the user joined in 4 weeks (calls.ts meetingLook)
  meetingCard: on(true, { name: 'set.meetingCard', note: 'set.meetingCardNote' }),
  // a short card for a new letter of the work mail with the user in «To» (letters.ts)
  mailLetters: on(true, { name: 'set.mailLetters', note: 'set.mailLettersNote' }),
  // the microphone and the camera of a call from any program (calls.ts callKeys; set in Keys.vue, CallKey.vue)
  micKey: callKey('Ctrl+Alt+M', 'set.keyMic'),
  cameraKey: callKey('', 'set.keyCamera'),
} satisfies Record<string, Entry>;

export type Key = keyof typeof SCHEMA;
type Kind<K extends Key> = (typeof SCHEMA)[K]['kind'];
export type Settings = { [K in Key]: Kind<K> extends 'switch' ? boolean : Kind<K> extends 'windows' ? StatusWindow[] : Kind<K> extends 'days' ? number[] : Kind<K> extends 'channels' ? TakeChannel[] : string };
export type ScalarKey = { [K in Key]: Settings[K] extends string | boolean ? K : never }[Key]; // the ones a single field shows (useField)
// the sites "Open in AI chat" may open (ai.WEB has exactly these)
export type WebChat = Exclude<(typeof SCHEMA)['webChat']['choices'][number]['value'], ''>;
export const DEFAULTS = Object.fromEntries(Object.entries(SCHEMA).map(([k, e]) => [k, e.default])) as Settings;

// What only the main process knows: the models the AIs ready offer, the agents found here. Asked only for their own kind.
export type Context = { models(): string[]; agents(): string[] };
const isTime = (v: unknown) => v === '' || (typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v));
const isDays = (v: unknown) => Array.isArray(v) && v.every(d => Number.isInteger(d) && d >= 0 && d <= 6) && new Set(v).size === v.length;
const isPlace = (c: any) => c && typeof c === 'object' && typeof c.id === 'string' && !!takeKind(c.id) && typeof c.title === 'string' && !!c.title && c.title.length <= 200
  && Object.keys(c).every(k => k === 'id' || k === 'title' || (k === 'perDay' ? TAKE_LIMITS.includes(c.perDay) : takeKind(c.id) !== 'direct' && (k === 'does' ? ['mark', 'own'].includes(c.does) : k === 'wait' && TAKE_WAITS.includes(c.wait))));
const isChannels = (v: unknown) => Array.isArray(v) && v.length <= CHANNELS_MAX && new Set(v.map(c => c?.id)).size === v.length && v.every(isPlace);
const WINDOW_KEYS = 'days,from,status,to';
const isWindow = (w: unknown) => typeof w === 'object' && w !== null && !Array.isArray(w) && Object.keys(w).sort().join() === WINDOW_KEYS
  && isDays((w as StatusWindow).days) && isTime((w as StatusWindow).from) && isTime((w as StatusWindow).to) && STATUS.some(c => c.value === (w as StatusWindow).status);
// The keys of a keydown as a call key (CALL_KEY), or null: only modifiers so far, another key, or no Ctrl, Alt or Win
export function callKeyOf(e: { code: string; ctrlKey: boolean; altKey: boolean; shiftKey: boolean; metaKey: boolean }): string | null {
  const m = /^(?:Key([A-Z])|Digit(\d)|(F\d{1,2}))$/.exec(e.code);
  if (!m) return null;
  const key = [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Super', m[1] ?? m[2] ?? m[3]].filter(Boolean).join('+');
  return CALL_KEY.test(key) ? key : null;
}
export function validate(key: string, value: unknown, ctx: Context): boolean {
  if (!Object.hasOwn(SCHEMA, key)) return false; // not "constructor" and the like, which every object has
  const e = (SCHEMA as Record<string, Entry>)[key];
  switch (e.kind) {
    case 'switch': return typeof value === 'boolean';
    case 'text': return typeof value === 'string' && value.length <= e.max && (!e.pattern || value === '' || e.pattern.test(value));
    case 'time': return isTime(value);
    case 'choice': return e.choices.some(c => c.value === value);
    case 'model': return typeof value === 'string' && ctx.models().includes(value);
    case 'agent': return value === '' || (typeof value === 'string' && ctx.agents().includes(value));
    case 'days': return isDays(value);
    case 'channels': return isChannels(value);
    case 'windows': return Array.isArray(value) && value.length <= WINDOWS_MAX && value.every(isWindow);
  }
}

// settings.json as saved by any version: over the defaults, with the old forms brought up to date. Nothing is checked on
// load: a key unknown or a value of a wrong type stays as it is, as it always did.
const ALIASES: Record<string, string> = { haiku: 'claude-haiku-5-5', sonnet: 'claude-sonnet-5-6' }; // draftModel before 0.4.4
export function migrate(raw: Record<string, unknown>): Settings {
  const s = { ...DEFAULTS, ...raw } as Settings;
  s.draftModel = ALIASES[s.draftModel] ?? s.draftModel;
  for (const k of ['draftModel', 'summaryModel'] as const) if (!s[k].includes(':')) s[k] = `claude:${s[k]}`; // before 0.10 every model was Claude's
  if (!SCHEMA.wakeMode.choices.some(c => c.value === s.wakeMode)) s.wakeMode = 'notify'; // "off" and "loop" before 0.5.3
  // the two fixed windows of 0.34.0 (lunch, after work) become the first two of the list, every day as they were
  const old = s as Record<string, unknown>, OLD = ['lunchFrom', 'lunchTo', 'lunchStatus', 'offWorkFrom', 'offWorkTo', 'offWorkStatus'];
  if (!('statusWindows' in raw) && OLD.some(k => k in raw)) {
    const o = { lunchFrom: '13:00', lunchTo: '14:00', lunchStatus: '', offWorkFrom: '19:00', offWorkTo: '09:00', offWorkStatus: '', ...raw } as Record<string, string>;
    const all = [0, 1, 2, 3, 4, 5, 6];
    // equal times were off then; now they are a whole day, so such a window stays off
    const status = (from: string, to: string, st: string) => (from === to ? '' : st) as StatusWindow['status'];
    s.statusWindows = [{ days: all, from: o.lunchFrom, to: o.lunchTo, status: status(o.lunchFrom, o.lunchTo, o.lunchStatus) },
      { days: [...all], from: o.offWorkFrom, to: o.offWorkTo, status: status(o.offWorkFrom, o.offWorkTo, o.offWorkStatus) }];
  }
  for (const k of OLD) delete old[k];
  // one wrong entry would have every change of the list refused
  s.takeChannels = (Array.isArray(s.takeChannels) ? s.takeChannels : []).map(c => (c && takeKind(String(c.id)) === 'direct' ? { id: c.id, title: c.title, ...(c.perDay && { perDay: c.perDay }) } : c))
    .filter((c, n, all) => isPlace(c) && all.findIndex(x => x?.id === c.id) === n).slice(0, CHANNELS_MAX);
  return s;
}
