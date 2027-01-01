import { describe, expect, test } from 'vitest';
import { SCHEMA, DEFAULTS, takeKind, takeLimit, takeWait, validate, migrate, callKeyOf, writesItself } from '../src/shared/settings';
import { LANGS } from '../src/i18n';

const ctx = { models: () => [DEFAULTS.draftModel, DEFAULTS.summaryModel], agents: () => ['codex'] };
const choices = (key: keyof typeof SCHEMA) => {
  const e = SCHEMA[key];
  return 'choices' in e ? e.choices.map(c => c.value) : undefined;
};

describe('settings schema', () => {
  test('defaults are unchanged', () => {
    expect(DEFAULTS).toEqual({
      wakeMode: 'notify', draftModel: 'claude:claude-haiku-5-5', summaryModel: 'claude:claude-opus-5-6',
      label: true, autostart: false, summaryBackground: true, style: '', workStyle: '', takenText: '', language: '',
      onlyFrom: '', keywords: '', quietFrom: '', quietTo: '', digestAt: '', jiraUrl: '',
      muteFrom: '', groups: false, quietDnd: true, tones: '', remindAfter: '240', followUpAfter: '240', quickReplies: '', triage: false, triageModel: 'claude:claude-haiku-5-5', links: '', officeMenu: true, activity: true, theme: '', aiSkip: '', webChat: '', aiOff: false,
      agent: '', agentAccess: false, projectDir: '', projectAsk: false, handoffKeep: '24', takeChannels: [], takePerDay: '50', fullScreen: 'urgent', presence: '',
      presenceDays: [1, 2, 3, 4, 5],
      statusWindows: [{ days: [1, 2, 3, 4, 5], from: '13:00', to: '14:00', status: '' }, { days: [1, 2, 3, 4, 5], from: '19:00', to: '09:00', status: '' }],
      poorNetVideo: true, lockMedia: false, meetingCard: true, mailLetters: true, cardSound: 'important', micKey: 'Ctrl+Alt+M', cameraKey: '', callMotion: 'main', teamsCallWindow: true, shareLook: 'tab', desktopKeys: true, saveMemory: 'auto',
    });
  });

  test('every default passes validate', () => {
    // language '' is the system's language, resolved at start (main.ts), as before
    const refused = Object.entries(DEFAULTS).filter(([k, v]) => k !== 'language' && !validate(k, v, ctx)).map(([k]) => k);
    expect(refused).toEqual([]);
  });

  test('each choice setting lists its choices', () => {
    expect(choices('wakeMode')).toEqual(['notify', 'drafts', 'monitor']);
    expect(choices('takePerDay')).toEqual(['5', '10', '20', '50', '100']);
    expect(choices('callMotion')).toEqual(['main', 'button', 'tray', 'off']);
    expect(choices('shareLook')).toEqual(['tab', 'card', 'panel']);
    expect(choices('language')).toEqual(LANGS);
    expect(choices('remindAfter')).toEqual(['', '60', '240', '1440']);
    expect(choices('followUpAfter')).toEqual(['', '60', '240', '1440']);
    expect(choices('theme')).toEqual(['', 'light', 'dark']);
    expect(choices('links')).toEqual(['', 'browser']);
    expect(choices('webChat')).toEqual(['', 'claude', 'chatgpt', 'gemini', 'm365', 'github']);
    expect(choices('handoffKeep')).toEqual(['1', '24', '168']);
    expect(choices('fullScreen')).toEqual(['calls', 'urgent', 'all']);
    expect(choices('presence')).toEqual(['', 'always']);
  });

  test('validate refuses wrong types and too-long text', () => {
    expect(validate('style', 'x'.repeat(3001), ctx)).toBe(false);
    expect(validate('style', 'x'.repeat(3000), ctx)).toBe(true);
    expect(validate('groups', 'yes', ctx)).toBe(false);
    expect(validate('quietFrom', '24:00', ctx)).toBe(false);
    expect(validate('quietFrom', '23:59', ctx)).toBe(true);
    expect(validate('jiraUrl', 'http://x', ctx)).toBe(false);
    expect(validate('jiraUrl', 'https://jira.example.com', ctx)).toBe(true);
    expect(validate('jiraUrl', '', ctx)).toBe(true);
    expect(validate('draftModel', 'claude:claude-sonnet-5-5', ctx)).toBe(false);
    expect(validate('agent', 'cursor', ctx)).toBe(false);
    expect(validate('agent', 'codex', ctx)).toBe(true);
    expect(validate('theme', 'blue', ctx)).toBe(false);
    expect(validate('nope', '', ctx)).toBe(false);
  });

  test('validate: the channels, group chats and people Soroka takes questions in', () => {
    const ok = { id: '19:kasa_1.a-b@thread.tacv2', title: 'Команда каси' }, set = (...v: unknown[]) => validate('takeChannels', v, ctx);
    const many = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `19:${i}@thread.skype`, title: 'x' }));
    const group = { id: '19:0a1b2c@thread.v2', title: 'Команда проєкту' }, person = { id: '19:0a-1b_2c-3d@unq.gbl.spaces', title: 'Олена Приклад' };
    expect([set(), set(ok), set(...many(50)), set({ ...ok, title: 'x'.repeat(200) }), set(ok, group, person)]).toEqual([true, true, true, true, true]);
    expect(set(...many(51))).toBe(false);
    // what Soroka does there by itself: never in a one-on-one
    for (const does of ['mark', 'own']) expect([ok, group, person].map(c => set({ ...c, does })), does).toEqual([true, true, false]);
    expect([ok, group, person, { id: '19:a@thread.skype' }, { id: '48:notes' }].map(c => takeKind(c.id))).toEqual(['channel', 'group', 'direct', 'channel', '']);
    expect([[], [ok], [ok, { ...ok, does: 'mark' as const }]].map(takeChannels => writesItself({ aiOff: false, takeChannels }))).toEqual([false, false, true]);
    expect(writesItself({ aiOff: true, takeChannels: [{ ...ok, does: 'own' }] })).toBe(false);
    // how long it waits for somebody else there, and how many a day: of those offered alone; a person is not waited for
    for (const wait of [0, 30, 60, 120, 300]) expect([ok, group, person].map(c => set({ ...c, wait })), String(wait)).toEqual([true, true, false]);
    for (const perDay of [3, 5, 10, 20, 50, 100]) expect([ok, group, person].map(c => set({ ...c, perDay })), String(perDay)).toEqual([true, true, true]);
    for (const bad of [{ wait: 45 }, { wait: -1 }, { wait: '60' }, { wait: undefined }, { perDay: 0 }, { perDay: 1000 }, { perDay: '10' }, { perDay: null }]) expect(set({ ...ok, ...bad }), JSON.stringify(bad)).toBe(false);
    expect([ok, group, person, { ...ok, wait: 0, perDay: 3 }].map(c => [takeWait(c), takeLimit(c)])).toEqual([[60, 10], [60, 10], [60, 20], [0, 3]]);
    expect(set(ok, { ...ok, title: 'Інша назва' })).toBe(false); // a channel twice
    for (const bad of [{ ...ok, id: '48:notes' }, { ...ok, does: 'send' }, { ...ok, does: undefined }, { ...group, id: '19:a@thread.v2/b' }, { ...person, id: '19:a@unq.gbl.spaces.x' }, { ...ok, id: '19:a/b@thread.tacv2' }, { ...ok, id: ` ${ok.id}` }, { ...ok, id: 1 }, { ...ok, title: '' }, { ...ok, title: 'x'.repeat(201) }, { ...ok, title: 1 },
      { id: ok.id }, { ...ok, own: true }, null, 'x', [ok.id, ok.title]]) expect(set(bad), JSON.stringify(bad)).toBe(false);
    expect(validate('takeChannels', ok, ctx)).toBe(false);
  });

  test('validate: windows and days', () => {
    const ok = { days: [0, 6], from: '00:00', to: '00:00', status: 'DoNotDisturb' };
    expect(validate('statusWindows', [ok], ctx)).toBe(true);
    expect(validate('statusWindows', [], ctx)).toBe(true);
    expect(validate('statusWindows', [{ ...ok, from: '' }], ctx)).toBe(true);
    expect(validate('statusWindows', Array(10).fill(ok), ctx)).toBe(true);
    expect(validate('statusWindows', Array(11).fill(ok), ctx)).toBe(false);
    for (const bad of [{ ...ok, days: [7] }, { ...ok, days: [1, 1] }, { ...ok, days: [1.5] }, { ...ok, days: '1' }, { ...ok, from: '24:00' }, { ...ok, status: 'Busy' },
      { ...ok, extra: 1 }, { days: [1], from: '', to: '' }, null, 'x', [ok]]) expect(validate('statusWindows', [bad], ctx)).toBe(false);
    expect(validate('statusWindows', 'x', ctx)).toBe(false);
    expect(validate('statusWindows', null, ctx)).toBe(false);
    expect(validate('presenceDays', [], ctx)).toBe(true);
    expect(validate('presenceDays', [0, 1, 2, 3, 4, 5, 6], ctx)).toBe(true);
    for (const bad of [[7], [-1], [2, 2], ['1'], 'x', null]) expect(validate('presenceDays', bad, ctx)).toBe(false);
  });

  test('validate: a call key is Ctrl, Alt or Win (Super), in that order with Shift, and one letter, digit or F-key; empty is off', () => {
    for (const v of ['Ctrl+Alt+M', 'Alt+O', 'Ctrl+Shift+F7', 'Super+K', 'Shift+Super+1', 'Ctrl+Alt+Shift+Super+Z', ''])
      expect(validate('micKey', v, ctx), v).toBe(true);
    for (const v of ['M', 'Shift+M', 'Alt+Ctrl+M', 'Ctrl+Ctrl+M', 'Ctrl+Alt', 'Ctrl+Alt+Space', 'Ctrl+Alt+F25', 'ctrl+alt+m', 3])
      expect(validate('cameraKey', v, ctx), String(v)).toBe(false);
  });

  test('callKeyOf: the keys pressed as a call key — none while only modifiers or no Ctrl, Alt or Win is held', () => {
    const k = (code: string, m: { ctrlKey?: boolean; altKey?: boolean; shiftKey?: boolean; metaKey?: boolean } = {}) =>
      callKeyOf({ code, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...m });
    expect(k('KeyM', { ctrlKey: true, altKey: true })).toBe('Ctrl+Alt+M');
    expect(k('Digit7', { metaKey: true, shiftKey: true })).toBe('Shift+Super+7');
    expect(k('F9', { altKey: true })).toBe('Alt+F9');
    expect(k('KeyM', { shiftKey: true })).toBeNull();
    expect(k('AltLeft', { altKey: true, ctrlKey: true })).toBeNull();
    expect(k('Space', { ctrlKey: true })).toBeNull();
  });

  test('validate refuses names every object has', () => {
    for (const k of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) expect(validate(k, '', ctx)).toBe(false);
  });

  test('migrate keeps what today keeps', () => {
    const s = migrate({ draftModel: 'haiku', summaryModel: 'claude-opus-5-5', wakeMode: 'loop', extra: 1, groups: 'x' });
    expect(s.draftModel).toBe('claude:claude-haiku-5-5');
    expect(s.summaryModel).toBe('claude:claude-opus-5-5');
    expect(s.wakeMode).toBe('notify');
    expect((s as Record<string, unknown>).extra).toBe(1);
    expect(s.groups).toBe('x');
    const rest = Object.entries(DEFAULTS).filter(([k]) => !['draftModel', 'summaryModel', 'wakeMode', 'groups'].includes(k));
    for (const [k, v] of rest) expect(s[k as keyof typeof s]).toEqual(v);
  });

  test('migrate: what is no channel, group chat or person of «takes questions» is left out, or no change of the list would be taken', () => {
    const kasa = { id: '19:kasa@thread.tacv2', title: 'Команда каси', does: 'own' as const }, person = { id: '19:a_b@unq.gbl.spaces', title: 'Олена Приклад' };
    const list = migrate({ takeChannels: [{ ...kasa, wait: 0, perDay: 50 }, { ...person, does: 'mark', wait: 30, perDay: 100 }, null, 'x', { id: '48:notes', title: 'Я' }, { ...kasa, title: 'Ще раз' }] }).takeChannels;
    expect(list).toEqual([{ ...kasa, wait: 0, perDay: 50 }, { ...person, perDay: 100 }]);
    expect(validate('takeChannels', list, ctx)).toBe(true);
    expect(migrate({ takeChannels: 'x' }).takeChannels).toEqual([]);
  });

  test('migrate: old windows become two, every day', () => {
    const s = migrate({ lunchFrom: '12:00', lunchTo: '13:00', lunchStatus: 'Away', offWorkFrom: '18:01', offWorkTo: '09:01', offWorkStatus: 'Offline' });
    const all = [0, 1, 2, 3, 4, 5, 6];
    expect(s.statusWindows).toEqual([{ days: all, from: '12:00', to: '13:00', status: 'Away' }, { days: all, from: '18:01', to: '09:01', status: 'Offline' }]);
    expect(['lunchFrom', 'lunchTo', 'lunchStatus', 'offWorkFrom', 'offWorkTo', 'offWorkStatus'].filter(k => k in s)).toEqual([]);
    expect(migrate({ lunchStatus: 'Away' }).statusWindows[1]).toEqual({ days: all, from: '19:00', to: '09:00', status: '' }); // the rest from the old defaults
    const kept = migrate({ statusWindows: [], lunchStatus: 'Away' }); // already new: kept, the old keys dropped
    expect([kept.statusWindows, 'lunchStatus' in kept]).toEqual([[], false]);
    expect(migrate({}).statusWindows).toEqual(DEFAULTS.statusWindows);
    expect(migrate({}).presenceDays).toEqual([1, 2, 3, 4, 5]);
    // equal times were off before (inRange); a whole day now: they stay off
    expect(migrate({ lunchFrom: '13:00', lunchTo: '13:00', lunchStatus: 'Away', offWorkStatus: 'Offline' }).statusWindows.map(w => w.status)).toEqual(['', 'Offline']);
  });
});
