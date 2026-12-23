// What the strip shows (src/titleBar.ts stripState): main sends it whenever it changes, and a first one as the page loads, before
// the texts are in, so it is listened to as this module loads (before main.ts awaits anything). The page shows the last one it
// got, whether an event or the answer to strip:get.
import { ref } from 'vue';
import { on } from '../shared/bridge';
import type { StripState } from '../../src/shared/windows';

export const strip = ref<StripState>({ badge: { red: 0, dot: false }, bell: { dot: false, open: false }, busy: '', note: '', net: null, active: true, panel: false, settings: false, covered: false, quick: false, call: 0, head: null });
on('strip', s => { strip.value = s; });
