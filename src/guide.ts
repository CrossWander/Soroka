// The first-run guide (ui/guide.html): what Soroka adds to Teams, with its switches. Shown once after the first sign-in
// (base.ts firstRun) and from the tray. Its switches save through settings:set, as the settings page does.
import { handle, settings } from './base';
import { aiInfo, aiReady } from './aiuse';
import { showSettings, closeSettings } from './main';

handle('guide:get', () => ({
  ai: { ready: aiReady(), name: aiInfo.find(i => i.ready)?.name ?? '' }, aiOff: settings.aiOff, jiraUrl: settings.jiraUrl,
  quietFrom: settings.quietFrom, quietTo: settings.quietTo, remindAfter: settings.remindAfter, digestAt: settings.digestAt,
}));
// to: the settings in its place («Налаштування» on the last step; 'ai' — "how to connect" on the AI row).
// Either way closeSettings remembers the guide was closed (main.ts).
handle('guide:close', (_e, to?: unknown) => {
  if (to === 'settings' || to === 'ai') showSettings('settings', to === 'ai' ? 'ai' : undefined); else closeSettings();
});
