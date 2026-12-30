// The strip's states for shots.mts: the 32 px bar at the top of a window, wide and narrow, light and dark. The icon is the
// app's own, passed in the query as main does.
import { createRequire } from 'module';
import type { Spec } from './shots.mts';
const icon = `data:image/png;base64,${(createRequire(import.meta.url)('../../dist/icon') as { png(size: number): Buffer }).png(72).toString('base64')}`;
const STATE = { badge: { red: 0, dot: false }, mail: { unread: 0, open: false }, busy: '', note: '', net: null, active: true, panel: false, settings: false, covered: false, quick: 0, share: null };
const at = (over: object) => ({ query: { icon }, over: { answers: { 'strip:get': { ...STATE, ...over } } } });

export default {
  widths: [900, 420],
  height: 48,
  ready: `!!document.querySelector('#drafts[aria-pressed]')`,
  states: {
    plain: at({}),
    red: at({ badge: { red: 3, dot: false } }),
    many: at({ badge: { red: 12, dot: false } }),
    dot: at({ badge: { red: 0, dot: true } }),
    busy: at({ busy: 'Сорока пише відповідь Олені Прикладній' }),
    busyLong: at({ busy: 'Сорока перечитує останні двісті повідомлень чату проєкту, щоб зібрати підсумок для вас', badge: { red: 3, dot: false } }),
    note: at({ note: 'Teams не відповідає' }),
    offline: at({ net: { text: 'Немає зв’язку · 3 хв', tip: 'Немає зв’язку з 18:39', back: false }, badge: { red: 3, dot: false } }),
    back: at({ net: { text: 'Підключаюся…', tip: 'Мережа повернулась', back: true } }),
    inactive: at({ active: false, badge: { red: 3, dot: false }, busy: 'Сорока пише відповідь' }),
    mail: at({ mail: { unread: 3, open: false }, badge: { red: 2, dot: false } }),
    mailMany: at({ mail: { unread: 100, open: false }, badge: { red: 12, dot: false } }),
    mailOpen: at({ mail: { unread: 24, open: true } }),
    mailNone: at({ mail: null }),
    pressed: at({ panel: true, settings: true, badge: { red: 0, dot: true } }),
    covered: at({ covered: true }),
    share: at({ call: Date.now() - 760_000, share: { since: Date.now() - 192_000, paused: false } }), // the user shares a screen: the call's pill in red, on a pause in amber
    sharePaused: at({ call: Date.now() - 760_000, share: { since: Date.now() - 192_000, paused: true } }),
    quick: at({ quick: Date.now() - 760_000, note: 'Teams завантажується…' }), // the quick view up: its chip, the call's time
  },
} satisfies Spec;
