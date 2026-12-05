// The sections, listed on the left, and their rows in order: a setting of the schema (SettingRow), or a row of its own
// (rows/*.vue) — for what is not one setting, or does more than show it. ai: as in the schema (hidden without a ready AI, or
// while "Do not use AI" is on); a row of its own for one setting is named after it and takes its ai from the schema.
import type { ScalarKey } from '../../src/shared/settings';

// rows of several elements: an attribute given to them is dropped, so they cannot be hidden (ai)
type Multi = 'aiPrograms' | 'selfCheck' | 'keys';
export type Custom = Multi | 'jiraToken' | 'notifyTest' | 'quietHours' | 'style' | 'modelsCheck' | 'agent' | 'projectDir' | 'teamsState' | 'statusSchedule' | 'presence';
export type SectionRow = ScalarKey | { custom: Exclude<Custom, Multi>; ai?: 'ready' | 'on' } | { custom: Multi; ai?: never };
export const SECTIONS: { id: string; title: string; intro?: string; rows: SectionRow[] }[] = [
  { id: 'general', title: 'set.sec.general', rows: ['language', 'theme', 'autostart', 'links', 'officeMenu', { custom: 'presence' }, { custom: 'statusSchedule' }, 'poorNetVideo', 'jiraUrl', { custom: 'jiraToken' }, { custom: 'notifyTest' }] },
  { id: 'notify', title: 'set.sec.notify', intro: 'set.notifyNote',
    rows: ['onlyFrom', 'keywords', 'groups', 'muteFrom', { custom: 'quietHours' }, 'quietDnd', 'fullScreen', 'activity', 'triage'] },
  { id: 'remind', title: 'set.sec.remind', rows: ['remindAfter', 'followUpAfter'] },
  { id: 'replies', title: 'set.sec.replies', rows: ['quickReplies', 'wakeMode', 'draftModel', { custom: 'style' }, 'tones', 'label'] },
  { id: 'summary', title: 'set.sec.summary', rows: ['digestAt', 'summaryBackground', 'summaryModel'] },
  { id: 'ai', title: 'set.sec.ai', rows: ['aiOff', { custom: 'aiPrograms' }, { custom: 'modelsCheck', ai: 'on' }, 'webChat', { custom: 'agent' },
    { custom: 'projectDir' }, 'projectAsk', 'handoffKeep', 'aiSkip'] },
  { id: 'teams', title: 'set.sec.teams', rows: [{ custom: 'teamsState' }, { custom: 'selfCheck' }, { custom: 'keys' }] },
];
