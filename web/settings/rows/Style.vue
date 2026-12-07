<script setup lang="ts">
// "My style", for the AI's replies: typed (saved when the box loses focus) or learnt from the user's own messages.
import { ref, watch } from 'vue';
import { invoke, errorText } from '../../shared/bridge';
import { t } from '../../shared/i18n';
import Fold from '../Fold.vue';
import { SCHEMA } from '../../../src/shared/settings';
import { state, save } from '../store';

const e = SCHEMA.style;
const box = ref<HTMLTextAreaElement>();
const text = ref('');
watch(() => state.shown, () => { if (document.activeElement !== box.value) text.value = state.settings.style; });
const note = ref(''), busy = ref(false);
async function learn() {
  busy.value = true; note.value = t('set.styleReading');
  try { text.value = await invoke('style:learn'); await save({ style: text.value.trim() }); note.value = t('set.styleDone'); }
  catch (e) { note.value = errorText(e); }
  finally { busy.value = false; }
}
</script>

<template>
  <Fold :name="t(e.text.name)" :summary="t(text.trim() ? 'set.described' : 'set.notSet')">
    <span class="note" id="styleNote"><span v-if="busy" class="spin"></span>{{ note }}</span>
    <textarea ref="box" id="style" :maxlength="e.max" :placeholder="e.text.ph && t(e.text.ph)" v-model="text" @blur="save({ style: text.trim() })"></textarea><button class="link" id="styleLearn" :disabled="busy" @click="learn">{{ t('set.styleLearn') }}</button>
  </Fold>
</template>
