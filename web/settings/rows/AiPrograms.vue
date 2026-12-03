<script setup lang="ts">
// One row per AI program found here: its state and, when it needs it, «Sign in»; the ones not installed are links to
// their own install pages; then what today's AI use cost, and where the chats go.
import { computed } from 'vue';
import { invoke } from '../../shared/bridge';
import { t } from '../../shared/i18n';
import Row from '../../shared/Row.vue';
import StatusDot from '../../shared/StatusDot.vue';
import { state } from '../store';
import type { AiInfo } from '../../../src/shared/ipc';

const off = computed(() => !!state.settings.aiOff);
const list = computed(() => state.status?.ai ?? []);
const found = computed(() => list.value.filter(p => p.path));
function look(p: AiInfo): { text: string; tone: '' | 'ok' | 'warn'; note?: string } {
  const plan = p.plan ? ` · ${p.plan[0].toUpperCase()}${p.plan.slice(1)}` : '';
  return p.error ? { text: t('set.aiError'), tone: 'warn', note: p.error } : p.api ? { text: t('set.aiApi'), tone: 'warn', note: t('set.aiApiNote', { name: p.name }) }
    : p.loggedIn === false ? { text: t('set.aiLoggedOut'), tone: 'warn' } : p.loggedIn === undefined ? { text: t('set.aiUnknown'), tone: '' }
    : { text: t('set.aiReady', { version: p.version ?? '' }) + plan, tone: 'ok' };
}
const spent = computed(() => {
  if (!state.status) return '';
  return !found.value.length ? t('set.aiNone') : state.status.spent ? t('set.spent', { n: Math.max(1, Math.round(state.status.spent / 1000)) }) : '';
});
</script>

<template>
  <div id="aiRows" :hidden="off">
    <template v-for="p in found" :key="p.id">
      <div class="row"><span class="name">{{ p.name }}</span><StatusDot class="grow" :text="look(p).text" :tone="look(p).tone" /><button v-if="p.loggedIn === false || p.api" @click="invoke('ai:login', p.id)">{{ t('act.signIn') }}</button></div>
      <div v-if="look(p).note" class="note">{{ look(p).note }}</div>
    </template>
  </div>
  <Row :name="t('set.aiOthers')" :hidden="off"><span id="aiOthers"><button v-for="p in list.filter(p => !p.path)" :key="p.id" class="link" @click="invoke('ai:install', p.id)">{{ p.name }}</button></span></Row>
  <div class="note" id="aiNote" :hidden="off">{{ spent }}</div>
  <div class="note" :hidden="off">{{ t('set.dataNote') }}</div>
</template>
