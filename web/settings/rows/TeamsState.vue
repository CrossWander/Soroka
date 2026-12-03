<script setup lang="ts">
// Teams: connected, waiting for the sign-in, or starting; «Open» shows its window.
import { computed } from 'vue';
import { invoke } from '../../shared/bridge';
import { t } from '../../shared/i18n';
import Row from '../../shared/Row.vue';
import StatusDot from '../../shared/StatusDot.vue';
import { state } from '../store';

const STATES: Record<string, [string, '' | 'ok' | 'warn']> = { ready: ['set.teamsReady', 'ok'], login: ['set.teamsLogin', 'warn'], starting: ['set.teamsStarting', ''] };
const now = computed(() => STATES[state.status?.teams ?? '']); // another state (a call): «…»
</script>

<template>
  <Row name="Teams">
    <StatusDot id="teamsState" :text="now ? t(now[0]) : '…'" :tone="now?.[1] ?? ''" /><button id="teamsShow" @click="invoke('teams:show')">{{ t('set.open') }}</button>
  </Row>
</template>
