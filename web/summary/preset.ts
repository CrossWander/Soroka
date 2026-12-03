// What the tab opens with (summary:preset): main sends it right after the page loads, before the texts are in, so it is
// listened to as this module loads (before main.ts awaits anything) and kept till the page takes it (App.vue apply).
import { ref } from 'vue';
import { on } from '../shared/bridge';
import type { Preset } from '../../src/shared/drafts';

export const preset = ref<Preset | null>(null);
on('summary:preset', p => { preset.value = p; });
