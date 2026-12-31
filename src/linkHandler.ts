// Teams links (an e-mail's "Join the meeting") opened in Soroka, once the user picked Soroka for them in Windows: Soroka
// registers itself as an app that can open them (src/teamsLinks.ts linkKeys); the uninstaller takes that out again
// (build/installer.nsh customUnInstall, not on an update).
import { app, clipboard } from 'electron';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { log, errorText, serial } from './base';
import { linkKeys, linkPage, linkVerdict, takesCall, teamsLink, type TeamsLink } from './teamsLinks';
import { TEAMS_URL, openMeeting } from './teams';
import * as store from './store';
import { t } from './i18n';
import { toast } from './toast';
import { status, connect, calling } from './pageLoad';
import { showTeamsPlain } from './teamsWindow';
import { answers } from './network';
import { callWin } from './calls';
import { expectCall, ownMode } from './callWindow';

// by its full path: a reg.exe in the current folder or earlier on PATH is not Windows' own
const REG = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'reg.exe');
const reg = (args: string[]) => new Promise<void>((ok, fail) => execFile(REG, args, { windowsHide: true }, e => (e ? fail(e) : ok())));
// At each start, as the keys are the app's own and the exe's path may change with a reinstall; a dev run writes nothing
export async function registerLinks() {
  if (!app.isPackaged || process.platform !== 'win32') return;
  const icon = path.join(path.dirname(process.execPath), `icon-${app.getVersion()}.ico`); // installer.nsh customInstall's
  try {
    for (const k of linkKeys(process.execPath, fs.existsSync(icon) ? icon : process.execPath))
      await reg(['add', `HKCU\\${k.key}`, ...(k.name ? ['/v', k.name] : ['/ve']), '/d', k.value, '/f']);
    log('links: registered');
  } catch (e) { log('links: not registered:', errorText(e)); }
}

// A link Windows handed over (main.ts: a second start's arguments, or this start's). The log has its scheme and kind only:
// its ids and query name meetings, organisations and people. A card never shows its text; its one action copies it.
let pending: { arg: string; link: TeamsLink; at: number } | null = null, last = { arg: '', at: 0 };
const WAIT = 5 * 60_000; // a link that waited longer for Teams is handed back: the user has moved on
const card = (key: string, arg: string) =>
  toast({ title: t(key), message: '', tone: 'error', long: true, actions: [{ label: t('act.copyLink'), run: () => clipboard.writeText(arg) }] });
const schemeOf = (arg: string) => arg.slice(0, arg.indexOf(':')).toLowerCase();
export function takeLink(arg: string) {
  const link = teamsLink(arg, TEAMS_URL);
  if (!link) { log(`links: ${schemeOf(arg)} refused`); return card('err.teamsLink', arg); }
  const apart = link.meeting && status === 'ready' && ownMode(); // in a window of its own (joinHere): the main one stays as it is
  if (!apart) showTeamsPlain(); // a link's page, not a chat: no quick view over its load
  // the same link again (the browser's page fires it at load, and again from its button): the window, not a second load
  if (arg === last.arg && Date.now() - last.at < 30_000) { if (apart) { callWin?.restore(); callWin?.focus(); } return; }
  last = { arg, at: Date.now() };
  return openLink(arg, link, Date.now());
}
// Decided when the load's turn comes (serial): a call may have started meanwhile. A meeting or a call is not opened while a
// call is on (its window, or still the chats page) or a ring is; anything else waits while Teams is not there (starting,
// signing in, the chats page unloaded for a call) or the chats page rings or holds a call (a load would drop it): the
// newest link, opened by linkReady
const openLink = (arg: string, link: TeamsLink, at: number) => serial(async () => {
  const here = await calling();
  if (!(takesCall(link) && (callWin || here)) && (status !== 'ready' || here)) {
    pending = { arg, link, at };
    return log(`links: ${schemeOf(arg)} ${link.kind} waits for Teams`);
  }
  const verdict = linkVerdict(link, !!callWin || here, link.meeting ? null : await store.signedTenant()); // a meeting's tenant is not asked
  log(`links: ${schemeOf(arg)} ${link.kind} ${verdict}`);
  if (verdict === 'open' && !(await answers())) { last.arg = ''; log('links: no answer from Teams'); return card('err.noNet', arg); } // a load would fail, over the chats; pressed again, it opens
  if (verdict === 'open') return link.meeting && ownMode() ? joinHere(link) : connect(false, linkPage(link));
  if (verdict === 'inCall') { callWin?.restore(); callWin?.focus(); } // the same meeting: the user is where they wanted
  card(verdict === 'inCall' ? 'err.linkInCall' : 'err.linkForeign', arg);
}).catch(e => log('links:', errorText(e)));
// A meeting's join screen in a window of its own, by Teams' own command: a second, the chats as they were. By a load it was nine, with
// Teams gone meanwhile (2026-12-31). No such command, or no window in 15 s: by the load, as any other link
async function joinHere(link: TeamsLink) {
  const load = () => { log('links: the meeting by a load'); showTeamsPlain(); return connect(false, linkPage(link)); };
  const { pathname, search } = new URL(link.url), came = expectCall('a link'); // waited for first: its window is up at once then (callWindow.ts open)
  if (!(await openMeeting(pathname + search))) return load();
  void came.then(got => (got === 'none' ? serial(load) : undefined)).catch(e => log('links:', errorText(e))); // not in the queue: 15 s of it
}
// Teams is there (pageLoad.ts, each time it connects) or a ring went (calls.ts): the link that waited
export function linkReady() {
  const p = pending;
  pending = null;
  if (!p) return;
  if (Date.now() - p.at > WAIT) { log(`links: ${schemeOf(p.arg)} ${p.link.kind} waited too long`); return card('err.teamsLink', p.arg); }
  void openLink(p.arg, p.link, p.at);
}
