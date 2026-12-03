// What the card shows (ring): main sends it right after the page loads, before the texts are in, so it is listened to as this
// module loads (before main.ts awaits anything) and kept till the page draws it. Null (nothing to show) changes nothing.
import { ref } from 'vue';
import { on } from '../shared/bridge';
import type { RingView } from '../../src/shared/windows';

export const ring = ref<RingView | null>(null);
on('ring', r => { if (r) ring.value = r; });
