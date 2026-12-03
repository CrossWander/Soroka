// The sign-in card's states for shots.cjs: the card is 392 px wide (src/toast.ts CARD) and draws itself, with its shadow, at
// the top of its window; ready once it has slid up (shots.cjs stops the animation).
const at = state => ({ over: { atLoad: [['signin', state]] } });
module.exports = { widths: [392], height: 300, ready: `!!document.querySelector('.card.shown')`,
  states: { ask: at('ask'), wait: at('wait'), done: at('done') } };
