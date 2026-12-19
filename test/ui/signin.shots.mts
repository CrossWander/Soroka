// The sign-in card's states for shots.mts: the card is 392 px wide (src/toast.ts CARD) and draws itself, with its shadow, at
// the top of its window; ready once it has slid up (shots.mts stops the animation).
import type { Spec } from './shots.mts';
const at = (state: string) => ({ over: { atLoad: [['signin', state]] } });
export default { widths: [392], height: 300, ready: `!!document.querySelector('.card.shown')`,
  states: { ask: at('ask'), wait: at('wait'), done: at('done') } } satisfies Spec;
