// The first-run guide (ui/guide.html): what Soroka adds to Teams, with its switches. Shown once after the first sign-in
// (base.ts firstRun) and from the tray. Its switches save through settings:set, as the settings page does.
import { handle, log, errorText, serial, settings } from './base';
import { hhmm } from './filters';
import { toast } from './toast';
import { aiInfo, aiReady } from './aiuse';
import * as teams from './teams';
import { t } from './i18n';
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

// Step 3: bubbles on the window itself, one at a time, at Soroka's own buttons; then the guide's last step
const bubbles = (): teams.Bubble[] => {
  const common = { head: t('guide.of', { n: 3, total: 4 }), next: t('guide.next'), close: t('toast.close') };
  return [
    { ...common, anchor: '[data-tb-chips]', title: t('guide.b1.title'), text: t('guide.b1.text') },
    { ...common, anchor: '[data-tb-group]', title: t('guide.b2.title'), text: t('guide.b2.text'), sample: t('guide.sample.show'), sampleShown: t('guide.sample.shown') },
  ];
};
// The example card: a message card as a real one looks, in the corner, in the queue as any card. 'sample' is no draft, and
// its buttons only explain themselves (ui/toast.html): no AI, nothing sent, no chat opened.
function showSample() {
  const text = t('guide.sample.text');
  toast({ title: t('guide.sample.title'), message: text, hint: t('guide.sample.hint'), sample: true, long: true,
    reply: { n: 'sample', variants: [], ai: true, quick: [], msgs: [{ text, time: hhmm() }], brief: true, agent: false, marks: [] } });
}
handle('guide:sample', () => showSample());
let at = 0;
async function point(i: number): Promise<void> {
  at = i;
  const b = bubbles()[i];
  if (!b) return showSettings('guide', 4);
  // the buttons over the box come up a moment after a chat opens: up to 3 s for them; a missing one is skipped
  for (const end = Date.now() + (i === 0 ? 3000 : 0); ; await new Promise(r => setTimeout(r, 250))) {
    if (await teams.guideBubble(b).catch(() => false)) return;
    if (Date.now() >= end) return point(i + 1);
  }
}
const onAct = (act: teams.GuideAct) => {
  if (act === 'next') void point(at + 1).catch(e => log('guide:', errorText(e)));
  if (act === 'sample') showSample();
};
// the layer goes, so the window shows; a chat is opened (the self-chat) when none is in sight — none open, or the self-chat
// under Soroka's "on watch" cover at launch (leftOff is empty there), which goes — for the buttons over its box. A chat that would not
// open only skips the first bubble: ▤ needs none.
handle('guide:where', () => {
  closeSettings();
  void serial(async () => {
    await teams.watchGuide(onAct);
    try {
      if (!(await teams.leftOff())) { await teams.showChats(); await teams.openChat(await teams.selfChat()); await teams.pickHint(null); }
    } catch (e) { log('guide: no chat for the AI buttons:', errorText(e)); }
  }).then(() => point(0)).catch(e => { log('guide:', errorText(e)); showSettings('guide', 4); });
});
