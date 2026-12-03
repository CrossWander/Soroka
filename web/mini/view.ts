// What main sends the compact window each second (the mini event), kept as it comes: main.ts imports this first, so the
// listener is there before the texts are awaited and the card shows the last call it got. The first one also sets when the call
// began and whether the page starts folded; after that the page's own folding counts (a look may be on its way already).
import { ref } from 'vue';
import { on } from '../shared/bridge';
import type { MiniView } from '../../src/shared/windows';

export const view = ref<MiniView | null>(null);
export const folded = ref(false);
export const since = ref(0);
export const now = ref(Date.now()); // the clock reads this: it moves with each event and each second (App.vue)
on('mini', v => {
  if (!view.value) { since.value = v.since; folded.value = v.folded; }
  view.value = v;
  now.value = Date.now();
});
