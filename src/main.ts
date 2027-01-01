// Soroka: tray app that keeps Teams web in a hidden window, tells the user about personal messages and @mentions,
// suggests replies and chat summaries with the AI of the user's own subscription (Claude Code, Codex, Gemini… on this
// computer), and sends only what the user approves.
import { app, BrowserWindow, clipboard, nativeTheme, net, shell } from 'electron';
import os from 'node:os';
import * as teams from './teams';
import * as store from './store';
import { validate, writesItself } from './shared/settings';
import * as ai from './ai';
import * as agents from './agents';
import { t } from './i18n';
import * as i18n from './i18n';
import { log, writeJson, errorText, handle, logged, firstRun, state, pending, serial, settings, lowMemory, type Settings } from './base';
import { jiraLinks } from './jira';
import { startApi } from './api';
import { toast, toastWin } from './toast';
import { flushSession } from './session';
import { models, usable, aiInfo, aiReady, refreshAi, handoff, refreshModels, learnStyle } from './aiuse';
import { summaryRuns, summaryAt, forget, windowSummary, NONE, windowRequest, askFrom, nest, summaryChats } from './summary';
import { decisions, removeDecision } from './decisions';
import { quickReplies, draftsChanged } from './drafts';
import { trial, unmark } from './triage';
import { takeQuestions, takenToday } from './takes';
import { startTimer } from './watcher';
import { linkInArgv } from './teamsLinks';
import { registerLinks, takeLink } from './linkHandler';
import { placeInArgv, taskbarTasks } from './taskbar';
import { startNetwork } from './network';
import { refreshTray, startTray } from './tray';
import { panelPages, panelLeft, settingsView, badgeNow, showDrafts, showSettings } from './panel';
import { status, connect, whenFree, loadAgain, watchNetwork, checkTeams, report, teamsCheck } from './pageLoad';
import { teamsPage, createTeamsWindow, applyOfficeMenu, showTeams, openAtMessage, openPostInTeams, openPlace } from './teamsWindow';
import { callKeys } from './calls';
import './update';
import './guide';
import { accessChanged, pickAgent } from './agentuse';
import './presence';
import './callLock';
import { startMail } from './mail';
import { startLetters } from './letters';
import './calendar';

// ---------- settings & state ----------
// What only the main process can check: the models the AIs ready offer, the agents found here (shared/settings.ts validate).
const CONTEXT = { models: usable, agents: () => agents.detectAgents().map(a => a.id) };
let aiLook: Promise<unknown> = Promise.resolve(); // the AIs looked for again after "Do not use AI" changed (settings:set waits)

export function updateSettings(input: Record<string, unknown>) {
  const next: Record<string, unknown> = { ...settings };
  for (const [key, value] of Object.entries(input)) {
    if (!validate(key, value, CONTEXT)) throw Object.assign(new Error(key === 'jiraUrl' ? t('err.jiraUrl') : t('err.badSetting', { key })), { status: 400 });
    next[key] = value;
  }
  const old = { ...settings };
  Object.assign(settings, next);
  writeJson('settings.json', settings);
  if (settings.autostart !== old.autostart) applyAutostart();
  if (settings.theme !== old.theme) void applyTheme();
  if (settings.aiOff !== old.aiOff) aiLook = refreshAi().catch(e => log('ai:', errorText(e)));
  if (old.triage && !settings.triage && unmark(Object.values(state.drafts), Date.now())) draftsChanged(); // switched off, it brings everything back
  if (settings.aiSkip !== old.aiSkip) { // the cards' transcripts read again under the new list (withContext, triage), not sent as kept (2026-12-16)
    for (const d of Object.values(state.drafts)) delete d.context;
    draftsChanged();
  }
  if (JSON.stringify(settings.takeChannels) !== JSON.stringify(old.takeChannels) || settings.aiOff !== old.aiOff) void takeQuestions(); // counts from now; off, the look going on stops
  if (settings.officeMenu !== old.officeMenu) void applyOfficeMenu();
  if ((settings.teamsCallWindow !== old.teamsCallWindow || settings.desktopKeys !== old.desktopKeys) && status === 'ready') void whenFree('the setting', loadAgain); // Teams takes it at its start
  if (settings.micKey !== old.micKey || settings.cameraKey !== old.cameraKey) callKeys(); // a call going on holds the new ones at once
  if (settings.agentAccess !== old.agentAccess) accessChanged(!!settings.agentAccess); // Soroka's MCP server into the AI programs found, or out
  if (settings.jiraUrl !== old.jiraUrl) { // the chats' links, and the panel's cards, which read the address when they open
    if (status === 'ready') void jiraLinks().catch(e => log('jira links:', errorText(e)));
    for (const page of Object.values(panelPages)) page.webContents.reload();
  }
  if (settings.language !== old.language) { // every page of the app's own redraws in the new language; web pages (Outlook, Jira) keep what is typed in them
    i18n.setLang(settings.language as i18n.Lang);
    for (const w of BrowserWindow.getAllWindows()) if (w !== toastWin && w.webContents.getURL().startsWith('file:')) w.webContents.reload();
    settingsView?.webContents.reload(); // layers, not windows
    for (const page of Object.values(panelPages)) page.webContents.reload();
    taskbarTasks();
    if (status === 'ready') void whenFree('the language', applyTeamsLanguage); // Teams loads again in it
  }
  refreshTray();
  return settings;
}
// The user picked a theme: the app's windows switch at once; Teams does when its own theme is "as the operating system".
// If it does not, the app sets that in Teams (Settings → Appearance) once — only on the user's pick, never by itself.
async function applyTheme() {
  nativeTheme.themeSource = (settings.theme || 'system') as 'system' | 'light' | 'dark';
  if (status !== 'ready') return;
  await new Promise(r => setTimeout(r, 1500)); // Teams redraws within a moment
  if (await teams.themeFollowed().catch(() => true)) return;
  log('Teams theme does not follow the system: setting it');
  await serial(() => teams.followSystemTheme()).catch(e => log('theme:', errorText(e)));
}
// The user picked the app's language: Teams takes it too (its Settings → Language), once, on that pick. Set otherwise in
// Teams itself later, it stays as the user set it there.
async function applyTeamsLanguage() {
  if (status !== 'ready') return;
  const locale = i18n.current().locale;
  // Teams reloads its page in the new language: connected again at once, in the queue, not when the timer finds it gone
  await serial(async () => {
    if (!(await teams.setLanguage(locale))) return;
    log(`Teams language: ${locale}`);
    await new Promise(r => { teamsPage.once('did-navigate', r); setTimeout(r, 15_000); }); // Teams saves it, then reloads itself: not cut short
    await connect(false);
  })
    .catch(e => log('teams language:', errorText(e)));
}
const applyAutostart = () => app.setLoginItemSettings({
  openAtLogin: settings.autostart,
  ...(app.isPackaged ? {} : { path: process.execPath, args: [app.getAppPath()] }), // dev run: electron.exe <project>
});

export let quitting = false;

// ---------- IPC for the app's own windows ----------
handle('settings:get', () => settings);
handle('i18n:get', () => ({ ...i18n.current(), strings: i18n.table() }));
// AI switched on or off: answered once the AIs are looked for, or the guide and the settings read «none found» for seconds
// and the guide's «Next» skipped its step 3 (2026-12-16)
handle('settings:set', async (_e, input) => { const was = settings.aiOff; updateSettings(input); if (settings.aiOff !== was) await aiLook; return settings; });
handle('status:get', () => ({ teams: status, ai: aiInfo, ready: aiReady(), aiOff: settings.aiOff, quick: quickReplies(), version: app.getVersion(), check: teamsCheck,
  spent: state.spent.day === new Date().toDateString() ? state.spent.tokens : 0, triage: trial(Object.values(state.drafts), new Date().toDateString()), agent: !!pickAgent(), takes: takenToday(), itself: writesItself(settings) }));
handle('ai:login', (_e, id: string) => ai.login(String(id)));
handle('ai:install', (_e, id: string) => { const url = ai.installPage(String(id)); if (url) void shell.openExternal(url); }); // only the pages in the registry
handle('teams:check', () => checkTeams(false));
handle('report:copy', () => clipboard.writeText(report()));
handle('emoji:panel', () => app.showEmojiPanel());
handle('notify:test', () => toast({ title: t('toast.test'), message: t('toast.testText'), tone: 'accent' }));
handle('teams:show', () => showTeams());
handle('style:learn', logged('learn style', (_e, work: unknown) => learnStyle(work === true)));
handle('drafts:badge', () => badgeNow());
handle('chats:list', () => summaryChats());
handle('takes:places', async () => [...await store.channelList(), ...await store.takeChats()]);
handle('summary:run', (e, chatId: string, title: string, period: string, ask: unknown) => windowSummary(e.sender, String(chatId), String(title), String(period), askFrom(ask)));
handle('summary:handoff', logged('summary handoff', async (_e: unknown, chatId: string, title: string, period: string, ask: unknown) => {
  const req = await windowRequest(String(chatId), String(title), String(period), { ...askFrom(ask), plain: false }); // goes to an AI site: never the "Not to AI" chats
  if (!req) throw new Error(t(NONE[chatId] ?? 'sum.none'));
  await handoff(req, 'summaryModel');
}));
handle('models:get', () => models());
handle('models:check', logged('models', () => refreshModels()));
handle('summary:stop', (_e, chatId: string) => summaryRuns.get(String(chatId))?.abort());
handle('summary:at', (_e, chatId: string) => summaryAt(String(chatId)));
handle('summary:last', (_e, chatId: string) => state.summaries[String(chatId)]);
handle('summary:clear', (_e, chatId: string) => forget(String(chatId)));
handle('summary:open', (_e, chatId: string, mid: string, post?: string) => { log('summary: a point\'s message opened'); if (post) openPostInTeams(String(chatId), String(post)); else openAtMessage(String(chatId), String(mid)); });
handle('summary:nest', () => nest());
handle('decisions:get', () => decisions());
handle('decisions:remove', (_e, id: string) => removeDecision(String(id)));

// ---------- start ----------
// started again: with a Teams link Windows handed it (the user picked Soroka for them), that link; with a task of its taskbar menu, that; else the window
app.on('second-instance', (_e, argv) => { const link = linkInArgv(argv), place = placeInArgv(argv); if (link) void takeLink(link); else if (place) openPlace(place); else showTeams(); });
app.on('child-process-gone', (_e, d) => log(`process gone: ${d.type}${d.name ? ` ${d.name}` : ''}: ${d.reason} (${d.exitCode})`)); // the GPU's too
app.on('window-all-closed', () => { /* keep running in the tray */ });
// whatever still holds the quit back after 3 s (twice it was a window: a sign-in popup, a toast opened while closing), it ends anyway
app.on('before-quit', () => { quitting = true; panelLeft(); flushSession(); setTimeout(() => { log('quit held up: exiting'); app.exit(0); }, 3000); });
app.whenReady().then(async () => {
  app.dock?.hide();
  if (!settings.language) settings.language = i18n.systemLang(app.getSystemLocale()); // saved with the next settings change
  i18n.setLang(settings.language as i18n.Lang);
  if (lowMemory) log(`low memory mode: RAM ${(os.totalmem() / 2 ** 30).toFixed(1)} GB`);
  taskbarTasks();
  startTray();
  createTeamsWindow();
  void registerLinks(); // Soroka among Windows' apps for Teams links
  const link = linkInArgv(process.argv); // started by a Teams link: opened once Teams is there (after the window and the language)
  if (link) void takeLink(link);
  const place = placeInArgv(process.argv); // by a task of the taskbar's menu: the window at once, the place once Teams is there
  if (place) showTeams();
  refreshTray();
  startApi();
  void refreshAi().then(list => { // remind a few days before the Claude Code sign-in runs out
    const c = list.find(i => i.id === 'claude');
    const left = c?.expiresAt ? Date.parse(c.expiresAt) - Date.now() : Infinity;
    if (c?.loggedIn && left < 3 * 86_400_000)
      toast({ title: t('toast.expires'), message: t('toast.until', { date: new Date(Date.parse(c.expiresAt!)).toLocaleString(i18n.current().locale) }), long: true,
        actions: [{ label: t('act.renew'), run: () => ai.login('claude') }] });
  });
  if (firstRun) showTeams(); // Teams' own loading screen at once, not ~5 s of nothing till Microsoft's sign-in page shows
  startNetwork(); // before the load: started offline, it loads at once when the network comes (pageLoad.ts reloadNow), not 5 min on
  watchNetwork();
  startMail(); // the work mail's calendar
  startLetters(); // and its new letters
  await serial(() => connect(true));
  if (place) openPlace(place);
  if (firstRun) showSettings('guide'); // after the sign-in: over the Teams page they would hide its sign-in form
  startTimer();
  const count = pending().length;
  if (count) toast({ title: t('toast.waiting', { n: count }), message: t('toast.leftOver'), long: true, click: () => showDrafts(true) });
}).catch(e => log('start:', e.stack));
