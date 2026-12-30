// What is shared, as main sends it each second (src/ownShare.ts)
import { ref } from 'vue';
import { on } from '../shared/bridge';
import type { SharingView } from '../../src/shared/windows';

export const view = ref<SharingView | null>(null);
on('sharing', v => { view.value = v; });
