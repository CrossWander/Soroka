<script setup lang="ts">
// A call's key (micKey, cameraKey): shown as its keys; a click waits for new ones (callKeyOf), saved at once. Esc keeps the
// old; Backspace or Delete alone turns it off; keys without Ctrl, Alt or Win are not taken, it waits on.
import { ref } from 'vue';
import { t } from '../../shared/i18n';
import Row from '../../shared/Row.vue';
import { state, save } from '../store';
import { callKeyOf } from '../../../src/shared/settings';

const props = defineProps<{ setting: 'micKey' | 'cameraKey'; name: string }>();
const waiting = ref(false);
const parts = () => (state.settings[props.setting] || '').split('+').filter(Boolean).map(p => (p === 'Super' ? 'Win' : p));
function key(e: KeyboardEvent) {
  if (!waiting.value) return;
  e.preventDefault();
  if (e.code === 'Escape') { e.stopPropagation(); waiting.value = false; return; } // only the waiting ends, not the settings (App.vue) (2026-12-16)
  const alone = !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey;
  const value = alone && (e.code === 'Backspace' || e.code === 'Delete') ? '' : callKeyOf(e);
  if (value === null) return;
  waiting.value = false;
  void save({ [props.setting]: value });
}
</script>

<template>
  <Row :name="name">
    <button type="button" class="callkey" :title="t('set.keyHint')" @click="waiting = true" @keydown="key" @blur="waiting = false">
      <template v-if="waiting">{{ t('set.keyPress') }}</template>
      <template v-else-if="parts().length"><kbd v-for="p in parts()" :key="p">{{ p }}</kbd></template>
      <template v-else>{{ t('set.keyOff') }}</template>
    </button>
  </Row>
</template>
