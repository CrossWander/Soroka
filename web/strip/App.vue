<script setup lang="ts">
// The strip over Teams: the window's title bar while Teams' own header is not there. The app's name, what it is doing (or
// the note about Teams; no network in a pill of its own), ▤ with its mark (src/badge.ts: red with the count of cards waiting on the user's click, a dot for
// a result they asked for), ✉ with its unread letters (src/notices.ts; none with no mail connected) and ⚙. What it shows comes from the app (state.ts); its texts are text only.
import { computed, ref, watch } from 'vue';
import { invoke } from '../shared/bridge';
import { t } from '../shared/i18n';
import { strip } from './state';

const icon = new URLSearchParams(location.search).get('icon') ?? undefined;
// a call going on in its own window (src/titleBar.ts callOn; 2026-12-18, picture Б): its green pill, its time from the user's
// join ticking as the compact call window's (web/mini); a click shows the call window. The user sharing a screen (src/ownShare.ts): red, amber
// on a pause, with the share's time
const now = ref(Date.now());
let tick = 0;
watch(() => strip.value.call, c => { clearInterval(tick); now.value = Date.now(); if (c) tick = window.setInterval(() => { now.value = Date.now(); }, 1000); }, { immediate: true });
const callTime = () => {
  const s = Math.max(0, Math.floor((now.value - (strip.value.share?.since ?? strip.value.call)) / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, two = (x: number) => String(x).padStart(2, '0');
  return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
};
// no network says it in its own pill; the quick view of the chats (src/quickView.ts), its chip, says Teams is loading itself
const line = computed(() => strip.value.busy || (strip.value.net || strip.value.quick ? '' : strip.value.note));
const count = computed(() => (strip.value.badge.red > 9 ? '9+' : strip.value.badge.red || ''));
// the quick view up with Teams' header taken (src/quickView.ts quickHead): the header's picture, and over it Soroka's own ▤ ⚙
// where they sit in it, in its colours, the call's time before them (picture C, 2026-12-18); none: the strip as it is
const head = computed(() => strip.value.head);
const headStyle = computed(() => (head.value ? { height: `${head.value.height}px`, '--gr': `${head.value.group.x + head.value.group.w}px`,
  '--brand': head.value.brand, '--brand-fg': head.value.brandFg } : undefined));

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
  <img v-if="head" class="headpic" alt="" :src="head.pic" :style="{ width: `${head.width}px`, height: `${head.height}px` }">
  <header :class="{ inactive: !strip.active, covered: strip.covered, head: !!head }" :style="headStyle">
    <template v-if="!head">
      <img id="logo" alt="" :src="icon">
      <span id="name">{{ t('strip.menu') }}</span>
      <span v-if="strip.quick" id="quick">{{ t('quick.chip') }}</span>
      <span class="grow"></span>
    </template>
    <span class="end">
    <span v-if="strip.net" id="net" :class="{ back: strip.net.back }" :title="strip.net.tip">
      <span v-if="strip.net.back" class="spin"></span>
      <svg v-else viewBox="0 0 16 16" aria-hidden="true"><path d="M1.5 6.2a9.5 9.5 0 0 1 13 0M3.8 8.6a6.3 6.3 0 0 1 8.4 0M6 11a3 3 0 0 1 4 0M2 2l12 12" /></svg>
      {{ strip.net.text }}
    </span>
    <span id="status" :class="{ busy: strip.busy }" :title="line"><span class="text">{{ line }}</span></span>
    <button v-if="strip.call" id="call" type="button" :class="{ share: strip.share, paused: strip.share?.paused }" :title="t('call.pillTip')" :aria-label="t('call.pillTip')" @click="invoke('strip:act', 'call')">
      <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 10V8a5.5 5.5 0 0 1 11 0v2" /><path d="M2.5 9.5h2v4h-1a1 1 0 0 1-1-1zM13.5 9.5h-2v4h1a1 1 0 0 0 1-1z" /></svg>
      <span class="live"></span>{{ t(strip.share ? (strip.share.paused ? 'sharing.pillPaused' : 'sharing.pill') : 'call.pill') }} · {{ callTime() }}
    </button>
    <span class="group">
    <button id="drafts" class="icon" :title="t('strip.draftsTip')" :aria-label="t('strip.draftsTip')" :aria-pressed="strip.panel" @click="invoke('strip:act', 'drafts')">▤<span v-if="strip.badge.red || strip.badge.dot" class="badge" :class="{ dot: !strip.badge.red }">{{ count }}</span></button>
    <button v-if="strip.mail" id="mail" class="icon" :title="t('strip.mailTip')" :aria-label="t('strip.mailTip')" :aria-pressed="strip.mail.open" @click="invoke('strip:act', 'mail')"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3.5 6.5 12 13l8.5-6.5" /></svg><span v-if="strip.mail.unread" class="badge">{{ strip.mail.unread > 99 ? '99+' : strip.mail.unread }}</span></button>
    <button id="settings" class="icon" :title="t('strip.settingsTip')" :aria-label="t('strip.settingsTip')" :aria-pressed="strip.settings" @click="invoke('strip:act', 'settings')">⚙</button>
    </span>
    </span>
  </header>
</template>

<style>
/* The window's title bar while Teams' own header is not there (src/titleBar.ts onBar: the sign-in page, Teams loading, an error), 32 px
   as Windows' own; with it, the Teams page covers this one. Its empty space moves the window, a double click maximizes it,
   a right click opens the system menu; Windows draws — ☐ ✕ over the right end, and env() keeps the buttons clear of them. */
:root { color-scheme: light dark; --bg: #ebebeb; --fg: #242424; --muted: #616161; --hover: rgba(0, 0, 0, .07); --dot: #5b5fc7; --chip: #e2e2f6; --chip-fg: #4f52b2;
  --call: #107c10; --call-bg: color-mix(in srgb, #107c10 12%, transparent); }
@media (prefers-color-scheme: dark) { :root { --bg: #1f1f1f; --fg: #fff; --muted: #adadad; --hover: #3a3a3a; --dot: #8f95ff; --chip: #34344a; --chip-fg: #c9ccff;
  --call: #8fd88a; --call-bg: color-mix(in srgb, #6ccb5f 16%, transparent); } }
html, body { margin: 0; height: 100%; overflow: hidden; background: var(--bg); }
body { color: var(--fg); font: 12.5px "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif; user-select: none; }
header { position: fixed; top: 0; left: env(titlebar-area-x, 0); width: env(titlebar-area-width, 100%); height: env(titlebar-area-height, 32px);
  box-sizing: border-box; padding-left: 16px; display: flex; align-items: center; gap: 2px; app-region: drag; }
header.inactive :is(#logo, #name, #quick, #net, #status, button) { opacity: .5; } /* as every title bar: faded while another window is in use */
.end, .group { display: contents; } /* the strip's own row; under Teams' header (.head), where its ▤ ⚙ group sits */
/* the quick view up with Teams' header taken: its picture under the bar, over the window's width; covered, it stays as Teams'
   page comes up over it. Soroka's ▤ ⚙ in their group where Teams' header has it, in its colours, the call's time before them */
.headpic { position: fixed; top: 0; left: 0; }
header.head { padding: 0; }
header.head .end { display: flex; align-items: center; position: absolute; top: 0; bottom: 0; right: calc(100% - var(--gr)); }
header.head .group { display: flex; align-items: center; gap: 2px; padding: 0 4px; height: 32px; border-radius: 6px; background: var(--brand); }
header.head .icon { color: var(--brand-fg); font-size: 15px; }
header.head #settings { font-family: "Segoe UI Emoji", "Segoe UI", sans-serif; } /* ⚙ as Teams' header draws it: the emoji's */
header.head .badge { left: auto; right: -3px; }
header.covered { display: none; } /* Teams' header is the title bar: no drag area of this page under it */
#logo { width: 16px; height: 16px; margin-right: 8px; flex: none; }
button { app-region: no-drag; font: inherit; color: inherit; background: none; border: 0; border-radius: 4px; display: flex; align-items: center; justify-content: center;
  gap: 6px; white-space: nowrap; cursor: pointer; position: relative; }
button:hover:not(:disabled), button[aria-expanded="true"], button[aria-pressed="true"] { background: var(--hover); }
button:disabled { opacity: .45; cursor: default; }
#name { font-weight: 600; }
#quick { margin-left: 8px; padding: 2px 8px; border-radius: 10px; font-size: 12px; white-space: nowrap; flex: none; background: var(--chip); color: var(--chip-fg); } /* the quick view of the chats (picture А) */
.icon { width: 32px; height: 28px; font-size: 14px; }
.icon svg { width: 17px; height: 17px; flex: none; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
/* left: grows to the right, off ▤ ("9+" from the right edge covered its top line, 2026-12-16), over ⚙'s pressed background;
   one digit where it was; clicks through it: over ⚙ they are ⚙'s */
.badge { position: absolute; z-index: 1; pointer-events: none; top: 0; left: 19px; background: #c4314b; color: #fff; border-radius: 9px; font-size: 10px; font-weight: 600; line-height: 14px; padding: 0 5px; }
.badge.dot { top: 3px; left: 21px; width: 8px; height: 8px; padding: 0; background: var(--dot); } /* a result asked for, not seen yet */
.grow { flex: 1; }
#status { color: var(--muted); font-size: 12px; margin-right: 6px; padding-left: 4px; display: flex; /* padding: room for the dot's halo */ align-items: center; gap: 8px; white-space: nowrap; overflow: hidden; min-width: 0; }
#status .text { overflow: hidden; text-overflow: ellipsis; min-width: 0; } /* a flex item of its own: the bare text cut mid-letter, no "…" */
#status.busy::before { content: ''; flex: none; width: 8px; height: 8px; border-radius: 50%; border: 2px solid color-mix(in srgb, var(--dot) 25%, transparent); border-top-color: var(--dot); animation: spin .8s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
/* no network (Wi-Fi struck through, its minutes) or connecting again (a spinner): titleBar.ts netView */
#net { display: flex; align-items: center; gap: 6px; height: 22px; padding: 0 10px; margin-right: 6px; border-radius: 11px; font-size: 12px; white-space: nowrap; flex: none;
  background: color-mix(in srgb, var(--fg) 12%, transparent); }
#net.back { background: color-mix(in srgb, var(--dot) 18%, transparent); color: var(--dot); }
/* a call going on in its own window (src/titleBar.ts callOn): green, «on air» (picture Б, 2026-12-18); a click shows the call window */
#call { gap: 6px; height: 24px; padding: 0 10px; margin-right: 8px; border-radius: 12px; font-size: 12px; white-space: nowrap; flex: none; cursor: pointer; color: var(--call); background: var(--call-bg); }
#call.share { color: #fff; background: #c4314b; } #call.share.paused { color: #2a1e00; background: #ffb900; }
#call svg { width: 14px; height: 14px; flex: none; fill: none; stroke: currentColor; stroke-width: 1.4; stroke-linecap: round; stroke-linejoin: round; }
#call .live { width: 6px; height: 6px; border-radius: 50%; flex: none; background: currentColor; }
#net svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 1.4; stroke-linecap: round; }
#net .spin { width: 8px; height: 8px; border-radius: 50%; border: 2px solid color-mix(in srgb, currentColor 25%, transparent); border-top-color: currentColor; animation: spin .8s linear infinite; }
@media (prefers-reduced-motion: reduce) { #status.busy::before, #net .spin { animation-duration: 3s; } }
</style>
