<script setup lang="ts">
// What the call shows, as Teams desktop's share tray: the screens as pictures, the windows as a list with their programs'
// icons, the one chosen large on the right with its name; a double click or Enter shares it at once. Nothing goes without
// the user's choice. The names are Teams' or any program's text: text only, never HTML.
import { computed, onMounted, ref } from 'vue';
import { invoke } from '../shared/bridge';
import { t } from '../shared/i18n';
import type { ShareSource } from '../../src/shared/windows';

const props = defineProps<{ sources: ShareSource[] }>();
const whole = props.sources.filter(s => s.screen);
const screens = whole.map((s, i) => ({ ...s, name: whole.length > 1 ? t('share.screenN', { n: i + 1 }) : t('share.screen') }));
const windows = props.sources.filter(s => !s.screen);
const chosen = ref((screens[0] ?? windows[0])?.id ?? ''); // the (first) whole screen, as most often shown
const current = computed(() => [...screens, ...windows].find(s => s.id === chosen.value));
const list = ref<HTMLElement>();

const go = () => { if (chosen.value) void invoke('share:pick', chosen.value); };
const take = (id: string) => { chosen.value = id; go(); };
const close = () => window.close();
addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
onMounted(() => list.value?.querySelector<HTMLElement>('.pick')?.focus());
</script>

<template>
  <header><h1>{{ t('share.title') }}</h1><button :title="t('share.cancel')" :aria-label="t('share.cancel')" @click="close">✕</button></header>
  <div class="body">
    <main ref="list">
      <template v-if="screens.length">
        <h2>{{ t('share.screens') }}</h2>
        <div class="grid">
          <button v-for="s in screens" :key="s.id" class="pick tile" :title="s.name" :aria-pressed="chosen === s.id"
            @click="chosen = s.id" @dblclick="go" @keydown.enter.prevent="take(s.id)">
            <img :src="s.thumb" alt=""><span>{{ s.name }}</span>
          </button>
        </div>
      </template>
      <template v-if="windows.length">
        <h2>{{ t('share.windows') }}</h2>
        <div class="rows">
          <button v-for="s in windows" :key="s.id" class="pick row" :title="s.name" :aria-pressed="chosen === s.id"
            @click="chosen = s.id" @dblclick="go" @keydown.enter.prevent="take(s.id)">
            <img v-if="s.icon" class="icon" :src="s.icon" alt=""><span v-else class="icon" /><span class="name">{{ s.name }}</span>
          </button>
        </div>
      </template>
    </main>
    <aside>
      <div class="large"><img v-if="current" :src="current.thumb" alt=""></div>
      <div class="what">{{ current?.name ?? '' }}</div>
      <footer><button @click="close">{{ t('share.cancel') }}</button><button class="primary" :disabled="!chosen" @click="go">{{ t('share.go') }}</button></footer>
    </aside>
  </div>
</template>
