// The strip's states for shots.cjs: the 32 px bar at the top of a window, wide and narrow, light and dark. The icon is the
// app's own, passed in the query as main does.
const icon = `data:image/png;base64,${require('../../dist/icon').png(72).toString('base64')}`;
const STATE = { badge: { red: 0, dot: false }, busy: '', note: '', net: null, active: true, panel: false, settings: false, covered: false, quick: 0 };
const at = over => ({ query: { icon }, over: { answers: { 'strip:get': { ...STATE, ...over } } } });

module.exports = {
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
    pressed: at({ panel: true, settings: true, badge: { red: 0, dot: true } }),
    covered: at({ covered: true }),
    quick: at({ quick: Date.now() - 760_000, note: 'Teams завантажується…' }), // the quick view up: its chip, the call's time
  },
};
