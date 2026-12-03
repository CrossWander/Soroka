<script setup lang="ts">
// The AI agent a card's chat goes to: the ones found on this computer (agents:list), or none.
import { computed, ref } from 'vue';
import { invoke } from '../../shared/bridge';
import { t } from '../../shared/i18n';
import Row from '../../shared/Row.vue';
import { SCHEMA } from '../../../src/shared/settings';
import { useField } from '../store';

const { el, value, invalid, changed } = useField('agent');
const agents = ref<{ id: string; name: string; now: boolean }[] | null>(null);
void invoke('agents:list').then(list => { agents.value = list; });
const note = computed(() => (agents.value ? t(agents.value.length ? 'set.agentNote' : 'set.agentNone') : ''));
</script>

<template>
  <Row :name="t(SCHEMA.agent.text.name)">
    <template #notes><span class="note" id="agentNote">{{ note }}</span></template>
    <select ref="el" name="agent" id="agent" v-model="value" :aria-invalid="invalid ? 'true' : undefined" @change="changed">
      <option value="">{{ t('set.agentOff') }}</option>
      <option v-for="a in agents ?? []" :key="a.id" :value="a.id">{{ `${a.name} — ${t(a.now ? 'set.agentNow' : 'set.agentFill')}` }}</option>
    </select>
  </Row>
</template>
