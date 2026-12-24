<script setup lang="ts">
// The fields of one mailbox's login (MailLogin.vue): empty for a new one; for one being changed (box) its address and login as
// saved, the password to type, as it is never read back. What was typed stays till the mail takes it (the VPN off).
import { onMounted, ref } from 'vue';
import { t } from '../../shared/i18n';
import type { MailBox, MailForm } from '../../../src/shared/mail';

const props = defineProps<{ box?: MailBox; busy: boolean; error: string; cancel: boolean }>(); // cancel: there is something to go back to
const emit = defineEmits<{ save: [value: MailForm]; cancel: [] }>();
const url = ref(props.box?.url ?? ''), user = ref(props.box?.user ?? ''), password = ref('');
const first = ref<HTMLInputElement>(), secret = ref<HTMLInputElement>();
onMounted(() => { if (props.cancel) (props.box ? secret : first).value?.focus(); }); // opened by a click, not there from the start
// Enter in any field too, as the button: not while saving, not with a field empty
const save = () => {
  const v: MailForm = { kind: 'exchange', url: url.value.trim(), user: user.value.trim(), password: password.value, server: '' };
  if (!props.busy && v.url && v.user && v.password) emit('save', v);
};
</script>

<template>
  <div :class="['mform', { of: box }]">
    <span v-if="!box" class="note">{{ t('set.mailExchange') }}</span>
    <span v-if="error" class="note warn" role="alert">{{ error }}</span>
    <span class="ctl">
      <input ref="first" type="url" id="mailUrl" class="wide" autocomplete="off" spellcheck="false" maxlength="300" :placeholder="t('set.mailUrl')" v-model="url" @keydown.enter="save">
      <span style="flex-basis: 100%"></span><!-- the address on a line of its own, the login and password under it -->
      <input type="text" id="mailUser" autocomplete="off" spellcheck="false" maxlength="200" :placeholder="t('set.mailUser')" v-model="user" @keydown.enter="save">
      <input ref="secret" type="password" id="mailPassword" autocomplete="off" maxlength="300" :placeholder="t('set.mailPassword')" v-model="password" @keydown.enter="save">
      <button id="mailSave" :disabled="busy" @click="save">{{ t('set.mailSave') }}</button>
      <button v-if="cancel" :disabled="busy" @click="emit('cancel')">{{ t('set.mailCancel') }}</button>
    </span>
  </div>
</template>

<style>
.mform { display: flex; flex-direction: column; align-items: flex-start; gap: 6px; padding: 10px 0; border-top: 1px solid var(--line); }
.mform.of { border-top: 0; padding-top: 0; } /* of the mailbox above it */
.mform input:not(.wide) { flex: 1 1 130px; max-width: 176px; } /* a narrow window: narrower rather than the buttons on a line of their own */
</style>
