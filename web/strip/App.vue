<script setup lang="ts">
// The strip over Teams: the window's title bar while Teams' own header is not there. The app's name, what it is doing (or
// the note about Teams; no network in a pill of its own), ▤ with its mark (src/badge.ts: red with the count of cards waiting on the user's click, a dot for
// a result they asked for) and ⚙. What it shows comes from the app (state.ts); its texts are text only.
import { computed, ref, watch } from 'vue';
import { invoke } from '../shared/bridge';
import { t } from '../shared/i18n';
import { strip } from './state';

const icon = new URLSearchParams(location.search).get('icon') ?? undefined;
// the quick view of the chats up during a call (src/quickView.ts): its chip, and the call's time in place of the note about
// Teams, ticking as the compact call window's (web/mini)
const now = ref(Date.now());
let tick = 0;
watch(() => strip.value.quick, q => { clearInterval(tick); now.value = Date.now(); if (q) tick = window.setInterval(() => { now.value = Date.now(); }, 1000); }, { immediate: true });
const callTime = () => {
  const s = Math.max(0, Math.floor((now.value - strip.value.quick) / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, two = (x: number) => String(x).padStart(2, '0');
  return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
};
const line = computed(() => strip.value.busy || (strip.value.net ? '' : strip.value.quick ? t('quick.call', { time: callTime() }) : strip.value.note)); // no network says it in its own pill
const count = computed(() => (strip.value.badge.red > 9 ? '9+' : strip.value.badge.red || ''));

// Teams' header is the title bar now: once this page is drawn without its drag area, the Teams page may cover it (src/titleBar.ts onBar)
watch(() => strip.value.covered, covered => {
  if (covered) requestAnimationFrame(() => requestAnimationFrame(() => void invoke('strip:covered')));
}, { immediate: true });

// the width Windows' — ☐ ✕ take at the right end, for Teams' header and the panel's top to keep clear of them
// Measured once the window settles: while it is shown or resized the rect and innerWidth disagree for a moment (seen: -383, 657).
const wco = (navigator as Navigator & { windowControlsOverlay?: { getTitlebarAreaRect(): DOMRect; addEventListener(type: 'geometrychange', fn: () => void): void } }).windowControlsOverlay;
let settle = 0;
const measure = () => {
  clearTimeout(settle);
  settle = window.setTimeout(() => { const r = wco!.getTitlebarAreaRect(), w = innerWidth - (r.x + r.width); if (r.width && w > 0 && w < 400) void invoke('strip:controls', w); }, 250);
};
if (wco) { wco.addEventListener('geometrychange', measure); addEventListener('resize', measure); measure(); }
</script>

<template>
  <header :class="{ inactive: !strip.active, covered: strip.covered }">
    <img id="logo" alt="" :src="icon">
    <span id="name">{{ t('strip.menu') }}</span>
    <span v-if="strip.quick" id="quick">{{ t('quick.chip') }}</span>
    <span class="grow"></span>
    <span v-if="strip.net" id="net" :class="{ back: strip.net.back }" :title="strip.net.tip">
      <span v-if="strip.net.back" class="spin"></span>
      <svg v-else viewBox="0 0 16 16" aria-hidden="true"><path d="M1.5 6.2a9.5 9.5 0 0 1 13 0M3.8 8.6a6.3 6.3 0 0 1 8.4 0M6 11a3 3 0 0 1 4 0M2 2l12 12" /></svg>
      {{ strip.net.text }}
    </span>
    <span id="status" :class="{ busy: strip.busy }" :title="line"><span class="text">{{ line }}</span></span>
    <button id="drafts" class="icon" :title="t('strip.draftsTip')" :aria-label="t('strip.draftsTip')" :aria-pressed="strip.panel" @click="invoke('strip:act', 'drafts')">▤<span v-if="strip.badge.red || strip.badge.dot" class="badge" :class="{ dot: !strip.badge.red }">{{ count }}</span></button>
    <button id="settings" class="icon" :title="t('strip.settingsTip')" :aria-label="t('strip.settingsTip')" :aria-pressed="strip.settings" @click="invoke('strip:act', 'settings')">⚙</button>
  </header>
</template>
