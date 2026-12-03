<script setup lang="ts">
// The folder the agent opens in: typed, or picked in Windows' folder dialog.
import { invoke } from '../../shared/bridge';
import { t } from '../../shared/i18n';
import Row from '../../shared/Row.vue';
import { save, useField } from '../store';

const { el, value, invalid, changed } = useField('projectDir');
async function pick() {
  const dir = await invoke('dir:pick');
  if (dir && !(await save({ projectDir: dir }, el.value))) invalid.value = true;
}
</script>

<template>
  <Row :name="t('set.projectDir')">
    <input ref="el" class="wide" name="projectDir" maxlength="500" v-model="value" :aria-invalid="invalid ? 'true' : undefined" @change="changed"><button id="projectPick" @click="pick">{{ t('set.projectPick') }}</button>
  </Row>
</template>
