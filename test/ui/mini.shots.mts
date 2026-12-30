// The compact call window's states for shots.mts. The clock stands still: Date.now is fixed in the page and `since` in the call
// that is sent, so every run draws the same time (12:34, in the last state 1:02:05). The call comes with the act, as the first
// one, so `folded` applies. The window is transparent in the app; here the page has the harness window's own background.
import type { Spec } from './shots.mts';
import { lit } from './lib.mts';
const SINCE = 1_800_000_000_000;
const at = (over: object, s = 754) => `Date.now = () => ${SINCE + s * 1000}; __stub.emit('mini', ${lit({ mic: true, video: true, hand: false, count: 4, speaker: '', people: [],
  title: 'Планування спринту', since: SINCE, folded: false, others: false, share: null, ...over })})`;
const SHARE = { look: 'tab', since: SINCE + 562_000, paused: false, canPause: true, gone: false, mic: true, name: 'Екран 1', pic: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=' };

export default {
  widths: [400],
  height: 280,
  ready: `!!document.querySelector('button')`,
  states: {
    speaking: { act: at({ speaker: 'Олена Приклад' }) },
    quiet: { act: at({}) },
    off: { act: at({ speaker: 'Олена Приклад', mic: false, video: false, hand: true }) },
    unknown: { act: at({ mic: null, video: null, hand: null, count: 0 }) },
    long: { act: at({ speaker: 'Олександра-Вікторія Приклад-Прикладенко з дуже довгим підписом', title: 'Щотижнева зустріч команди про планування, ризики та релізи', count: 12 }) },
    hours: { act: at({ speaker: 'Олена Приклад', count: 1 }, 3725) },
    bar: { act: at({ folded: true }) },
    barOff: { act: at({ folded: true, mic: false, video: false, hand: true }) },
    othersOff: { act: at({ speaker: 'Олена Приклад', count: 12, others: true }) },
    barOthersOff: { act: at({ folded: true, others: true }) },
    share: { act: at({ speaker: 'Олена Приклад', share: SHARE }) },
    sharePaused: { act: at({ share: { ...SHARE, paused: true } }) },
    shareGone: { act: at({ share: { ...SHARE, gone: true } }) },
    tuckedRight: { act: at({ speaker: 'Олена Приклад', tucked: 'right' }) },
    tuckedLeft: { act: at({ folded: true, tucked: 'left' }) },
  },
} satisfies Spec;
