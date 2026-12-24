// The list behind ✉: the letters and meetings of the last 7 days, of all the mailboxes. Nothing of Teams' own: messages, mentions
// and missed calls are in Teams (the user, 2026-12-23). The letters are the mailbox's own (putLetters), a meeting's line comes with
// its card (keep); those of a mailbox no longer connected go. The panel's page (web/notices) draws the lines and gives back an id
// alone: links stay here. The log has a line's kind, never its words.
import { safeStorage, shell } from 'electron';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { accounts, lost } from './accounts';
import { file, handle, log, errorText } from './base';
import { teamsArg } from './mailbox';
import { takeLink } from './linkHandler';
import { letterOpened } from './letters';
import { toPanel } from './panel';
import type { Notice } from './shared/notices';
import { pushStrip } from './titleBar';

// What a click opens: a letter on the mail's own address, a meeting by its link; null: nothing
export type NoticeOpen = { letter: string } | { meeting: string } | null;
type Kept = Omit<Notice, 'opens' | 'box'> & { of?: number; key: string; open: NoticeOpen }; // of: the mailbox's id (accounts.ts)

// Encrypted by Windows for the user's account on this computer (safeStorage: DPAPI), as the mail's login; without that, in
// memory only. A letter's first words stay in memory. ponytail: written whole at each change, 200 lines at most (~60 KB)
const KEPT = file('notices.bin'), WEEK = 7 * 86_400_000, MOST = 200;
let kept: Kept[] | undefined; // read at the first use: safeStorage works only once the app is ready
function read(): Kept[] {
  if (!fs.existsSync(KEPT)) return [];
  try {
    const all: Kept[] = JSON.parse(safeStorage.decryptString(fs.readFileSync(KEPT)));
    const good = all.filter(n => n && [n.id, n.key, n.title, n.text].every(s => typeof s === 'string') && typeof n.at === 'number');
    if (good.length < all.length) log('notices: some kept lines not readable');
    const first = accounts()[0]?.id; // the version before had one mailbox and did not say whose a line is
    return good.map(n => ({ of: first, ...n, id: randomUUID() })); // an id lives as long as the page that has it
  } catch { log('notices: the kept list not readable'); return []; }
}
let retry: NodeJS.Timeout | undefined;
function save() {
  const again = !!retry;
  clearTimeout(retry); retry = undefined;
  try {
    if (!kept?.length) return fs.rmSync(KEPT, { force: true });
    if (!safeStorage.isEncryptionAvailable()) return;
    const bin = safeStorage.encryptString(JSON.stringify(kept.map(n => ({ ...n, words: undefined })))), tmp = `${KEPT}.tmp`;
    fs.writeFileSync(tmp, bin, { mode: 0o600 });
    // a crash in the middle leaves the old one whole; that one held open by another program is written over (base.ts writeJson)
    try { fs.renameSync(tmp, KEPT); } catch { fs.writeFileSync(KEPT, bin, { mode: 0o600 }); fs.rmSync(tmp, { force: true }); }
  } catch (e) { // tried again till it works, or a list dropped meanwhile would be back at the next start
    if (!again) log('notices: not kept:', errorText(e));
    retry = setTimeout(save, 10_000);
  }
}
function lines() {
  kept ??= read();
  const of = lost() ? null : new Set<number | undefined>(accounts().map(a => a.id));
  const week = kept.filter(n => Date.now() - n.at < WEEK && (!of || of.has(n.of)) && (n.kind === 'letter' || n.kind === 'meeting')); // the build before kept messages and calls too
  if (week.length < kept.length) { kept = week; save(); }
  return kept;
}
const order = (all: Kept[]) => all.sort((a, b) => b.at - a.at).slice(0, MOST);
function set(next: Kept[]) {
  kept = order(next);
  save();
  toPanel('notices');
  pushStrip(); // ✉ and its count
}

// A meeting's line, by its card. key: which meeting — its second card's line takes the place of the first one's
export const keep = (n: { of: number; key: string; title: string; text: string; open: NoticeOpen }) =>
  set([...lines().filter(x => x.key !== n.key), { ...n, kind: 'meeting', id: randomUUID(), at: Date.now(), unread: false }]);
// A mailbox's letters as it has them now (letters.ts), in place of its ones before. One that stays keeps its id, the page's row by it
export function putLetters(of: number, letters: Omit<Kept, 'id' | 'kind' | 'of'>[]) {
  const had = new Map(lines().map(n => [n.key, n.id])), was = JSON.stringify(kept);
  const next = order([...lines().filter(n => n.kind === 'meeting' || n.of !== of), ...letters.map(l => ({ of, ...l, kind: 'letter' as const, id: had.get(l.key) ?? randomUUID() }))]);
  if (JSON.stringify(next) !== was) set(next);
}
export const mailUnread = () => lines().filter(n => n.unread).length;
export const dropNotices = () => set(lines()); // a mailbox was saved or removed: the lines of one no longer there go

handle('notices:get', () => {
  const names = new Map<number | undefined, string>(accounts().map(a => [a.id, a.name()]));
  return lines().map(({ id, of, kind, title, text, words, at, unread, open }) => ({ id, kind, title, text, words, at, unread, opens: open !== null, ...(names.get(of) ? { box: names.get(of) } : {}) }));
});
export const openMeeting = (link: string) => { const arg = teamsArg(link); return arg ? takeLink(arg) : shell.openExternal(link); }; // a Teams one here, another in the browser
let last = { id: '', at: 0 }; // a double click opens once
handle('notices:open', (_e, id: string) => {
  const n = lines().find(x => x.id === id), open = n?.open;
  if (!n || !open || last.id === id && Date.now() - last.at < 1000) return;
  last = { id, at: Date.now() };
  log(`notices: opened, ${n.kind}`);
  if ('letter' in open) { letterOpened(n.key); return shell.openExternal(open.letter); }
  return openMeeting(open.meeting);
});
