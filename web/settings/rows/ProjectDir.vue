<script setup lang="ts">
// The folder the agent opens in: typed, or picked in Windows' folder dialog.
import { invoke } from '../../shared/bridge';
import { t } from '../../shared/i18n';
import Row from '../../shared/Row.vue';
import { SCHEMA } from '../../../src/shared/settings';
import { save, useField } from '../store';

const e = SCHEMA.projectDir;
const { el, value, invalid, changed } = useField('projectDir');
async function pick() {
  const dir = await invoke('dir:pick');
  if (dir && !(await save({ projectDir: dir }, el.value))) invalid.value = true;
}
</script>

<template>
  <Row :name="t(e.text.name)">
    <input ref="el" class="wide" name="projectDir" :maxlength="e.max" spellcheck="false" v-model="value" :aria-invalid="invalid ? 'true' : undefined" @change="changed"><button id="projectPick" @click="pick">{{ t('set.projectPick') }}</button>
  </Row>
</template>
