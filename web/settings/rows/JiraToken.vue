<script setup lang="ts">
// The Jira token: typed here and handed over (jira:tokenSet), never read back. The app says whether one is saved, works,
// and whose it is; asked again on every show round (a new Jira address leaves the old one's token unused).
import { computed, ref, watch } from 'vue';
import { invoke, errorText } from '../../shared/bridge';
import { t } from '../../shared/i18n';
import Row from '../../shared/Row.vue';
import StatusDot from '../../shared/StatusDot.vue';
import { state } from '../store';

const saved = ref<{ user: string; other: boolean; bad: boolean } | null>(null);
const typed = ref(''), busy = ref(false);
const works = computed(() => !!saved.value && !saved.value.other && !saved.value.bad); // shown only as working, and removable
const showToken = async () => { saved.value = await invoke('jira:token'); };
watch(() => state.shown, showToken);
async function setToken(value: string) {
  busy.value = true;
  try { await invoke('jira:tokenSet', value); state.footer = t('set.saved'); }
  catch (e) { state.footer = t('set.error', { text: errorText(e) }); }
  finally { typed.value = ''; busy.value = false; void showToken(); } // the field keeps no secret
}
const saveTyped = () => { const v = typed.value.trim(); if (v && !busy.value) void setToken(v); }; // Enter too, as the button: not while saving
</script>

<template>
  <Row :name="t('set.jiraToken')" :note="t('set.jiraTokenNote')">
    <template #notes><span class="note warn" id="jiraTokenWarn" :hidden="!saved || works">{{ saved && !works ? t(saved.other ? 'set.jiraTokenOther' : 'set.jiraTokenRejected') : '' }}</span></template>
    <StatusDot id="jiraTokenState" :hidden="!works" :text="saved ? t('set.jiraTokenOk', { user: saved.user }) : ''" tone="ok" />
    <input type="password" id="jiraToken" autocomplete="off" spellcheck="false" maxlength="500" :placeholder="t('set.jiraTokenPh')" :hidden="works" v-model="typed" @keydown.enter="saveTyped">
    <button id="jiraTokenSave" :hidden="works" :disabled="busy" @click="saveTyped">{{ t('set.jiraTokenSave') }}</button><button id="jiraTokenDelete" :hidden="!saved" :disabled="busy" @click="setToken('')">{{ t('set.jiraTokenDelete') }}</button>
  </Row>
</template>
