<script setup lang="ts">
// The self-check of Teams' page (teams.selfCheck): what of it Soroka finds; «Check» runs it again. Teams' local data
// lost is no loss to show: the screen does its work as before (it is in the author's report).
import { computed, ref } from 'vue';
import { invoke } from '../../shared/bridge';
import { t } from '../../shared/i18n';
import Row from '../../shared/Row.vue';
import StatusDot from '../../shared/StatusDot.vue';
import { state, refresh } from '../store';

const checking = ref(false);
const result = computed(() => {
  const check = state.status?.check;
  if (!check) return { text: '…', tone: '' as const, lost: '' };
  const broken = Object.keys(check).filter(k => check[k] === false && k !== 'store'), lost = broken.map(k => t(`diag.${k}`)).join(', ');
  return !Object.keys(check).length ? { text: t('set.diagWait'), tone: '' as const, lost }
    : broken.length ? { text: t('set.diagBroken', { list: lost }), tone: 'warn' as const, lost } : { text: t('set.diagOk'), tone: 'ok' as const, lost };
});
async function run() {
  checking.value = true;
  try { await invoke('teams:check'); await refresh(); } finally { checking.value = false; }
}
</script>

<template>
  <Row :name="t('set.diag')">
    <StatusDot id="diagState" :text="checking ? t('set.checking') : result.text" :tone="checking ? '' : result.tone" /><button id="diagCheck" @click="run">{{ t('set.check') }}</button>
  </Row>
  <div class="note" id="diagNote">{{ result.lost && !checking ? t('set.diagNote', { list: result.lost }) : '' }}</div>
</template>
