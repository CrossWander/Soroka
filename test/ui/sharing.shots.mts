// The states of the user's share controls for shots.mts. The window is transparent in the app; here the page has the harness window's own
// background. The clock: 3:12 at the load. The picture is a drawn one.
import type { Spec } from './shots.mts';
import { lit } from './lib.mts';
const PIC = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 90"><rect width="160" height="90" fill="#f4f6fa"/><rect width="160" height="9" fill="#2b579a"/><rect x="8" y="16" width="90" height="6" fill="#444"/><path d="M8 30h140M8 40h140M8 50h110M8 60h130" stroke="#aab" stroke-width="3"/><rect x="110" y="66" width="38" height="16" fill="#7a9"/></svg>')}`;
const at = (over: object, press = false) => ({ act: `(async () => { __stub.emit('sharing', { ...${lit({ look: 'tab', paused: false, canPause: true, gone: false, mic: true, name: 'Екран 1', pic: PIC, ...over })}, since: Date.now() - 192_200 });
  await new Promise(r => setTimeout(r, 60)); ${press ? `document.querySelector('button.tab').click(); await new Promise(r => setTimeout(r, 500));` : ''} })()` });

export default {
  widths: [460],
  height: 320,
  ready: `true`,
  states: {
    tab: at({}), tabOpen: at({}, true), tabPaused: at({ paused: true }, true), tabGone: at({ gone: true }), tabMuted: at({ mic: false, canPause: false }, true),
    card: at({ look: 'card' }), cardOpen: at({ look: 'card' }, true), cardPaused: at({ look: 'card', paused: true }, true), cardGone: at({ look: 'card', gone: true, name: 'Звіт за тиждень — дуже довга назва вікна' }),
    panel: at({ look: 'panel' }), panelPaused: at({ look: 'panel', paused: true, mic: false }), panelGone: at({ look: 'panel', gone: true }),
  },
} satisfies Spec;
