<script setup lang="ts">
// Teams asks to sign in again: one card that follows the sign-in through (asked, Microsoft's window open, signed in) and goes
// on to the next state in place. The window is transparent: the card draws itself with its shadow and tells main its height
// (signin:size); main puts the window in the corner and shows it, and only then does the card slide up, once.
import { computed, nextTick, ref, watch } from 'vue';
import { invoke } from '../shared/bridge';
import { t } from '../shared/i18n';
import { signin } from './state';

type Name = 'go' | 'later' | 'show';
const STATES: Record<'ask' | 'wait' | 'done', { title: string; text: string; actions: [label: string, name: Name, primary?: true][] }> = {
  ask: { title: 'signin.title', text: 'signin.why', actions: [['act.signIn', 'go', true], ['signin.later', 'later']] },
  wait: { title: 'signin.wait', text: 'signin.waitText', actions: [['signin.show', 'show']] },
  done: { title: 'signin.done', text: 'signin.doneText', actions: [] },
};
const card = ref<HTMLElement>(), shown = ref(false);
const view = computed(() => signin.value && { state: signin.value.state, ...STATES[signin.value.state] });
const act = (name: Name) => invoke('signin:act', name).catch(() => {});

watch(signin, async s => {
  if (!s) return;
  await nextTick();
  await invoke('signin:size', card.value!.offsetHeight + 32); // + margins left for the shadow
  if (!shown.value) requestAnimationFrame(() => { shown.value = true; });
}, { immediate: true });
</script>

<template>
  <svg width="0" height="0" style="position:absolute" aria-hidden="true">
    <symbol id="i-ask" viewBox="0 0 24 24"><rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3M12 14.5v2.5"/></symbol>
    <symbol id="i-wait" viewBox="0 0 24 24"><circle cx="8.5" cy="14.5" r="4"/><path d="M11.5 11.5l8-8M17 6l2.5 2.5M15 8l2 2"/></symbol>
    <symbol id="i-done" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M8.5 12.2l2.4 2.4 4.8-5"/></symbol>
  </svg>
  <div v-if="view" ref="card" class="card" :class="[view.state, { shown }]">
    <div class="band"></div>
    <div class="body">
      <div class="badge"><svg><use :href="`#i-${view.state}`"/></svg></div>
      <div><div class="title">{{ t(view.title) }}</div><div>{{ t(view.text) }}</div></div>
      <!-- as "Remind me in an hour": the "!" on the tray icon stays -->
      <button class="close" :hidden="view.state === 'done'" :title="t('toast.close')" :aria-label="t('toast.close')" @click="act('later')">✕</button>
      <div class="tip" :hidden="view.state === 'done'">{{ t('signin.tip') }}</div>
      <div class="actions" :hidden="!view.actions.length">
        <button v-for="[label, name, primary] in view.actions" :key="name" :class="{ primary }" @click="act(name)">{{ t(label) }}</button>
      </div>
    </div>
  </div>
</template>
