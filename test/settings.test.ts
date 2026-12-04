import { describe, expect, test } from 'vitest';
import { SCHEMA, DEFAULTS, validate, migrate } from '../src/shared/settings';
import { LANGS } from '../src/i18n';

const ctx = { models: () => [DEFAULTS.draftModel, DEFAULTS.summaryModel], agents: () => ['codex'] };
const choices = (key: keyof typeof SCHEMA) => {
  const e = SCHEMA[key];
  return 'choices' in e ? e.choices.map(c => c.value) : undefined;
};

describe('settings schema', () => {
  test('defaults are unchanged', () => {
    expect(DEFAULTS).toEqual({
      wakeMode: 'notify', draftModel: 'claude:claude-haiku-5-5', summaryModel: 'claude:claude-opus-5-5',
      label: true, autostart: false, summaryBackground: true, style: '', language: '',
      onlyFrom: '', keywords: '', quietFrom: '', quietTo: '', digestAt: '', jiraUrl: '',
      muteFrom: '', groups: false, quietDnd: true, tones: '', remindAfter: '240', followUpAfter: '240', quickReplies: '', triage: false, links: '', officeMenu: true, activity: true, theme: '', aiSkip: '', webChat: '', aiOff: false,
      agent: '', projectDir: '', projectAsk: false, handoffKeep: '24', fullScreen: 'urgent', presence: '',
      lunchFrom: '13:00', lunchTo: '14:00', lunchStatus: '', offWorkFrom: '19:00', offWorkTo: '09:00', offWorkStatus: '',
      poorNetVideo: true,
    });
  });

  test('every default passes validate', () => {
    // language '' is the system's language, resolved at start (main.ts), as before
    const refused = Object.entries(DEFAULTS).filter(([k, v]) => k !== 'language' && !validate(k, v, ctx)).map(([k]) => k);
    expect(refused).toEqual([]);
  });

  test('each choice setting lists its choices', () => {
    expect(choices('wakeMode')).toEqual(['notify', 'drafts', 'monitor']);
    expect(choices('language')).toEqual(LANGS);
    expect(choices('remindAfter')).toEqual(['', '60', '240', '1440']);
    expect(choices('followUpAfter')).toEqual(['', '60', '240', '1440']);
    expect(choices('theme')).toEqual(['', 'light', 'dark']);
    expect(choices('links')).toEqual(['', 'browser']);
    expect(choices('webChat')).toEqual(['', 'claude', 'chatgpt', 'gemini', 'm365', 'github']);
    expect(choices('handoffKeep')).toEqual(['1', '24', '168']);
    expect(choices('fullScreen')).toEqual(['calls', 'urgent', 'all']);
    expect(choices('presence')).toEqual(['', 'always']);
    expect(choices('lunchStatus')).toEqual(['', 'BeRightBack', 'Away', 'Offline']);
    expect(choices('offWorkStatus')).toEqual(['', 'BeRightBack', 'Away', 'Offline']);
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
});
