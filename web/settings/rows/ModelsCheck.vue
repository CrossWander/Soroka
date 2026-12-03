<script setup lang="ts">
// «Check models»: asks each AI which models its plan has (models:check), finding programs installed or signed in meanwhile;
// a chosen model may move to its family's newer version, so the settings come again.
import { ref, watch } from 'vue';
import { invoke, errorText } from '../../shared/bridge';
import { t } from '../../shared/i18n';
import Row from '../../shared/Row.vue';
import { state, show, refresh, modelsLine } from '../store';

const busy = ref(false), error = ref('');
watch([() => state.shown, () => state.models], () => { error.value = ''; });
async function check() {
  busy.value = true;
  try { const found = await invoke('models:check'); show(await invoke('settings:get')); state.models = found; void refresh(); }
  catch (e) { error.value = errorText(e); }
  finally { busy.value = false; }
}
</script>

<template>
  <Row :name="t('set.models')" :note="t('set.modelsShort')" :full="t('set.modelsNote')">
    <span id="modelsNote"><span v-if="busy" class="spin"></span>{{ busy ? t('set.modelsChecking') : error || modelsLine }}</span><button id="modelsCheck" :disabled="busy" @click="check">{{ t('set.modelsCheck') }}</button>
  </Row>
</template>
