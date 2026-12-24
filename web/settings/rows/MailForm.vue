<script setup lang="ts">
// The fields of one mailbox's login (MailLogin.vue), by its kind: empty for a new one; for one being changed (box) as they were
// saved, the password to type, as it is never read back. What was typed stays till the mail takes it (the VPN off), and goes over
// to another kind.
import { onMounted, ref, watch } from 'vue';
import { invoke } from '../../shared/bridge';
import { t } from '../../shared/i18n';
import { serverOf, type MailBox, type MailForm, type MailKind } from '../../../src/shared/mail';

const props = defineProps<{ box?: MailBox; busy: boolean; error: string; cancel: boolean }>(); // cancel: there is something to go back to
const emit = defineEmits<{ save: [value: MailForm]; cancel: [] }>();
const KINDS: [MailKind, string][] = [['exchange', 'Exchange'], ['gmail', 'Gmail'], ['imap', t('set.mailKindOther')]];
const HOW = 'https://support.google.com/accounts/answer/185833'; // Google's own page about app passwords
const kind = ref<MailKind>(props.box?.kind ?? 'exchange'), tried = ref(kind.value); // tried: whose login the error is about
const saved = (of: MailKind) => (props.box?.kind === of ? props.box.url : '');
const url = ref(saved('exchange')), page = ref(saved('imap')), user = ref(props.box?.user ?? ''), password = ref(''), server = ref(props.box?.server ?? '');

// the server and the page of well-known mail by its address, till the user types their own
let filled = { server: '', page: '' };
function fill(address: string) {
  const now = serverOf(address) ?? { server: '', page: '' };
  if (server.value === filled.server) server.value = now.server;
  if (page.value === filled.page) page.value = now.page;
  filled = now;
}
fill(user.value);
watch(user, fill);

const first = ref<HTMLInputElement>(), secret = ref<HTMLInputElement>();
onMounted(() => { if (props.cancel) (props.box ? secret : first).value?.focus(); }); // opened by a click, not there from the start
// Enter in any field too, as the button: not while saving, not with a field empty (another mail's page alone may be)
function save() {
  const exchange = kind.value === 'exchange', imap = kind.value === 'imap';
  const v: MailForm = { kind: kind.value, url: exchange ? url.value.trim() : imap ? page.value.trim() : '', user: user.value.trim(), password: password.value, server: imap ? server.value.trim() : '' };
  if (props.busy || !v.user || !v.password || (exchange && !v.url) || (imap && !v.server)) return;
  tried.value = v.kind;
  emit('save', v);
}
</script>

<template>
  <div :class="['mform', { of: box }]">
    <span class="kinds" role="group" :aria-label="t('set.mailKind')"><button v-for="[k, name] in KINDS" :key="k" type="button" :aria-pressed="k === kind" :disabled="busy" @click="kind = k">{{ name }}</button></span>
    <span class="note hint">{{ t(kind === 'exchange' ? 'set.mailHintExchange' : kind === 'gmail' ? 'set.mailHintGmail' : 'set.mailHintOther') }}<template v-if="kind === 'gmail'">{{ ' ' }}<button type="button" class="link" @click="invoke('open:link', HOW)">{{ t('set.mailHowApp') }} ↗</button></template></span>
    <span v-if="error && tried === kind" class="note warn" role="alert">{{ error }}</span>
    <span class="ctl">
      <template v-if="kind === 'exchange'">
        <input ref="first" type="url" id="mailUrl" class="wide" autocomplete="off" spellcheck="false" maxlength="300" :placeholder="t('set.mailUrl')" v-model="url" @keydown.enter="save">
        <span class="br"></span><!-- the address on a line of its own, the login and password under it -->
      </template>
      <input type="text" id="mailUser" :class="{ addr: kind !== 'exchange' }" autocomplete="off" spellcheck="false" maxlength="200" :placeholder="t(kind === 'exchange' ? 'set.mailUser' : kind === 'gmail' ? 'set.mailUserGmail' : 'set.mailUserOther')" v-model="user" @keydown.enter="save">
      <input ref="secret" type="password" id="mailPassword" autocomplete="off" maxlength="300" :placeholder="t(kind === 'gmail' ? 'set.mailPasswordApp' : 'set.mailPassword')" v-model="password" @keydown.enter="save">
      <template v-if="kind === 'imap'">
        <span class="br"></span>
        <input type="text" id="mailServer" autocomplete="off" spellcheck="false" maxlength="253" :placeholder="t('set.mailServer')" v-model="server" @keydown.enter="save">
        <input type="url" id="mailPage" autocomplete="off" spellcheck="false" maxlength="300" :placeholder="t('set.mailPage')" v-model="page" @keydown.enter="save">
      </template>
      <button id="mailSave" :disabled="busy" @click="save">{{ t('set.mailSave') }}</button>
      <button v-if="cancel" :disabled="busy" @click="emit('cancel')">{{ t('set.mailCancel') }}</button>
    </span>
  </div>
</template>

<style>
.mform { display: flex; flex-direction: column; align-items: flex-start; gap: 6px; padding: 10px 0; border-top: 1px solid var(--line); }
.mform.of { border-top: 0; padding-top: 0; } /* of the mailbox above it */
.mform .ctl { align-self: stretch; margin-top: 8px; } /* to the right, as every row's controls */
.mform .br { flex-basis: 100%; }
.mform input:not(.wide) { flex: 1 1 130px; max-width: 176px; } /* a narrow window: narrower rather than the buttons on a line of their own */
.mform input.addr { flex-grow: 2; max-width: 250px; } /* a whole address */
.kinds { display: inline-flex; border: 1px solid var(--line); border-radius: 6px; overflow: hidden; }
.kinds button { border: 0; border-radius: 0; background: none; padding: 5px 14px; }
.kinds button + button { border-left: 1px solid var(--line); }
.kinds button[aria-pressed="true"] { background: var(--sel); font-weight: 600; box-shadow: inset 0 -2px 0 var(--accent); }
.kinds button:focus-visible { outline-offset: -2px; } /* inside: the group cuts what sticks out */
</style>
