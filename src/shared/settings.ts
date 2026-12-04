// Every setting once: its kind, default, allowed values or check, its texts and where it shows. The main process takes
// the type, the defaults, the check (updateSettings) and the old-file fixes from here; the settings page takes its rows.
// No imports: tsc compiles it for the main process, Vite bundles the same source into the pages.

// short: the note's short form, `note` its whole text; whenOn: the note shows only while the switch is on
type Text = { name: string; note?: string; short?: string; ph?: string; whenOn?: true };
type Choice<V extends string> = { value: V; key?: string; label?: string }; // key: a text key; label: a name as it is (a language, a product)
type Ai = 'ready' | 'on'; // hidden without a ready AI (data-ai), or while "Do not use AI" is on (data-ai-on)
export type Entry =
  | { kind: 'switch'; default: boolean; text: Text; ai?: Ai }
  | { kind: 'text'; default: string; text: Text; ai?: Ai; max: number; long?: true; pattern?: RegExp }
  | { kind: 'time'; default: string; text: Text; ai?: Ai }
  | { kind: 'choice'; default: string; text: Text; ai?: Ai; choices: readonly Choice<string>[] }
  | { kind: 'model'; default: string; text: Text; ai?: Ai } // one of the models the AIs ready offer (main: usable())
  | { kind: 'agent'; default: string; text: Text; ai?: Ai }; // '' or an agent found on this computer (main: detectAgents())

const on = (d: boolean, text: Text, ai?: Ai) => ({ kind: 'switch' as const, default: d, text, ai });
const text = (max: number, text: Text, o: { long?: true; pattern?: RegExp; ai?: Ai } = {}) => ({ kind: 'text' as const, default: '', max, text, ...o });
const time = (text: Text, d = '') => ({ kind: 'time' as const, default: d, text });
const choice = <const V extends string>(choices: readonly Choice<V>[], d: NoInfer<V> | '', text: Text, ai?: Ai) => ({ kind: 'choice' as const, default: d, choices, text, ai });
const model = (d: string) => ({ kind: 'model' as const, default: d, text: { name: 'set.model' }, ai: 'ready' as const });
const keys = <const V extends string>(prefix: string, values: readonly V[]) => values.map(value => ({ value, key: `${prefix}${value}` }));
const REMIND = [{ value: '', key: 'set.remindNever' }, ...keys('set.remind', ['60', '240', '1440'] as const)];
// the status schedule's windows (schedule.ts, presence.ts): Teams' status categories; '' leaves the window off
const STATUS = [{ value: '', key: 'set.status.none' }, ...keys('set.status.', ['BeRightBack', 'Away', 'Offline'] as const)];
const SCHEDULE = { name: 'set.statusSchedule', short: 'set.statusScheduleShort', note: 'set.statusScheduleNote' };

export const SCHEMA = {
  // what the AI does with a new message; the notification itself always comes
  wakeMode: choice(keys('set.wake.', ['notify', 'drafts', 'monitor'] as const), 'notify', { name: 'set.action', note: 'set.note.{value}' }, 'ready'),
  draftModel: model('claude:claude-haiku-5-5'),
  summaryModel: model('claude:claude-opus-5-5'),
  label: on(true, { name: 'set.label' }, 'ready'),
  autostart: on(false, { name: 'set.autostart' }),
  summaryBackground: on(true, { name: 'set.summaryBackground' }),
  style: text(3000, { name: 'set.styleNote', ph: 'set.stylePlaceholder' }, { long: true, ai: 'ready' }),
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
  // where web links from Teams and the cards open: '' a window of the app, 'browser' the default browser
  links: choice([{ value: '', key: 'set.linksApp' }, { value: 'browser', key: 'set.linksBrowser' }] as const, '', { name: 'set.links', note: 'set.linksNote' }),
  // the button of Teams' Office menu (the dotted grid top left); false hides it
  officeMenu: on(true, { name: 'set.officeMenu', note: 'set.officeMenuNote' }),
  activity: on(true, { name: 'set.activity' }), // mentions in channels, from Teams' Activity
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
  projectDir: text(500, { name: 'set.projectDir' }, { ai: 'on' }),
  projectAsk: on(false, { name: 'set.projectAsk' }, 'on'),
  handoffKeep: choice(keys('set.keep', ['1', '24', '168'] as const), '24', { name: 'set.handoffKeep', note: 'set.handoffNote' }, 'on'),
  // which cards come over a full-screen app (filters.screenBusy): calls (none), urgent, all
  fullScreen: choice([{ value: 'calls', key: 'set.fullCalls' }, { value: 'urgent', key: 'set.fullUrgent' }, { value: 'all', key: 'set.fullAll' }] as const,
    'urgent', { name: 'set.fullScreen', note: 'set.fullScreenNote' }),
  // what Teams says of the user (presence.ts): '' available while the computer is in use, as Teams desktop; 'always' always
  presence: choice([{ value: '', key: 'set.presenceComputer' }, { value: 'always', key: 'set.presenceAlways' }] as const, '', { name: 'set.presence', note: 'set.presenceNote' }),
  // the status Soroka sets in Teams for these hours, until their end (presence.ts); one row (StatusSchedule.vue)
  lunchFrom: time(SCHEDULE, '13:00'),
  lunchTo: time(SCHEDULE, '14:00'),
  lunchStatus: choice(STATUS, '', SCHEDULE),
  offWorkFrom: time(SCHEDULE, '19:00'),
  offWorkTo: time(SCHEDULE, '09:00'),
  offWorkStatus: choice(STATUS, '', SCHEDULE),
  // a weak connection in a call: others' video off, once a call (calls.ts popOutCall)
  poorNetVideo: on(true, { name: 'set.poorNetVideo', note: 'set.poorNetVideoNote' }),
} satisfies Record<string, Entry>;

export type Key = keyof typeof SCHEMA;
export type Settings = { [K in Key]: (typeof SCHEMA)[K]['kind'] extends 'switch' ? boolean : string };
// the sites "Open in AI chat" may open (ai.WEB has exactly these)
export type WebChat = Exclude<(typeof SCHEMA)['webChat']['choices'][number]['value'], ''>;
export const DEFAULTS = Object.fromEntries(Object.entries(SCHEMA).map(([k, e]) => [k, e.default])) as Settings;

// What only the main process knows: the models the AIs ready offer, the agents found here. Asked only for their own kind.
export type Context = { models(): string[]; agents(): string[] };
export function validate(key: string, value: unknown, ctx: Context): boolean {
  if (!Object.hasOwn(SCHEMA, key)) return false; // not "constructor" and the like, which every object has
  const e = (SCHEMA as Record<string, Entry>)[key];
  switch (e.kind) {
    case 'switch': return typeof value === 'boolean';
    case 'text': return typeof value === 'string' && value.length <= e.max && (!e.pattern || value === '' || e.pattern.test(value));
    case 'time': return value === '' || (typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value));
    case 'choice': return e.choices.some(c => c.value === value);
    case 'model': return typeof value === 'string' && ctx.models().includes(value);
    case 'agent': return value === '' || (typeof value === 'string' && ctx.agents().includes(value));
  }
}

// settings.json as saved by any version: over the defaults, with the old forms brought up to date. Nothing is checked on
// load: a key unknown or a value of a wrong type stays as it is, as it always did.
const ALIASES: Record<string, string> = { haiku: 'claude-haiku-5-5', sonnet: 'claude-sonnet-5-5' }; // draftModel before 0.4.4
export function migrate(raw: Record<string, unknown>): Settings {
  const s = { ...DEFAULTS, ...raw } as Settings;
  s.draftModel = ALIASES[s.draftModel] ?? s.draftModel;
  for (const k of ['draftModel', 'summaryModel'] as const) if (!s[k].includes(':')) s[k] = `claude:${s[k]}`; // before 0.10 every model was Claude's
  if (!SCHEMA.wakeMode.choices.some(c => c.value === s.wakeMode)) s.wakeMode = 'notify'; // "off" and "loop" before 0.5.3
  return s;
}
