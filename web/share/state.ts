// What the picker shows: the list read earlier in the call at once (none yet: «Gathering…»), the fresh one merged in as it
// comes. The event is listened to before the list is asked for: main renews its list before it tells, so nothing is lost.
import { ref } from 'vue';
import { invoke, on } from '../shared/bridge';
import { mergeShare, type Shown } from './merge';

export const shown = ref<Shown[]>([]);
export const loading = ref(true);
on('share', fresh => { shown.value = mergeShare(shown.value, fresh); loading.value = false; });
export const listed = invoke('share:sources').then(got => { shown.value = mergeShare(shown.value, got.sources); if (got.fresh) loading.value = false; });
