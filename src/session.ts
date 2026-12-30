// What web pages may do: Teams' session (permissions, no telemetry, downloads, the sign-in kept), the windows they open, where they go
import { app, BaseWindow, BrowserWindow, Menu, dialog, session, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { data, ownPage, log, errorText, settings, APP_ICON } from './base';
import { TEAMS_PAGE, DESKTOP_LINK } from './teams';
import { pickShare } from './calls';
import { teamsPage, teamsWin } from './teamsWindow';
import { letIn, takeWindow, teamsOwn, windowOf } from './callWindow';
import { t } from './i18n';
import { failPage } from './failPage';
import { magpiePicture } from './icon';

export function teamsSession() {
  const ses = session.fromPartition('persist:teams');
  const platform = { win32: 'Windows NT 10.0; Win64; x64', darwin: 'Macintosh; Intel Mac OS X 10_15_7' }[process.platform as string] ?? 'X11; Linux x86_64';
  ses.setUserAgent(`Mozilla/5.0 (${platform}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${process.versions.chrome.split('.')[0]}.0.0.0 Safari/537.36`, 'ru-RU,ru');
  // Calls and meetings are taken in this window: Teams' own pages get the microphone, camera and speaker choice, sharing
  // a screen or a window the user picks (pickShare), writing to the clipboard (its "Copy link"), and the screen kept on in a
  // call (screen-wake-lock: refused, it could go dark in a long call without video, 2026-12-16); reading the clipboard they do
  // not get. Its notifications stay off (the app shows its own).
  const ALLOWED = ['media', 'speaker-selection', 'fullscreen', 'clipboard-sanitized-write', 'display-capture', 'screen-wake-lock'];
  // a refusal goes to the log once a run per permission and host (never the address: it may carry a token), so "it did
  // nothing" (a link that did not copy) shows which page asked for what
  const refused = new Set<string>();
  ses.setPermissionRequestHandler((wc, permission, done, details) => {
    // "Open in the desktop app": on the web Teams starts Office through a hidden frame, which asks for openExternal. Its links
    // only (DESKTOP_LINK), asked by Teams' own document: requestingUrl is the frame that started it, never a site in a tab
    // Teams' own window for a call (callWindow.ts) is drawn by Teams at about:blank; a site in a tab may open one there too, and a
    // site's frame in the call's window may hold an empty one (not the main frame; a hidden frame's Office link is the main one's: tried 2026-12-29)
    const ok = (TEAMS_PAGE.test(details.requestingUrl) || details.isMainFrame && /^about:blank/.test(details.requestingUrl) && teamsOwn(wc)) && (ALLOWED.includes(permission)
      || permission === 'openExternal' && 'externalURL' in details && DESKTOP_LINK.test(details.externalURL ?? ''));
    const what = `${permission} for ${URL.parse(details.requestingUrl)?.host || '?'}`;
    if (!ok && !refused.has(what)) { refused.add(what); log(`permission refused: ${what}`); }
    done(ok);
  });
  // checks too, which Electron allows by default: the web pages of chat links open in this session and get none
  ses.setPermissionCheckHandler((_wc, _permission, origin) => TEAMS_PAGE.test(`${origin}/`));
  ses.setDisplayMediaRequestHandler(pickShare);
  // Microsoft's telemetry is not sent and its in-app surveys (floodgate) are not loaded: nothing Soroka or the user needs from
  // them, 1.2 MB of script less, no reports of what is done in this window (seen 2026-11-24). Teams' telemetry worker still
  // runs: Teams' service worker gives it from its own cache, which no filter here sees.
  ses.webRequest.onBeforeRequest({ urls: [
    '*://*.events.data.microsoft.com/*', // the telemetry (OneCollector), from the page and from that worker
    'https://res.cdn.office.net/admincenter/admin-main/floodgate/*', // the surveys
    'https://admin.microsoft.com/api/instrument/*', // the surveys' own reports
  ] }, (_d, done) => done({ cancel: true }));
  // Downloads: Chromium writes a file in %TEMP% and at the end moves it into place. The user's antivirus (ESET) lets an
  // unsigned program write into Desktop and Downloads but not move a file there: every download stopped at that move,
  // interrupted at 0 bytes, nothing saved (2026-11-27; a signed program, Chrome or PowerShell, may). So the file comes
  // into the app's own folder, where the move is allowed, and is copied to where the user saves it, in the app's own
  // "Save as" shown meanwhile. A download's address goes to the log by its host only: it may carry a token.
  const staged = path.join(data, 'downloads');
  fs.rmSync(staged, { recursive: true, force: true }); // what a quit in the middle of a download left there
  let lastDir = '';
  ses.on('will-download', (_e, item, wc) => {
    const what = `${item.getMimeType() || '?'} from ${URL.parse(item.getURL())?.host || item.getURL().split(':')[0]}, ${wc === teamsPage ? 'the Teams page' : wc ? 'another page' : 'no page'}`;
    const temp = path.join(staged, crypto.randomUUID(), item.getFilename()); // a folder each: the file keeps its own name
    fs.mkdirSync(path.dirname(temp), { recursive: true });
    item.setSavePath(temp);
    log(`download: started (${what}), ${item.getTotalBytes()} bytes`);
    let target: string | null | undefined, finished = ''; // target: undefined while the user chooses, null if not saved
    const drop = () => fs.rm(path.dirname(temp), { recursive: true, force: true }, () => {});
    const settle = () => {
      if (target === undefined || !finished) return;
      if (!target || finished !== 'completed') return drop();
      fs.copyFile(temp, target, err => { log(`download: ${err ? `not copied to the chosen place: ${errorText(err)}` : 'saved'} (${what})`); drop(); });
    };
    const options = { defaultPath: path.join(lastDir || app.getPath('downloads'), item.getFilename()) }, owner = BaseWindow.getFocusedWindow();
    void (owner ? dialog.showSaveDialog(owner, options) : dialog.showSaveDialog(options)).then(r => {
      target = r.canceled || !r.filePath ? null : r.filePath;
      if (target) lastDir = path.dirname(target);
      else if (!finished) item.cancel();
      settle();
    });
    item.on('updated', (_e, state) => { if (state === 'interrupted') log(`download: interrupted at ${item.getReceivedBytes()} bytes (${what})`); });
    item.once('done', (_e, state) => { finished = state; log(`download: ${state}, ${item.getReceivedBytes()} of ${item.getTotalBytes()} bytes (${what})`); settle(); });
  });
  // Microsoft's sign-in keeps the user signed in with session cookies: a browser restores them after a restart, Electron
  // dropped them, and once Teams' day-long token ran out the user signed in again. Kept for 90 days in the session's own
  // encrypted store, as the browser keeps them (renewed on every sign-in); Microsoft's own persistent one lasts as long.
  const SIGN_IN = /(^|\.)login\.(microsoftonline|microsoft|live)\.com$/;
  ses.cookies.on('changed', (_e, c, _cause, removed) => {
    if (removed || !c.session || !SIGN_IN.test(c.domain ?? '')) return;
    void ses.cookies.set({ url: `https://${(c.domain ?? '').replace(/^\./, '')}${c.path ?? '/'}`, name: c.name, value: c.value,
      ...(c.hostOnly ? {} : { domain: c.domain }), path: c.path, secure: c.secure, httpOnly: c.httpOnly, sameSite: c.sameSite,
      expirationDate: Date.now() / 1000 + 90 * 86_400 }).catch(e => log('sign-in cookie:', errorText(e)));
  });
  void ses.cookies.get({}).then(all => log(`sign-in cookies kept: ${all.filter(c => SIGN_IN.test(c.domain ?? '')).length}`));
  // Spelling in Ukrainian, Russian and English, in Teams and in Soroka's own pages (the default session); both had `ru` alone.
  // Windows' own checker does the work: no Hunspell `.bdic` is downloaded (none in the profile; each language says
  // `downloading`, then `ready` 0.2 s later, with no download), seen 2026-12-06; the `spelling:` lines say it every run.
  for (const [name, s] of [['teams', ses], ['own', session.defaultSession]] as const) {
    const said = (what: string) => (_e: Electron.Event, code: string) => log(`spelling: ${name} ${code}: ${what}`);
    s.on('spellcheck-dictionary-initialized', said('ready'));
    s.on('spellcheck-dictionary-download-begin', said('downloading'));
    s.on('spellcheck-dictionary-download-success', said('downloaded'));
    s.on('spellcheck-dictionary-download-failure', said('download failed'));
    const want = ['uk', 'ru', 'en-US'], have = s.availableSpellCheckerLanguages, missing = want.filter(l => !have.includes(l));
    s.setSpellCheckerLanguages(want.filter(l => have.includes(l))); // another would throw
    log(`spelling: ${name}: ${s.getSpellCheckerLanguages().join(',')}${missing.length ? `; not available: ${missing.join(',')}` : ''}`);
  }
}
// the cookies (the sign-in among them) and the page's storage are written out, not left to the next lazy write
export const flushSession = () => { const ses = session.fromPartition('persist:teams'); void ses.cookies.flushStore(); ses.flushStorageData(); };
// The windows pages open (window.open), Teams' and those of the pages opened from it alike. Microsoft's sign-in, and links
// (Outlook from the apps menu, links in messages) in a window of the app: Teams' session, so Microsoft 365 opens signed in.
// Only web pages: other schemes would start programs, and window.open does not say which frame asked (a site in a Teams tab
// could start one with no click). Logged by the scheme; Office's links go by the permission above.
// "Links: in the browser" sends the pages to the default browser; Microsoft's sign-in stays here, Teams needs it, and so do the apps of Teams' Office menu (the dotted grid), whose
// Microsoft addresses carry the account: login_hint. A page asks for no frameless, transparent or always-on-top window,
// which could pass for a card of the app or a sign-in prompt, nor an unseen one that takes the keyboard: its window is a plain one of
// Soroka's own options, its address in the title. Of the page's features (Electron takes any window option by its name there) the size alone.
const MICROSOFT = /^https:\/\/([\w-]+\.)*(microsoft\.com|microsoft365\.com|office\.com|office365\.com|sharepoint\.com|live\.com|cloud\.microsoft)\//;
export const PLAIN: Electron.BrowserWindowConstructorOptions = { frame: true, transparent: false, alwaysOnTop: false, skipTaskbar: false, fullscreen: false,
  kiosk: false, titleBarStyle: 'default', icon: APP_ICON, autoHideMenuBar: true };
const plainWindow = (size?: Electron.Size): Electron.WindowOpenHandlerResponse => ({ action: 'allow', createWindow: options => {
  // the page comes with the options (Electron's types do not say so)
  const { webContents, webPreferences, width, height } = options as Electron.BrowserWindowConstructorOptions & { webContents: Electron.WebContents };
  const side = (n: unknown, normal: number) => Math.min(Math.max(Number(n) || normal, 320), 1600);
  return new BrowserWindow({ ...PLAIN, width: side(width, 800), height: side(height, 600), ...size, webContents, webPreferences } as Electron.BrowserWindowConstructorOptions).webContents;
} });
// A page may call window.open in a loop: it would fill the screen, or the user's browser. ponytail: by the number alone; which frame asked, and
// whether the user pressed anything in it, Electron does not say
const opened: number[] = [];
function tooMany() {
  const now = Date.now();
  while (opened.length && now - opened[0]! > 10_000) opened.shift();
  if (opened.length < 5 && BrowserWindow.getAllWindows().length < 30) { opened.push(now); return false; }
  if (now - saidMany > 60_000) { saidMany = now; log('link refused: too many windows at once'); }
  return true;
}
let saidMany = 0;
const refusedLinks = new Set<string>();
function openWindow(wc: Electron.WebContents, { url }: Electron.HandlerDetails): Electron.WindowOpenHandlerResponse {
  if (/^about:blank/.test(url) && letIn(wc)) return takeWindow(); // a call's
  if (!/^https?:\/\//.test(url)) {
    const scheme = url.split(':')[0]; // once a run each, 20 at most: a page may try one in a loop, or make new ones up
    if (refusedLinks.size < 20 && !refusedLinks.has(scheme)) { refusedLinks.add(scheme); log(`link refused: ${scheme}:`); }
    return { action: 'deny' };
  }
  if (tooMany()) return { action: 'deny' };
  if (/^https:\/\/login\.(microsoftonline|live)\.com\//.test(url)) return plainWindow();
  // Teams' own windows (a meeting's content, an app, its pages) stay in the app with its session, as in the Teams app
  if (settings.links === 'browser' && !TEAMS_PAGE.test(url) && !(MICROSOFT.test(url) && /[?&]login_hint=/.test(url))) { void shell.openExternal(url); return { action: 'deny' }; }
  return plainWindow({ width: 1200, height: 820 });
}
// a page must not veto closing its window: a sign-in popup Teams opened did, and that cancelled the quit from the tray.
// The app's own pages never leave for the web: a link there opens in the browser.
// A server asking for a Windows or a password sign-in of its own (a company's sign-in server, a proxy): not answered, the
// page stops there. Logged by host and scheme, to tell this from a network failure.
app.on('login', (_e, _wc, details, info) => log(`auth asked: ${info.host} (${info.scheme}${info.isProxy ? ', proxy' : ''}) for ${URL.parse(details.url)?.host ?? '?'}`));
// A server asking for the user's certificate, their name in it: Electron would give the first one of Windows' store to any site by itself.
// The user is asked, once a run for each site, one question at a time; with one up the others get none
const certificates = new Map<string, Electron.Certificate | undefined>();
let certAsked = false;
app.on('select-client-certificate', (e, _wc, url, list, give) => {
  e.preventDefault();
  const site = URL.parse(url)?.host || url, none = Math.min(list.length, 5);
  if (certificates.has(site) || certAsked) return give(certificates.get(site));
  certAsked = true;
  void dialog.showMessageBox({ type: 'question', title: 'Soroka', message: t('cert.ask', { site }), detail: t('cert.askText'), noLink: true, defaultId: none, cancelId: none,
    buttons: [...list.slice(0, none).map(c => `${c.subjectName} (${c.issuerName})`), t('cert.none')] }).then(r => list[r.response === none ? -1 : r.response], () => undefined).then(c => {
    certAsked = false;
    certificates.set(site, c);
    log(`certificate asked: ${site}: ${c ? 'given' : 'not given'}`);
    give(c);
  });
});
// Right-click in a text field or on selected text: the spelling's suggestions and "Add to dictionary", then cut, copy and
// paste, done in the page clicked: a menu role acts on the focused window, and a card is focusable only once its reply
// field opens (toast:focus). The page may be gone under the open menu (a card's own timer): then a pick does nothing.
// Elsewhere no menu; where Teams shows a menu of its own (a message) it cancels the right-click and this one never comes.
function editMenu(wc: Electron.WebContents, p: Electron.ContextMenuParams) {
  if (!p.isEditable && !p.selectionText.trim()) return;
  const live = (fn: () => void) => () => { if (!wc.isDestroyed()) fn(); }; // Electron throws on a page gone: its error dialog
  const word = p.misspelledWord;
  const spelling: Electron.MenuItemConstructorOptions[] = word ? [
    ...p.dictionarySuggestions.slice(0, 5).map(s => ({ label: s, click: live(() => wc.replaceMisspelling(s)) })),
    { label: t('ctx.addWord'), click: live(() => wc.session.addWordToSpellCheckerDictionary(word)) }, { type: 'separator' }] : [];
  Menu.buildFromTemplate([...spelling,
    ...(p.isEditable ? [{ label: t('ctx.cut'), enabled: p.editFlags.canCut, click: live(() => wc.cut()) }] : []),
    { label: t('ctx.copy'), enabled: p.editFlags.canCopy, click: live(() => wc.copy()) },
    ...(p.isEditable ? [{ label: t('ctx.paste'), enabled: p.editFlags.canPaste, click: live(() => wc.paste()) }] : []),
  ]).popup({ window: BrowserWindow.fromWebContents(wc) ?? windowOf(wc) ?? teamsWin }); // a view: its own window (a call's, a chat's), else (Teams, the panel, the settings) the Teams one
}
app.on('web-contents-created', (_e, wc) => {
  wc.setWindowOpenHandler(d => openWindow(wc, d));
  wc.on('context-menu', (_e, p) => editMenu(wc, p));
  wc.on('will-prevent-unload', e => e.preventDefault());
  // A web page that did not load (no network, a site of the company's network without VPN) gets an error page of its own
  // (failPage.ts): Electron draws none, the window stayed white. Not the Teams page, its sign-in included (pageLoad.ts
  // reloads it), nor Teams' own windows or the app's pages; a load cut short (-3: another load, a download) is no failure.
  wc.on('did-fail-load', (_e, code, text, url, mainFrame) => {
    if (!mainFrame || code === -3 || wc === teamsPage || !/^https?:\/\//.test(url) || TEAMS_PAGE.test(url)) return;
    log(`web page: ${URL.parse(url)?.host || '?'} did not load: ${text} (${code})`);
    void wc.loadURL(failPage(url, text, { title: t('web.failTitle'), hint: t('web.failHint'), retry: t('web.retry') }, magpiePicture())).catch(() => {});
  });
  wc.on('will-navigate', (e, url) => {
    if (!ownPage(wc.getURL()) || ownPage(url)) return;
    e.preventDefault();
    if (/^https?:\/\//.test(url)) void shell.openExternal(url);
  });
});
// A web page in a window of the app has no address bar: its title says whose page it is ("login.microsoftonline.com — Sign in"), from the
// moment the page comes: one without a title of its own kept the host of the page before it. An empty page or a blob: a site has made goes
// by the site; '' of the app's own pages and its error page (failPage), which no site can open here; '?' of one that hides whose it is.
const hostOf = (url: string) => (/^https?:/.test(url) ? URL.parse(url)?.host ?? '' : '');
export const whose = (url: string, origin: string) => (/^(?:file|data):/.test(url) ? '' : hostOf(url) || hostOf(origin) || '?');
app.on('browser-window-created', (_e, win) => {
  const host = () => whose(win.webContents.getURL(), win.webContents.mainFrame.origin);
  win.webContents.on('did-navigate', () => { const h = host(); if (h) win.setTitle(h); });
  win.webContents.on('page-title-updated', (e, title) => {
    const h = host();
    if (!h) return;
    e.preventDefault();
    win.setTitle(`${h} — ${title}`);
  });
});
