// The sections, listed on the left, and their rows in groups (a card each, under a heading but the first): a setting of the
// schema (SettingRow), or a row of its own (rows/*.vue) — for what is not one setting, or does more than show it. ai: as in
// the schema (hidden without a ready AI, or while "Do not use AI" is on); a row of its own for one setting is named after
// it and takes its ai from the schema. A group whose rows are all hidden hides with its heading (App.vue <style>).
import type { ScalarKey } from '../../src/shared/settings';

// rows of several elements: an attribute given to them is dropped, so they cannot be hidden (ai)
type Multi = 'aiPrograms' | 'selfCheck' | 'keys' | 'takes';
export type Custom = Multi | 'jiraToken' | 'mailLogin' | 'notifyTest' | 'quietHours' | 'style' | 'workStyle' | 'takenText' | 'modelsCheck' | 'agent' | 'agentAccess' | 'projectDir' | 'teamsState' | 'statusSchedule' | 'presence' | 'triage';
export type SectionRow = ScalarKey | { custom: Exclude<Custom, Multi>; ai?: 'ready' | 'on' } | { custom: Multi; ai?: never };
export type Group = { title?: string; rows: SectionRow[] };
export const SECTIONS: { id: string; title: string; intro?: string; groups: Group[] }[] = [
  { id: 'general', title: 'set.sec.general', groups: [{ rows: ['language', 'theme', 'autostart', 'saveMemory'] }, { title: 'set.jira', rows: ['jiraUrl', { custom: 'jiraToken' }] }] },
  { id: 'status', title: 'set.sec.status', groups: [{ rows: [{ custom: 'presence' }, { custom: 'statusSchedule' }] }] },
  { id: 'notify', title: 'set.sec.notify', intro: 'set.notifyNote', groups: [
    { rows: [{ custom: 'notifyTest' }, 'cardSound'] },
    { title: 'set.grp.from', rows: ['onlyFrom', 'muteFrom', 'groups', 'activity', 'keywords'] },
    { title: 'set.grp.when', rows: [{ custom: 'quietHours' }, 'quietDnd', 'fullScreen'] },
    { title: 'set.sec.remind', rows: ['remindAfter', 'followUpAfter'] }] },
  { id: 'calls', title: 'set.sec.calls', groups: [{ rows: ['poorNetVideo', 'lockMedia', 'meetingCard', 'teamsCallWindow', 'shareLook', 'callMotion'] }] },
  { id: 'mail', title: 'set.sec.mail', groups: [{ rows: [{ custom: 'mailLogin' }, 'mailLetters'] }] },
  { id: 'replies', title: 'set.sec.replies', groups: [{ rows: ['wakeMode', 'quickReplies'] }, { title: 'set.grp.writes', rows: [{ custom: 'style' }, { custom: 'workStyle' }, { custom: 'takenText' }, 'tones', 'label'] }] },
  { id: 'summary', title: 'set.sec.summary', groups: [{ rows: ['digestAt', 'summaryBackground'] }] },
  { id: 'ai', title: 'set.sec.ai', groups: [
    { rows: ['aiOff', { custom: 'aiPrograms' }, { custom: 'triage' }] },
    { title: 'set.models', rows: ['draftModel', 'summaryModel', 'triageModel', { custom: 'modelsCheck', ai: 'on' }] },
    { title: 'set.agent', rows: [{ custom: 'agent' }, { custom: 'agentAccess' }, { custom: 'projectDir' }, 'projectAsk', 'handoffKeep'] },
    { title: 'set.takes', rows: [{ custom: 'takes' }] },
    { title: 'set.grp.other', rows: ['webChat', 'aiSkip'] }] },
  { id: 'teams', title: 'set.sec.teams', groups: [
    { title: 'set.grp.teams', rows: [{ custom: 'teamsState' }, { custom: 'selfCheck' }, 'officeMenu', 'links'] },
    { title: 'set.grp.keys', rows: [{ custom: 'keys' }, 'desktopKeys'] }] },
];
