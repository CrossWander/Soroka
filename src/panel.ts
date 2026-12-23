// The layers of the Teams window over its Teams page: the panel on its right (the answers, the summary), sliding in and out,
// and the settings (or the first-run guide) over it; where each sits (layout).
import { WebContentsView, nativeTheme, systemPreferences } from 'electron';
import { built, log, handle, saveState, pending, settings, preload, APP_ICON_URL } from './base';
import { badge } from './badge';
import { magpiePicture } from './icon';
import { summaryRuns } from './summary';
import { raised, top, below, caption, pushStrip, hotkey } from './titleBar';
import { teamsWin, teamsPage, teamsView, showTeams } from './teamsWindow';
import { noticesSeen } from './notices';
import { placeQuick } from './quickView';

// the panel on the right of the Teams page: its pages (web/drafts and web/summary, two tabs; web/notices, the bell's list), one on screen at a time
export type Tab = 'drafts' | 'summary' | 'notices';
export const panelPages: Partial<Record<Tab, WebContentsView>> = {};
export let panelTab: Tab | null = null; // null: the panel is closed
export let panelView: WebContentsView | null = null; // the tab's page on screen: it comes once it has loaded (openPanel)
export let panelGoing: WebContentsView | null = null; // the closed panel's page while it slides off
export let settingsView: WebContentsView | null = null; // the settings: a layer over the Teams page, as in Teams
export let settingsCover = false; // the first-run guide, faded in, is under Windows' buttons: these take its colours (the settings sit under the title bar)
// when "Replies" was last on screen: a result asked for after that gets the purple dot (src/badge.ts)
let panelSeenAt = Date.now();
export const badgeNow = () => badge(pending(), panelTab === 'drafts' ? Infinity : panelSeenAt);
const PANEL = 360, LEAST = 360; // LEAST: as narrow as Teams' page gets (desktop Teams' own least window): in a narrow window the panel lies over it
let arriving: WebContentsView | null = null; // the panel's page sliding in: over Teams, which narrows once it is in (openPanel)
export const layout = () => {
  const r = below(top()), teams = panelView && panelView !== arriving ? { ...r, width: Math.max(r.width - PANEL, Math.min(r.width, LEAST)) } : r;
  teamsView.setBounds(teams);
  placeQuick(teams); // the quick view over Teams while it loads in a call
  if (panelView !== arriving) panelView?.setBounds({ ...r, x: r.width - PANEL, width: PANEL });
  settingsView?.setBounds(settingsPage === 'settings' ? below(raised?.height ?? top()) : r); // the settings under the title bar, the guide over all
  caption();
};
// The panel sliding in or out, stepped here: Electron's own (setBounds' animate) drew it mirrored on Windows, in off the
// window and out to the left (seen live 2026-11-23). Eased: fast at the start coming in, at the end going out.
// The Teams page is not resized step by step: it does not draw that fast, and a page narrowed before it drew showed its old
// picture cut off on the right, Teams' header buttons with it (seen live 2026-11-24). It changes its width once, under the panel.
const sliding = new Map<WebContentsView, number>(); // a new slide of a page stops the one it had
function slide(view: WebContentsView, from: number, to: number, ms: number, done?: () => void) {
  const start = Date.now(), id = Math.random();
  sliding.set(view, id);
  const step = () => {
    if (teamsWin.isDestroyed() || sliding.get(view) !== id) return;
    const p = Math.min(1, (Date.now() - start) / ms), e = to < from ? 1 - (1 - p) ** 3 : p * p;
    view.setBounds({ ...view.getBounds(), x: Math.round(from + (to - from) * e) });
    if (p < 1) return void setTimeout(step, 8);
    sliding.delete(view);
    done?.();
    layout(); // and where a resize meanwhile wants them
  };
  step();
}

// The panel on the right of the Teams page, beside it rather than over it, with two tabs: the answers (web/drafts) and
// the summary (web/summary); and the bell's list (web/notices), a page of its own in the same place. A tab's page lives until the panel closes, so a summary goes on while "Replies" is on
// screen; closed, the panel's pages go: renderers less while it is not looked at. All but a summary still running in the
// background: its page stays, out of sight, till the panel closes again after the run.
// A new page is white until it draws, so it gets its colours and comes on screen once loaded; the closed panel slides in
// from the right over Teams, which narrows once it is in, and out the same way, Teams widened under it first; a tab of the
// open one takes the place of the other at once.
export const panelBg = () => (nativeTheme.shouldUseDarkColors ? '#1f1f1e' : '#f6f6f4'); // --bg of the panel's pages (web/shared/panel.css)
const motion = () => !systemPreferences.getAnimationSettings().prefersReducedMotion; // Windows' "Animation effects"
const loaded = (page: Electron.WebContents) => new Promise<void>(done => {
  if (!page.isLoadingMainFrame()) return done();
  const late = setTimeout(done, 500);
  page.once('did-finish-load', () => { clearTimeout(late); done(); });
});
export function panelLeft() { // the page on screen goes, or the app quits: what it had is seen
  if (panelTab === 'drafts') panelSeenAt = Date.now();
  if (panelTab === 'notices') noticesSeen();
}
export function openPanel(tab: Tab) {
  let page = panelPages[tab];
  if (!page) {
    page = panelPages[tab] = new WebContentsView({ webPreferences: { preload } });
    page.setBackgroundColor(panelBg());
    page.webContents.loadFile(built(tab), { query: { magpie: magpiePicture() } }); // the empty screens' magpie (web/drafts, web/summary)
    page.webContents.on('before-input-event', hotkey);
  }
  if (panelTab !== tab) panelLeft();
  if (panelTab !== tab) log(`panel: ${tab}`);
  panelTab = tab;
  pushStrip();
  const view = page;
  void loaded(view.webContents).then(() => {
    if (panelTab !== tab || panelPages[tab] !== view || panelView === view) return; // closed or another tab meanwhile, or there
    const comes = !panelView && motion(), r = below(top());
    if (panelView) teamsWin.contentView.removeChildView(panelView);
    if (comes) { arriving = view; view.setBounds({ ...r, x: r.width, width: PANEL }); } // just past the window's right edge
    teamsWin.contentView.addChildView(view, 1); // above Teams, under the settings
    panelView = view;
    layout();
    if (comes) slide(view, r.width, r.width - PANEL, 180, () => { if (arriving === view) arriving = null; }); // then Teams narrows
    pushStrip();
  });
  return page.webContents;
}
export function closePanel() {
  if (!panelTab) return;
  panelLeft();
  const going = panelView, pages = (Object.keys(panelPages) as Tab[]).flatMap(tab => {
    const page = panelPages[tab]!.webContents;
    if (tab === 'summary' && summaryRuns.has(page.id)) {
      // a summary going on in the background ends with a toast and keeps its page: the tab opened again shows the run, then
      // its result, not a new page's picker
      if (settings.summaryBackground) return [];
      summaryRuns.get(page.id)!.abort();
    }
    delete panelPages[tab];
    return [page];
  });
  log(`panel: closed${panelPages.summary ? ', the summary goes on' : ''}`);
  panelTab = null; panelView = null; panelGoing = going; arriving = null;
  layout(); // Teams takes its width back under the panel, which slides off to the right
  pushStrip();
  const gone = () => {
    if (teamsWin.isDestroyed()) return;
    if (going && going !== panelView) teamsWin.contentView.removeChildView(going); // a kept summary page may be back already
    for (const page of pages) page.close();
    if (panelGoing === going) { panelGoing = null; caption(); } // Windows' buttons in Teams' colours once it is gone
  };
  if (!going || !motion()) return gone();
  // off once Teams has drawn itself wider under it (~200 ms): sliding at once uncovered a blank band, then Teams jumped in
  const drawn = teamsPage.executeJavaScript('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r))))').catch(() => {});
  void Promise.race([drawn, new Promise(r => setTimeout(r, 400))]).then(() => {
    // ponytail: back during the 150 ms slide itself, its slide in stops this one and gone() never runs: the other tab's page
    // stays till quit; close those pages at once if it ever matters
    if (going === panelView) return gone(); // the kept summary page opened again meanwhile: it stays where it is
    const { x } = going.getBounds();
    slide(going, x, x + PANEL, 150, gone);
  });
}
export const toPanel = (event: string) => { for (const page of Object.values(panelPages)) page.webContents.send(event); };
handle('panel:tab', (_e, tab: string) => { if (tab === 'drafts' || tab === 'summary') openPanel(tab); });
handle('panel:close', () => closePanel());
// The answers. From the tray or a toast (show) the window comes up too.
export function showDrafts(show = false) {
  if (show) showTeams();
  openPanel('drafts').send('drafts');
}
export const showNotices = () => openPanel('notices').send('notices'); // the bell's list; its page may have been kept under another tab
// The window hidden or minimized: the list goes, or what comes meanwhile would count as looked at once another tab takes its
// place. A summary still going on under it, which closing the panel stops, comes back instead
export function noticesAway() {
  if (panelTab !== 'notices') return;
  const summary = panelPages.summary?.webContents;
  if (summary && summaryRuns.has(summary.id)) openPanel('summary'); else closePanel();
}

// The settings cover the Teams page under the title bar, whose ⚙ closes them again (as ▤ the panel); a press elsewhere in
// Teams' header closes them too (teamsUi: its search or menus would open under them). Their view is transparent: the page
// fades in over Teams from its first frame and out before it goes (web/settings).
// The first-run guide (web/guide) is the same layer with its own page, over the whole window: Windows' buttons take its
// colours halfway through. at: the guide's step, or the settings' section.
export let settingsPage: 'settings' | 'guide' = 'settings';
export function showSettings(page: 'settings' | 'guide' = 'settings', at?: number | string) {
  showTeams(); // closes one open already: it comes back fresh, at the top
  settingsPage = page;
  if (page === 'settings') settingsCover = false; // straight from the guide (its last step, "how to connect"): the header's colours
  const view = settingsView = new WebContentsView({ webPreferences: { preload } });
  view.setBackgroundColor('#00000000');
  view.webContents.loadFile(built(page), { query: { ...(at === undefined ? {} : { at: String(at) }), ...(page === 'guide' ? { icon: APP_ICON_URL } : {}) } });
  teamsWin.contentView.addChildView(view);
  layout(); // its bounds
  view.webContents.focus();
  pushStrip(); // ⚙ shows pressed
  if (page === 'guide') setTimeout(() => { if (settingsView === view) { settingsCover = true; caption(); } }, 80);
}
export function closeSettings() {
  const view = settingsView;
  if (!view) return;
  if (settingsPage === 'guide') saveState(); // the guide closed any way (✕, ⚙, the window hidden): state.json, so firstRun is over
  settingsView = null;
  layout();
  teamsPage.focus();
  pushStrip();
  setTimeout(() => { if (!settingsView) { settingsCover = false; caption(); } }, 60);
  // a text field saves when it loses focus: let the one being typed in save, and the page fade out, then close it
  const out = view.webContents.executeJavaScript(`document.activeElement?.blur(); document.documentElement.classList.add('leaving')`).catch(() => {});
  void Promise.all([out, new Promise(done => setTimeout(done, teamsWin.isVisible() && motion() ? 130 : 0))]).finally(() => {
    if (!teamsWin.isDestroyed()) teamsWin.contentView.removeChildView(view);
    view.webContents.close();
  });
}
handle('settings:close', () => closeSettings());
