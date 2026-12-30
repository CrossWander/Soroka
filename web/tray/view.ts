// What the panel shows, as main sends it at each change (src/tray.ts)
import { ref } from 'vue';
import { on } from '../shared/bridge';
import type { TrayView } from '../../src/shared/windows';

export const view = ref<TrayView | null>(null);
on('tray', v => { view.value = v; });
