// The Teams page's loads: the first, and again on F5, a lost session, every 3 hours, low memory or the network's catch-up;
// the chats page a call leaves unloaded; the watchers set up on each load; the self-check of what Soroka relies on in Teams.
import { app } from 'electron';
import * as teams from './teams';
import * as teamsUi from './teamsUi';
import * as teamsCalls from './teamsCalls';
import * as store from './store';
import { t } from './i18n';
import { log, errorText, state, saveState, serial, settings, lowMemory, APP_ICON_URL } from './base';
import { onSignIn } from './signin';
import { jiraLinks } from './jira';
import { toast } from './toast';
import { ring, onRing, onCall, measureCrop, othersClick } from './calls';
import { pageMB } from './memory';
import { modelFor, aiInfo, mode } from './aiuse';
import { tick, fromTeamsToast } from './watcher';
import { online, onNetChange, onCatchUp, onBack, dataAge } from './network';
import { refreshTray } from './tray';
import { onBar, pushStrip, freshPage, ACTIONS } from './titleBar';
import { showSettings } from './panel';
import { quickUp, closeQuick, keepLook } from './quickView';
import { postToAgent } from './agentuse';
import { teamsWin, teamsPage, TEAMS_PAGE, showTeams, windowInUse, touchedAt, wheelAt, backAfterLoad, rememberLeft, forgetLeft } from './teamsWindow';
import { linkReady } from './linkHandler';
import { settled } from './callMode';
import { ownCalls, ownWindows, chatsAgain } from './callWindow';
import { warmMotion } from './callMotion';
import { rowAct } from './ownShare';
import { SHARE_ACT } from './shareRow';

export let status: 'starting' | 'login' | 'ready' | 'call' = 'starting'; // call: the chats page waits unloaded (chatsAway)
// Teams reports a change of the unread chats: look at once instead of waiting for the timer
export const watch = () => Promise.all([
  teams.watchChats(() => { log('unread chats changed'); void tick(); }), // the timer still checks if this fails
  teamsCalls.watchRings(onRing),
  teams.watchToasts(x => { // what Teams shows in this page, to learn from
    log(`teams toast: ${x.kind} · ${x.outline}`); // its title names people: not in the log
    // Teams shows them for the channels (a mention, a post in a followed channel), hidden now: Soroka's card stands for it.
    // In a call too, from the call's page (2026-12-16: a reply in a followed channel then brought no card, then or later)
    if (x.kind === 'normal-notification' && (status === 'ready' || status === 'call')) void fromTeamsToast(x);
  }),
  teamsCalls.watchCall(onCall),
  teams.bind(teamsCalls.OTHERS, othersClick), // the plaque over a call in its window (teamsCalls.othersPlaque): the page goes there with it
  teams.bind(SHARE_ACT, rowAct), // the row of the user's own share under the chats (shareRow.ts)
  teams.watchSignIn(onSignIn),
  jiraLinks(),
  teamsUi.watchUi(APP_ICON_URL, act => ACTIONS[act](), onBar, ref => void postToAgent(ref)).then(freshPage),
  void settled().then(again => { if (again) void whenFree('the setting', loadAgain); else if (again === false) void chatsAgain(); }), // not waited for: up to 30 s
]).catch(e => log('watch:', errorText(e)));

// A call rings or goes on: reloading the page would drop it (linkHandler.ts too).
export const calling = async () => !!(ring && !ring.now) || teamsPage.isCurrentlyAudible() || await callHere();
// A call in this very page: its call screen here, or Teams' own word (its window is drawn by this page too: callWindow.ts).
// A page that does not answer in 3 s has none: F5 is what the user has for a page that hangs.
export const callHere = async () => ownCalls() > 0 || teams.within(Promise.all([teamsCalls.inCall().catch(() => false), teamsCalls.callStates()]), 3000, 'is a call on')
  .then(([ui, calls]) => ui || !!calls?.length, () => false);
// The loads that would drop it, waiting for its end: the newest of each kind
const waiting = new Map<string, () => unknown>();
export async function whenFree(who: string, load: () => unknown) {
  if (!(await callHere())) return void load();
  log(`teams page: load waits, a call is on (${who})`);
  waiting.set(who, load);
}
export function callOver() {
  const loads = [...waiting.values()];
  waiting.clear();
  for (const load of loads) load();
  linkReady();
}
// loadedMB: the Teams page's size a minute after its load, what a low-memory Soroka measures its growth from
let loadedAt = 0, loadedMB = 0;
// how long the Teams page's local data has been current: since its last load, or a wake or the network back after it; 0
// before the first load and offline (summary.ts morning card: Teams catches up on the night first)
export const pageAge = () => dataAge(loadedAt);
// A call takes the Teams page to its own window (calls.ts popOutCall). The main window's new page waits unloaded on every
// machine, a second Teams being ~0.9 GB more for the whole call (2.1 GB with both, seen 2026-11-24 and 2026-12-15); the call
// page's own data brings the cards meanwhile (watcher.ts callTick). It loads when the window is opened (the tray, a restore),
// when a card, a Claude session or the morning card needs the chats, or when the call ends. Not on Windows' focus alone:
// minimizing the call window hands it to the main window (2026-12-15), which is why that window goes with the call.
// left: the chat the call came over, read in the page before it went; the new page goes back to it (connect), as Teams'
// own window stays on it — unless the window kept one already (hidden: its 'hide')
export function chatsAway(left: Promise<teams.LeftOff | undefined>) {
  status = 'call'; refreshTray();
  void left.then(l => { log(`call: the chat before it ${l ? 'kept' : 'not found'}`); rememberLeft(l); });
}
// The call over, its page back as the chats page (calls.ts takeBack): no load, its data and the store as they were; on the
// chat the call came over (backAfterLoad). Not 'call' from the start, so nothing loads another page meanwhile (chatsBack).
export function backFromCall() {
  status = 'starting'; refreshTray();
  if (store.state() === 'off') store.reset(); // a read that failed in the call window: tried again in this one

  return serial(async () => { await watch(); await backAfterLoad(undefined, Date.now(), false); }).finally(() => {
    if (status !== 'starting') return; // a new call took the page meanwhile
    status = 'ready'; refreshTray();
    if (quickUp()) closeQuick('the call over'); // no load will close it: the call's page is the chats page
    log('back from the call: the same page');
    linkReady();
    setTimeout(() => void checkTeams(false), 10_000);
  });
}
// Asked again at its turn in the queue: the call's page may have come back as the chats page meanwhile (backFromCall)
let chatsComing: Promise<void> | undefined;
export const chatsBack = () => (status !== 'call' ? Promise.resolve()
  : chatsComing ??= serial(() => (status === 'call' ? connect(false) : Promise.resolve())).finally(() => { chatsComing = undefined; }));
// the main window's Teams away for a call, or loading back: what the quick view covers meanwhile (teamsWindow showTeams)
export const chatsAwayInCall = () => status === 'call' || (!!chatsComing && status !== 'login'); // a sign-in page stays in sight

// Loads Teams. Without a session it waits for sign-in: at start it opens the window for it, later it only asks with a toast.
// Teams stuck on its own pages (an error page, a load that never ends) is loaded again every 90 s, 3 times, then every 5
// minutes for as long as it lasts — never taken for a sign-in (2026-12-16: an outage of Microsoft's said "session ended" and
// stopped loading); another site is a sign-in (Microsoft's or the company's own), and waits for the user. A reload keeps the
// chat the user was in. No network: the same 5 minutes, and at once when Windows says it is back (network.ts; the tray and
// the header say it meanwhile). F5 loads it at once, and does not count.
let connecting = false, reloadNow = false, stuck = false;
// Teams' own page loaded again for not loading (an outage of Microsoft's): no work is queued behind it (teamsWindow inChat)
export const teamsStuck = () => stuck;
// F5 and the tray's reload: while Teams does not load, it loads again at once; one reload waiting in the queue is enough
// (loadOnce: a second press while the queue was busy loaded Teams twice in a row, 2026-12-16)
export const refresh = () => {
  if (connecting) reloadNow = true;
  else void callHere().then(on => { if (on) toast({ title: t('toast.noReload'), message: '' }); else void loadOnce(); });
};
// url: a Teams link's page (linkHandler.ts), not Teams' start: then no way back to the chat the user was in
export async function connect(openForLogin: boolean, url = teams.TEAMS_URL) {
  if (await callHere()) { stale = true; return log('teams page: load waits, a call is on (its turn came)'); } // loads once hidden (reloadIfNeeded)
  const keep = url === teams.TEAMS_URL && status === 'ready' && windowInUse() ? await teams.currentChatId().catch(() => undefined) : undefined, since = Date.now();
  status = 'starting'; refreshTray();
  let failed = false; // Teams redirects while loading: an aborted load is no failure
  let page = url; // a link's page once: loaded again (it failed, or offline for hours) it is Teams' start
  const load = async () => {
    failed = false;
    await teamsPage.loadURL(page).catch(e => { failed = (e as { code?: string }).code !== 'ERR_ABORTED'; });
    page = teams.TEAMS_URL;
    await teams.emulateFocus().catch(() => {});
  };
  const offline = () => failed || !online(); // network.ts: Windows' own verdict
  connecting = true;
  try {
    await load();
    let opened = false, reloads = 0;
    for (let end = Date.now() + 90_000; !(await teams.ready(2000));) {
      const at = teamsPage.getURL(), late = Date.now() > end, own = TEAMS_PAGE.test(at) || !/^https?:/.test(at);
      if (own && (reloadNow || late)) {
        if (reloadNow) reloadNow = false; else { reloads++; stuck = true; }
        log(`teams did not load: loading again (${reloads}${offline() ? ', offline' : ''})`); await load(); end = Date.now() + (reloads >= 3 ? 5 * 60_000 : 90_000); continue;
      }
      if (!own) reloadNow = false; // F5 on a sign-in page: no reload right after the sign-in
      if (status === 'login' || !(/^https:\/\/login\./.test(at) || late)) continue;
      status = 'login'; refreshTray();
      if (quickUp()) closeQuick('sign-in'); // a call's load under the quick view: the sign-in page in sight
      // shown already (the first run shows the window at once): the sign-in page is in sight, no "session ended" card over it
      if (openForLogin) { if (!teamsWin.isVisible()) { opened = true; showTeams(); } }
      else toast({ title: t('toast.teamsLogin'), message: t('toast.teamsLoginText'), hint: t('toast.teamsLoginHint'), tone: 'error', long: true, click: showTeams });
    }
    if (opened) teamsWin.hide();
  } finally { connecting = stuck = false; reloadNow = false; }
  if ((status as string) === 'call') return log('connect: a call took the page meanwhile'); // chatsAway: chatsBack loads the chats page
  await watch();
  // For 30 s: each chat that comes into sight, and whose doing it was — the user's (a click or a key in the last 3 s), Soroka's
  // (its own click) or Teams' own (2026-12-16: a chat the user picked while the page loaded in sight was replaced)
  const loaded = Date.now();
  teams.onChatShown(what => {
    const now = Date.now();
    if (now - loaded > 30_000) return teams.onChatShown(null);
    log(`after the load: ${what === 'settings' ? 'Teams\' settings' : 'a chat'} in sight, ${now - since} ms after its start, by ${teams.shownBy(what, touchedAt, now)}`);
  });
  // A call answered meanwhile (its ring's card, the launch's way back takes seconds): the page is the call's now, and the
  // chats page waits for chatsBack; called ready, the call page's data went unread and a second Teams loaded (2026-12-16)
  if ((status as string) === 'call') return log('connect: a call took the page meanwhile');
  // The window in sight while it loaded (opened during a call, or a call ending): the user may have picked a chat meanwhile,
  // and Teams opens its own last one; Soroka's way back to the chat before the call would pull them away (2026-12-16)
  if (windowInUse() && forgetLeft()) log('back after the load: not, the window was in sight');
  await backAfterLoad(keep, since, !loadedAt);
  if ((status as string) === 'call') return log('connect: a call took the page meanwhile');
  teams.readDataIn(null); // loaded during a call: the data is read here again, not in the call page
  store.reset(); // a new page: its local data is tried afresh
  status = 'ready'; refreshTray();
  loadedAt = Date.now(); loadedMB = 0; stale = false;
  log('connected');
  linkReady(); // a Teams link that came while Teams was not there yet
  setTimeout(() => void checkTeams(true), 10_000); // once the chat list has drawn
  setTimeout(() => void measureCrop(), 10_000); // what a call window crops off the page (calls.ts popOutCall)
  setTimeout(() => void keepLook(), 10_000); // the rail and the styles the quick view draws Teams with during a call
  if (!lowMemory) setTimeout(warmMotion, 10_000); // the call window's motion ready (callMotion.ts); low on memory, made at the call
}
// A load in the queue, unless the page loaded meanwhile: the 3-hour refresh and a network's catch-up came due together after
// a night's sleep, and Teams loaded twice while hidden
const loadOnce = (at = loadedAt) => serial(async () => { if (loadedAt === at) await connect(false); });
export const loadAgain = () => void loadOnce();
// the main window, or one Teams opened from it (a meeting's form: a load would take it away with what is typed in it); late: callWindow.ts
const inUse = (late = false) => windowInUse() || ownWindows(late) > 0;
// The page's own checks before a look at the chats (watcher.ts tick): true when it connected again or reloaded.
export async function reloadIfNeeded() {
  if (waiting.size && !(await calling())) callOver(); // the call ended while whenFree asked
  if (!(await teams.ready(10_000)) && !(await calling())) { log('session lost, reconnecting'); await loadOnce(); return true; } // a moment of redrawing is no lost session
  // low on memory: also when it grew 300 MB past its size after the load (700 → 1100 MB over a day and calls, in the log);
  // measured from its own size, as that differs by computer and account
  const mb = lowMemory ? pageMB() : 0;
  if (lowMemory && !loadedMB && Date.now() - loadedAt > 60_000) loadedMB = mb; // settled after the load
  const grown = loadedMB > 0 && mb > loadedMB + 300;
  if ((stale ? !inUse(true) : !inUse() && (Date.now() - loadedAt > 3 * 3600_000 || grown)) && !(await calling())) { // fresh page every 3 h
    if (grown) log(`reload: Teams page ${mb} MB (${loadedMB} after the load)`);
    else if (stale) log('reload: the network came back while it was in sight');
    await loadOnce(); return true;
  }
  return false;
}

// Back after a wake or an outage over 2 min (network.ts): a page loaded while the network came back may never have set up
// its live connection (2026-12-08: the open chat got no new messages). Hidden, it loads again. In sight or in a call it is
// left to load again once hidden (stale, reloadIfNeeded); in sight the open chat is opened again meanwhile, so Teams draws
// it afresh, not under the user's hands (a key or click in 30 s). Loading (started offline): the load goes again at once.
let stale = false;
async function catchUp() {
  if (connecting) { reloadNow = true; return; }
  const at = loadedAt;
  await serial(async () => { // what is open and who touched it: as it stands once Soroka's own work in a chat is done
    if (status !== 'ready' || loadedAt !== at) return; // signing in, a call with the chats page away, or loaded meanwhile
    const call = await calling();
    if (!inUse(true) && !call) { log('network: catching up, the page loads again'); await connect(false); return; }
    stale = true;
    // hands: a key or a click, or a scroll through the open chat, in the last 30 s
    const id = !call && Date.now() - Math.max(touchedAt, wheelAt) > 30_000 ? await teams.currentChatId().catch(() => undefined) : undefined;
    log(`network: catching up${id ? ', the open chat again' : ''}; the page loads again once hidden`);
    if (id) await teams.openAt({ id, title: id });
    void tick(); // the cards of what came meanwhile, not up to 30 s on
  });
}

// ---------- self-check: did a Teams update move what the app relies on ----------
export let teamsCheck: Record<string, boolean | null> = {};
export async function checkTeams(warn: boolean) {
  if (status !== 'ready') return teamsCheck;
  teamsCheck = await teams.selfCheck().catch(e => { log('teams check:', errorText(e)); return teamsCheck; });
  teamsCheck.store = store.state() !== 'off' && await store.check();
  // Teams' local data lost is no warning: the screen does its work as before
  const broken = Object.keys(teamsCheck).filter(k => teamsCheck[k] === false && k !== 'store');
  log('teams check:', checkLine());
  const key = `${app.getVersion()}|${broken.join(',')}`; // warn once for this version and this set of losses
  if (warn && broken.length && state.checkWarned !== key) {
    state.checkWarned = key; saveState();
    toast({ title: t('toast.teamsChanged'), message: t('toast.teamsChangedText', { list: broken.map(k => t(`diag.${k}`)).join(', ') }),
      tone: 'error', long: true, actions: [{ label: t('act.settings'), run: () => showSettings() }] });
  }
  return teamsCheck;
}
const checkLine = () => Object.entries(teamsCheck).map(([k, v]) => `${k} ${v === null ? '–' : v ? 'ok' : 'MISSING'}${k === 'store' && v ? ` (${store.disagreements()} disagreements)` : ''}`).join(', ') || 'not checked';
// For the author when something broke: versions and the self-check, never chat names or texts.
export const report = () => [
  `Soroka ${app.getVersion()} · Electron ${process.versions.electron} · ${process.platform} ${process.getSystemVersion()}`,
  `Teams: ${status} · ${checkLine()}`,
  `AI: ${settings.aiOff ? 'off' : ''}${aiInfo.filter(i => i.path).map(i => `${i.name} ${i.version ?? '?'} ${i.ready ? 'ready' : i.error ? `error: ${i.error}` : i.api ? 'API key' : 'not signed in'}${i.plan ? ` (${i.plan})` : ''}`).join(' · ') || 'none found'}`,
  `Settings: ${settings.language} · ${mode()} · theme ${settings.theme || 'system'} · replies ${modelFor('draftModel') || '-'} · summaries ${modelFor('summaryModel') || '-'}`,
].join('\n');
// The network's changes (network.ts): a load started offline goes again at once; a wake or an outage catches up (catchUp)
export const watchNetwork = () => {
  onNetChange(() => { if (online() && connecting) reloadNow = true; refreshTray(); pushStrip(); });
  onBack(() => void tick()); // after a blink
  onCatchUp(() => void catchUp().catch(e => log('network: catching up:', errorText(e))));
};
