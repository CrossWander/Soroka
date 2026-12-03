<script setup lang="ts">
// The strip over Teams: the window's title bar while Teams' own header is not there. The app's name, what it is doing (or
// the note about Teams), ▤ with its mark (src/badge.ts: red with the count of cards waiting on the user's click, a dot for
// a result they asked for) and ⚙. What it shows comes from the app (state.ts); its texts are text only.
import { computed, watch } from 'vue';
import { invoke } from '../shared/bridge';
import { t } from '../shared/i18n';
import { strip } from './state';

const icon = new URLSearchParams(location.search).get('icon') ?? undefined;
const line = computed(() => strip.value.busy || strip.value.note);
const count = computed(() => (strip.value.badge.red > 9 ? '9+' : strip.value.badge.red || ''));

// Teams' header is the title bar now: once this page is drawn without its drag area, the Teams page may cover it (src/main.ts onBar)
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
    <span class="grow"></span>
    <span id="status" :class="{ busy: strip.busy }" :title="line">{{ line }}</span>
    <button id="drafts" class="icon" :title="t('strip.draftsTip')" :aria-label="t('strip.draftsTip')" :aria-pressed="strip.panel" @click="invoke('strip:act', 'drafts')">▤<span v-if="strip.badge.red || strip.badge.dot" class="badge" :class="{ dot: !strip.badge.red }">{{ count }}</span></button>
    <button id="settings" class="icon" :title="t('strip.settingsTip')" :aria-label="t('strip.settingsTip')" :aria-pressed="strip.settings" @click="invoke('strip:act', 'settings')">⚙</button>
  </header>
</template>
