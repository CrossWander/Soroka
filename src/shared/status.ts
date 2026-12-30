// The user's own status in Teams, as the tray's panel shows it and lets them pick it (src/teamsStatus.ts, web/tray)
export const STATUSES = ['Available', 'Busy', 'DoNotDisturb', 'BeRightBack', 'Away', 'Offline'] as const; // as in Teams' own menu
export type StatusPick = (typeof STATUSES)[number] | 'reset'; // reset: Teams sets it by itself again
export type OwnStatus = { availability: string; activity: string }; // Teams' own words

const DOING: Record<string, string> = { InACall: 'InACall', InAConferenceCall: 'InACall', InAMeeting: 'InAMeeting', Presenting: 'Presenting' };
// Its dot, and the key of its text (set.status.*): what the user is doing where Teams knows it, else the status. Null: not known.
export function statusLook(s: OwnStatus | null): { dot: (typeof STATUSES)[number]; key: string } | null {
  const dot = STATUSES.find(x => x === s?.availability.replace(/Idle$/, ''));
  return dot ? { dot, key: `set.status.${dot === 'Busy' || dot === 'DoNotDisturb' ? DOING[s!.activity] ?? dot : dot}` } : null;
}
