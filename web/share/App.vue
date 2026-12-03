<script setup lang="ts">
// The screens and windows the call can show, as pictures; the one chosen goes to Teams, nothing goes without a click.
// Their names are Teams' or any program's text: text only, never HTML.
import { onMounted, ref } from 'vue';
import { invoke } from '../shared/bridge';
import { t } from '../shared/i18n';
import type { ShareSource } from '../../src/shared/windows';

const props = defineProps<{ sources: ShareSource[] }>();
const whole = props.sources.filter(s => s.screen);
const screens = whole.map((s, i) => ({ ...s, name: whole.length > 1 ? t('share.screenN', { n: i + 1 }) : t('share.screen') }));
const windows = props.sources.filter(s => !s.screen);
const groups = [['share.screens', screens], ['share.windows', windows]] as const;
const chosen = ref((screens[0] ?? windows[0])?.id ?? ''); // the (first) whole screen, as most often shown
const list = ref<HTMLElement>();

const go = () => { if (chosen.value) void invoke('share:pick', chosen.value); };
const close = () => window.close();
addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
onMounted(() => list.value?.querySelector<HTMLElement>('.tile')?.focus());
</script>

<template>
  <main ref="list">
    <template v-for="[title, items] in groups" :key="title">
      <template v-if="items.length">
        <h2>{{ t(title) }}</h2>
        <div class="grid">
          <button v-for="s in items" :key="s.id" class="tile" :title="s.name" :aria-pressed="chosen === s.id" @click="chosen = s.id" @dblclick="go">
            <img :src="s.thumb" alt=""><span>{{ s.name }}</span>
          </button>
        </div>
      </template>
    </template>
  </main>
  <footer><button @click="close">{{ t('share.cancel') }}</button><button class="primary" :disabled="!chosen" @click="go">{{ t('share.go') }}</button></footer>
</template>
