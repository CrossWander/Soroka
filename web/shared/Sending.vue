<script setup lang="ts">
// A message going out, over the whole of its card: the same on every card that sends (the panel's, the ones in the corner).
// The card under it is inert, so nothing on it changes meanwhile. In a positioned element, of the card's own rounding.
import { t } from './i18n';
</script>

<template>
  <div class="sending" role="status"><b>{{ t('card.sending') }}</b></div>
</template>

<style>
.sending { position: absolute; inset: -1px; z-index: 1; display: grid; place-items: center; border: 1px solid var(--accent); border-radius: inherit; cursor: progress;
  background: linear-gradient(100deg, transparent 30%, color-mix(in srgb, var(--accent) 22%, transparent) 50%, transparent 70%) 100% 0 / 300% 100%, color-mix(in srgb, var(--card) 55%, transparent);
  animation: sending 1.8s linear infinite; }
.sending b { position: sticky; top: 12px; bottom: 12px; display: flex; align-items: center; gap: 8px; padding: 6px 14px; border: 1px solid var(--line); border-radius: 16px; background: var(--card); color: var(--fg);
  font-weight: 600; box-shadow: 0 2px 10px rgba(0,0,0,.18); } /* in sight on a card taller than the panel */
.sending b::before { content: ''; width: 12px; height: 12px; box-sizing: border-box; border-radius: 50%; border: 2px solid color-mix(in srgb, var(--accent) 25%, transparent); border-top-color: var(--accent); animation: sending-ring .8s linear infinite; }
@keyframes sending { to { background-position: 0 0, 0 0; } }
@keyframes sending-ring { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .sending { animation: none; } .sending b::before { animation-duration: 3s; } }
</style>
