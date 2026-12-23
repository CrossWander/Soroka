// The list behind the bell: what came in the last 7 days — letters, messages, meetings, missed calls (the user, 2026-12-23:
// «типа как колокольчик с уведомлениями»). Each card's maker hands its line here (keep); the panel's page (web/notices) draws
// the lines and gives back an id alone: links and chat ids stay here. The log has a line's kind, never its words.
import { safeStorage, shell } from 'electron';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { file, handle, log, errorText } from './base';
import { teamsArg } from './ews';
import { takeLink } from './linkHandler';
import { panelTab, toPanel } from './panel';
import type { Notice, NoticeKind } from './shared/notices';
import { openActivity, openInTeams, showTeams } from './teamsWindow';
import { pushStrip } from './titleBar';

// What a click opens: a chat (at its message), an item of Teams' Activity, a letter on the mail's own address, a meeting by its
// link, Teams as it is; null: nothing
export type NoticeOpen = { chat: string; text?: string } | { activity: string } | { letter: string } | { meeting: string } | 'teams' | null;
type Kept = Omit<Notice, 'opens'> & { key: string; open: NoticeOpen };

// Encrypted by Windows for the user's account on this computer (safeStorage: DPAPI), as the mail's login; without that, in
// memory only. ponytail: written whole at each line, 200 of them at most (~60 KB); gather the writes if a busy day ever shows
const KEPT = file('notices.bin'), WEEK = 7 * 86_400_000, MOST = 200;
let kept: Kept[] | undefined; // read at the first use: safeStorage works only once the app is ready
function read(): Kept[] {
  if (!fs.existsSync(KEPT)) return [];
  try {
    const all: Kept[] = JSON.parse(safeStorage.decryptString(fs.readFileSync(KEPT)));
    const good = all.filter(n => n && [n.id, n.key, n.title, n.text].every(s => typeof s === 'string') && typeof n.at === 'number');
    if (good.length < all.length) log('notices: some kept lines not readable');
    return good.map(n => ({ ...n, id: randomUUID() })); // an id lives as long as the page that has it
  } catch { log('notices: the kept list not readable'); return []; }
}
let retry: NodeJS.Timeout | undefined;
function save() {
  const again = !!retry;
  clearTimeout(retry); retry = undefined;
  try {
    if (!kept?.length) return fs.rmSync(KEPT, { force: true });
    if (!safeStorage.isEncryptionAvailable()) return;
    const bin = safeStorage.encryptString(JSON.stringify(kept)), tmp = `${KEPT}.tmp`;
    fs.writeFileSync(tmp, bin, { mode: 0o600 });
    // a crash in the middle leaves the old one whole; that one held open by another program is written over (base.ts writeJson)
    try { fs.renameSync(tmp, KEPT); } catch { fs.writeFileSync(KEPT, bin, { mode: 0o600 }); fs.rmSync(tmp, { force: true }); }
  } catch (e) { // tried again till it works, or a list cleared meanwhile would be back at the next start
    if (!again) log('notices: not kept:', errorText(e));
    retry = setTimeout(save, 10_000);
  }
}
function lines() {
  kept ??= read();
  const week = kept.filter(n => Date.now() - n.at < WEEK);
  if (week.length < kept.length) { kept = week; save(); }
  return kept;
}
function set(next: Kept[]) {
  kept = next;
  save();
  toPanel('notices');
  pushStrip(); // the bell's dot
}

// A line for what came. key: whose it is — the next message of a chat takes the place of its line while that is still new.
// at: when it came; not known: now. id: a random one, as the page gets it, and a key may hold a chat's id
export function keep({ at = Date.now(), title, ...n }: { key: string; kind: NoticeKind; title: string; text: string; at?: number; open: NoticeOpen }) {
  const rest = lines().filter(x => x.key !== n.key || !x.fresh);
  set([{ ...n, title: title.trim() || 'Teams', id: randomUUID(), at, fresh: true }, ...rest].sort((a, b) => b.at - a.at).slice(0, MOST));
}
export const bellDot = () => panelTab !== 'notices' && lines().some(n => n.fresh);
// The list was left: what was in it is not new any more. A mark on each line, not a time: a letter held in the quiet hours is
// told of later than it came
export function noticesSeen() {
  if (!lines().some(n => n.fresh)) return;
  kept = lines().map(n => ({ ...n, fresh: false }));
  save();
}
export const dropNotices = (kinds: NoticeKind[]) => set(lines().filter(n => !kinds.includes(n.kind)));

handle('notices:get', () => lines().map(({ id, kind, title, text, at, fresh, open }) => ({ id, kind, title, text, at, fresh, opens: open !== null })));
let last = { id: '', at: 0 }; // a double click opens once
handle('notices:open', (_e, id: string) => {
  const n = lines().find(x => x.id === id), open = n?.open;
  if (!n || !open || last.id === id && Date.now() - last.at < 1000) return;
  last = { id, at: Date.now() };
  log(`notices: opened, ${n.kind}`);
  if (open === 'teams') return showTeams();
  if ('chat' in open) return openInTeams(open.chat, open.text === undefined ? undefined : { text: open.text, time: '' });
  if ('activity' in open) return openActivity(open.activity);
  if ('letter' in open) return shell.openExternal(open.letter);
  const arg = teamsArg(open.meeting);
  return arg ? takeLink(arg) : shell.openExternal(open.meeting);
});
handle('notices:clear', () => { log('notices: cleared'); set([]); });
