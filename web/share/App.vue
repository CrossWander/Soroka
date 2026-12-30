<script setup lang="ts">
// What the call shows, as Teams desktop's share tray: the screens as pictures, the windows as a list with their programs'
// icons, the one chosen large on the right with its name; a double click or Enter shares it at once. Nothing goes without
// the user's choice. The names are Teams' or any program's text: text only, never HTML. A window closed since the list was
// read stays greyed where it was (gone), not to be chosen.
import { computed, nextTick, ref, watch } from 'vue';
import { invoke } from '../shared/bridge';
import { t } from '../shared/i18n';
import { loading, shown } from './state';

const screens = computed(() => {
  const whole = shown.value.filter(s => s.screen);
  return whole.map((s, i) => ({ ...s, name: whole.length > 1 ? t('share.screenN', { n: i + 1 }) : t('share.screen') }));
});
const windows = computed(() => shown.value.filter(s => !s.screen));
const chosen = ref('');
const current = computed(() => [...screens.value, ...windows.value].find(s => s.id === chosen.value));
const list = ref<HTMLElement>();
// the (first) whole screen, as most often shown: chosen and focused as soon as there is a list, at once or when it comes
watch(() => (screens.value[0] ?? windows.value[0])?.id, async id => {
  if (chosen.value || !id) return;
  chosen.value = id;
  await nextTick();
  list.value?.querySelector<HTMLElement>('.pick')?.focus();
}, { immediate: true });

const go = () => { if (current.value && !current.value.gone) void invoke('share:pick', current.value.id); };
const take = (id: string) => { chosen.value = id; go(); };
const close = () => window.close();
addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
</script>

<template>
  <header><h1>{{ t('share.title') }}</h1><button :title="t('share.cancel')" :aria-label="t('share.cancel')" @click="close">✕</button></header>
  <div class="body">
    <main ref="list">
      <p v-if="loading && !shown.length" class="loading">{{ t('share.loading') }}</p>
      <template v-if="screens.length">
        <h2>{{ t('share.screens') }}</h2>
        <div class="grid">
          <button v-for="s in screens" :key="s.id" class="pick tile" :aria-pressed="chosen === s.id" :disabled="s.gone"
            @click="chosen = s.id" @dblclick="go" @keydown.enter.prevent="take(s.id)">
            <img :src="s.thumb" alt=""><span>{{ s.name }}</span>
          </button>
        </div>
      </template>
      <!-- no native tips with the windows' names: Chromium draws them in a window of their own, which viewers of a running share see -->
      <template v-if="windows.length">
        <h2>{{ t('share.windows') }}</h2>
        <div class="rows">
          <button v-for="s in windows" :key="s.id" class="pick row" :aria-pressed="chosen === s.id" :disabled="s.gone"
            @click="chosen = s.id" @dblclick="go" @keydown.enter.prevent="take(s.id)">
            <img v-if="s.icon" class="icon" :src="s.icon" alt=""><span v-else class="icon" /><span class="name">{{ s.name }}</span>
          </button>
        </div>
      </template>
    </main>
    <aside>
      <div class="large" :class="{ empty: !current }"><img v-if="current" :src="current.thumb" alt=""></div>
      <div class="what">{{ current?.name ?? '' }}</div>
      <footer><button @click="close">{{ t('share.cancel') }}</button><button class="primary" :disabled="!current || current.gone" @click="go">{{ t('share.go') }}</button></footer>
    </aside>
  </div>
</template>

<style>
/* the screen picker, as Teams desktop's share tray: a card dropped over the top of the call window; the screens and the
   windows on the left, the one chosen large on the right, with the two buttons under it. The header drags the card. */
:root { color-scheme: light dark; --bg: #f6f6f4; --card: #fff; --fg: #1d1d1b; --muted: #6b6b66; --line: #deded8; --accent: #5b5fc7; --on: #fff; --hover: #ececf8; --pressed: #e2e3f7; }
@media (prefers-color-scheme: dark) { :root { --bg: #1f1f1e; --card: #2a2a29; --fg: #ececea; --muted: #a0a09a; --line: #3d3d3b; --accent: #8f95ff; --on: #1f1f1e; --hover: #34344a; --pressed: #3a3b5c; } }
html, body { height: 100%; }
body { margin: 0; display: flex; flex-direction: column; box-sizing: border-box; border: 1px solid var(--line); background: var(--bg); color: var(--fg); font: 13px/1.4 "Segoe UI", system-ui, sans-serif; overflow: hidden; }
header { display: flex; align-items: center; justify-content: space-between; padding: 8px 8px 4px 16px; -webkit-app-region: drag; }
header h1 { font-size: 14px; font-weight: 600; margin: 0; }
header button { -webkit-app-region: no-drag; font: 14px/1 "Segoe UI", system-ui; width: 28px; height: 28px; border: 0; border-radius: 6px; background: none; color: var(--muted); cursor: pointer; }
header button:hover { background: var(--hover); color: var(--fg); }
.body { flex: 1; display: flex; min-height: 0; }
main { flex: 1 1 55%; min-width: 0; overflow-y: auto; padding: 0 12px 12px 16px; }
h2 { font-size: 12px; font-weight: 600; color: var(--muted); margin: 10px 0 6px; }
.pick { color: inherit; font: inherit; text-align: left; cursor: pointer; min-width: 0; border: 2px solid transparent; border-radius: 8px; }
.pick:hover:not(:disabled) { background: var(--hover); }
.pick:disabled { opacity: .45; cursor: default; } /* closed since the list was read */
.loading { color: var(--muted); margin: 16px 0; }
.pick[aria-pressed="true"] { border-color: var(--accent); }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 8px; }
.tile { display: flex; flex-direction: column; gap: 6px; padding: 6px; background: var(--card); }
.tile img { width: 100%; aspect-ratio: 16 / 9; object-fit: contain; background: #000; border-radius: 4px; }
.tile span, .row .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.rows { display: flex; flex-direction: column; gap: 2px; }
.row { display: flex; align-items: center; gap: 10px; padding: 6px 8px; background: none; }
.row[aria-pressed="true"] { background: var(--pressed); }
.row .icon { flex: none; width: 20px; height: 20px; object-fit: contain; }
aside { flex: 1 1 45%; min-width: 0; display: flex; flex-direction: column; gap: 8px; padding: 10px 16px 14px 4px; }
.large { aspect-ratio: 16 / 9; background: #000; border-radius: 8px; overflow: hidden; display: flex; }
.large.empty { background: var(--card); } /* nothing chosen yet: a black frame looked like a screen gone dark (2026-12-16) */
.large img { width: 100%; height: 100%; object-fit: contain; }
.what { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-height: 1.4em; }
footer { margin-top: auto; display: flex; justify-content: flex-end; gap: 8px; }
footer button { font: inherit; padding: 5px 16px; border-radius: 6px; border: 1px solid var(--line); background: var(--card); color: var(--fg); cursor: pointer; }
footer button.primary { background: var(--accent); border-color: var(--accent); color: var(--on); font-weight: 600; }
footer button:disabled { opacity: .5; cursor: default; }
:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
</style>
