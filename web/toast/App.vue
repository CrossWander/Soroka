<script setup lang="ts">
// A card in the corner above the clock: slides up, lives a few seconds, stays while the mouse is on it. The window is
// transparent and grows upward for a menu, so the card sits at the bottom of the page and tells main its height
// (toast:size); main puts the window in the corner and shows it, then the card slides up. The card itself opens the chat.
import { onMounted, ref, watch } from 'vue';
import { t } from '../shared/i18n';
import Messages from './Messages.vue';
import Reply from './Reply.vue';
import { act, arm, attach, away, enter, first, fit, going, hint, leave, n, noAnswer, say, shown, view } from './card';

const card = ref<HTMLElement>();
onMounted(() => attach(card.value!));
// every card is one as new: the window is fitted to it, then it slides up and its life starts
watch(view, async v => {
  if (!v) return;
  await fit();
  requestAnimationFrame(() => { shown.value = true; });
  arm();
}, { immediate: true });

// The guide's example (sample): every button but ✕ says what it does on a real card instead of doing it — no AI, nothing sent,
// no chat opened. Capture phase: before the buttons' own handlers and the card's "open the chat".
function explain(e: MouseEvent) {
  const target = e.target as HTMLElement, b = target.closest('button');
  if (!view.value?.sample || b?.id === 'close' || target.matches('input')) return; // typing in the field is fine: Enter is caught below
  e.stopPropagation(); e.preventDefault();
  const what = b?.id || (b?.dataset.react ? 'react' : '');
  const key = `guide.sample.${what}`;
  void say(t(key) === key ? t('guide.sample.other') : t(key));
}
function explainEnter(e: KeyboardEvent) {
  if (view.value?.sample && e.key === 'Enter' && (e.target as HTMLElement).matches('#field, #ask-field')) { e.stopPropagation(); e.preventDefault(); void say(t('guide.sample.send')); }
}
</script>

<template>
  <div id="card" ref="card" :class="['card', { shown, leaving: going }]" @click.capture="explain" @keydown.capture="explainEnter" @click="act(-1, first)" @mouseenter="enter"
    @mouseleave="away">
    <div>
      <!-- the magpie, small, before the title: the card is Soroka's -->
      <div class="top"><img id="icon" alt="" :src="view?.icon"><div id="title" :class="['title', view?.tone]">{{ view?.title }}</div><span id="mark" class="mark" :hidden="!noAnswer">{{ t('card.noAnswer') }}</span></div>
      <Messages />
      <div id="hint" :class="['hint', { error: hint.error }]">{{ hint.text }}</div>
    </div>
    <button id="close" class="close" :title="view?.closeLabel" @click.stop="leave()">✕</button>
    <!-- a message card puts them in its "⋯" menu -->
    <div id="actions" class="actions"><button v-for="(a, i) in n ? [] : view?.actions" :key="i" @click.stop="act(i)">{{ a }}</button></div>
    <Reply />
  </div>
</template>
