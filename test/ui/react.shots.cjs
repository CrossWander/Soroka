// The reactions window's states for test/ui/shots.cjs, at the size main gives it (src/drafts.ts showReactions: 380 x 470).
// No network in the harness: Teams' pictures fail on both pages and the glyphs show.
const answers = { 'react:get': { title: 'Олена Приклад', recent: ['party', 'clap', 'yes', 'heart', 'cool', 'fire'] } };
module.exports = {
  widths: [380],
  height: 470,
  ready: `!!document.querySelector('#grid .emoji')`,
  states: {
    first: { over: { answers } },
    search: { over: { answers }, act: `(s => { s.value = 'сердечк'; s.dispatchEvent(new Event('input')); })(document.querySelector('#search'))` },
    none: { over: { answers }, act: `(s => { s.value = 'серце'; s.dispatchEvent(new Event('input')); })(document.querySelector('#search'))` }, // nothing found: said so
    error: { over: { answers, fail: ['react:pick'] }, act: `document.querySelector('#grid .emoji').click()` },
    longName: { over: { answers: { 'react:get': { title: 'Дуже довга назва чату, яка не вміщується в шапку вікна реакцій', recent: [] } } } },
  },
};
