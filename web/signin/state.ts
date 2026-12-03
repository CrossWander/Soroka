// The card's state (the signin event): main sends it right after the page loads and on every change. It is listened to as
// this module loads (before main.ts awaits anything) and kept till the card takes it (App.vue); the card shows the last one.
import { shallowRef } from 'vue';
import { on } from '../shared/bridge';
import type { SignInState } from '../../src/shared/windows';

// an object per event: the same state again is measured again, as the card always did
export const signin = shallowRef<{ state: Exclude<SignInState, ''> } | null>(null);
on('signin', state => { if (state === 'ask' || state === 'wait' || state === 'done') signin.value = { state }; });
