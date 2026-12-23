<script setup lang="ts">
// The work mail's login (src/accounts.ts), the first of the mailboxes connected: typed here and handed over (mail:loginSet), the
// password never read back and kept in no field after a save. The app says whether one is saved, whose and where, and whether the
// mail still takes it; asked again on every show. To change one («Змінити», or refused): the address and the login filled in, the password to
// type; the saved one stays till the mail takes the new one, and what was typed till then (the VPN off).
import { computed, ref, watch } from 'vue';
import { invoke, errorText } from '../../shared/bridge';
import { t } from '../../shared/i18n';
import Row from '../../shared/Row.vue';
import StatusDot from '../../shared/StatusDot.vue';
import { state } from '../store';
import type { MailBox } from '../../../src/shared/mail';

const saved = ref<MailBox>();
const url = ref(''), user = ref(''), password = ref(''), busy = ref(false), edit = ref(false);
const works = computed(() => !!saved.value && !saved.value.bad && !edit.value); // shown only as working, to change or remove
const show = async () => {
  [saved.value] = await invoke('mail:login');
  url.value ||= saved.value?.url ?? ''; user.value ||= saved.value?.user ?? '';
};
watch(() => state.shown, show);
async function send(request: Promise<unknown>) {
  busy.value = true;
  try {
    await request;
    state.footer = t('set.saved');
    password.value = ''; edit.value = false;
  }
  catch (e) { state.footer = t('set.error', { text: errorText(e) }); }
  finally { busy.value = false; void show(); }
}
// Enter in any field too, as the button: not while saving, not with a field empty
const save = () => {
  const v = { kind: 'exchange' as const, url: url.value.trim(), user: user.value.trim(), password: password.value, server: '' };
  if (!busy.value && v.url && v.user && v.password) void send(invoke('mail:loginSet', v, saved.value?.id));
};
const remove = () => send(invoke('mail:remove', saved.value!.id).then(() => { url.value = user.value = ''; }));
</script>

<template>
  <Row tall :name="t('set.mailLogin')" :note="t('set.mailNote')">
    <template #notes><span class="note warn" id="mailWarn" :hidden="!saved?.bad">{{ saved?.bad ? t('set.mailRejected') : '' }}</span></template>
    <StatusDot id="mailState" :hidden="!works" :text="saved ? t('set.mailOk', { user: saved.user, host: saved.host }) : ''" tone="ok" />
    <input type="url" id="mailUrl" class="wide" autocomplete="off" spellcheck="false" maxlength="300" :placeholder="t('set.mailUrl')" :hidden="works" v-model="url" @keydown.enter="save">
    <span :hidden="works" style="flex-basis: 100%"></span><!-- the address on a line of its own, the login and password under it -->
    <input type="text" id="mailUser" autocomplete="off" spellcheck="false" maxlength="200" :placeholder="t('set.mailUser')" :hidden="works" v-model="user" @keydown.enter="save">
    <input type="password" id="mailPassword" autocomplete="off" maxlength="300" :placeholder="t('set.mailPassword')" :hidden="works" v-model="password" @keydown.enter="save">
    <button id="mailSave" :hidden="works" :disabled="busy" @click="save">{{ t('set.mailSave') }}</button><button id="mailEdit" :hidden="!works" :disabled="busy" @click="edit = true">{{ t('set.mailEdit') }}</button><button id="mailDelete" :hidden="!saved" :disabled="busy" @click="remove">{{ t('set.mailDelete') }}</button>
  </Row>
</template>
