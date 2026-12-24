<script setup lang="ts">
// The mailboxes connected (src/accounts.ts): each on a line with what it gives, or that its password is refused, to change or
// remove; one more under them. The app says whose and where they are, never a password or a calendar's link; asked again on every show. The fields
// (MailForm.vue) open under the mailbox being changed, or at the end; with none connected they are there at once. The saved login
// stays till the mail takes the new one, and the other mailboxes go on meanwhile.
import { nextTick, ref, watch } from 'vue';
import { invoke, errorText } from '../../shared/bridge';
import { dayOf, hm } from '../../shared/day';
import { locale, t } from '../../shared/i18n';
import Row from '../../shared/Row.vue';
import StatusDot from '../../shared/StatusDot.vue';
import type { MailBox, MailForm as Form } from '../../../src/shared/mail';
import { state } from '../store';
import MailForm from './MailForm.vue';

const boxes = ref<MailBox[]>(); // not known yet: nothing drawn
const open = ref<number | 'new'>(); // whose fields are open
const busy = ref(false), error = ref('');
const show = async () => { boxes.value = await invoke('mail:login'); };
watch(() => state.shown, show);
const edit = (which?: number | 'new') => { open.value = which; error.value = ''; };
async function shut() { // the fields go: the keyboard back to the button that opened them, or it would start from the page's top
  const of = open.value;
  edit();
  await nextTick();
  (document.querySelector<HTMLElement>(`.mbox [data-edit="${of}"]`) ?? document.querySelector<HTMLElement>('.madd'))?.focus();
}
async function save(value: Form, id?: number) {
  busy.value = true; error.value = '';
  try {
    await invoke('mail:loginSet', value, id);
    state.footer = t('set.saved');
    await show();
    await shut();
  }
  catch (e) { error.value = errorText(e); }
  finally { busy.value = false; }
}
async function remove(id: number) {
  busy.value = true;
  try {
    await invoke('mail:remove', id);
    state.footer = t('set.saved');
    if (open.value === id) edit();
  }
  catch (e) { state.footer = t('set.error', { text: errorText(e) }); }
  finally { busy.value = false; void show(); }
}
const since = (at: number) => `${dayOf(at) === dayOf(Date.now()) ? '' : `${new Date(at).toLocaleDateString(locale(), { day: 'numeric', month: 'long' })}, `}${hm(at)}`;
// what is wrong, its letters and a calendar by a link each by itself; else what it gives
const wrong = (b: MailBox) => [b.bad ? { text: t('set.mailRejected'), warn: true } : b.away ? { text: t('set.mailSince', { when: since(b.away) }), warn: false } : null,
  b.linkBad ? { text: t('set.mailIcalGone'), warn: true } : b.linkAway ? { text: t('set.mailIcalSince', { when: since(b.linkAway) }), warn: false } : null].filter(n => n !== null);
const notes = (b: MailBox) => { const all = wrong(b); return all.length ? all : [{ text: t(!b.letters ? 'set.mailHasCalendar' : b.calendar ? 'set.mailHasAll' : 'set.mailHasLetters'), warn: false }]; };
const title = (b: MailBox) => (b.kind === 'exchange' ? `${b.name} · ${b.host}` : `${b.user} · ${b.kind === 'gmail' ? 'Gmail' : b.host}`);
</script>

<template>
  <Row tall bare :name="t('set.mailLogin')" :note="t('set.mailNote')">
    <div v-if="boxes" class="mails">
      <template v-for="b in boxes" :key="b.id">
        <div class="mbox">
          <span class="who"><StatusDot :text="title(b)" :tone="b.bad || b.linkBad ? 'warn' : b.away || b.linkAway ? '' : 'ok'" /><span v-for="n in notes(b)" :key="n.text" :class="['note', { warn: n.warn }]">{{ n.text }}</span></span>
          <button v-if="open !== b.id" :data-edit="b.id" :disabled="busy" :aria-label="`${t('set.mailEdit')}: ${title(b)}`" @click="edit(b.id)">{{ t('set.mailEdit') }}</button>
          <button :disabled="busy" :aria-label="`${t('set.mailDelete')}: ${title(b)}`" @click="remove(b.id)">{{ t('set.mailDelete') }}</button>
        </div>
        <MailForm v-if="open === b.id" :box="b" :busy="busy" :error="error" cancel @save="save($event, b.id)" @cancel="shut()" />
      </template>
      <MailForm v-if="open === 'new' || !boxes.length" :busy="busy" :error="error" :cancel="!!boxes.length" @save="save" @cancel="shut()" />
      <button v-if="boxes.length && open === undefined" class="madd" @click="edit('new')">+ {{ t('set.mailAdd') }}</button>
    </div>
  </Row>
</template>

<style>
.mails { flex: 1 0 100%; min-width: 0; }
.mbox { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; padding: 10px 0; border-top: 1px solid var(--line); }
.mbox .who { flex: 1 1 200px; min-width: 0; }
.mbox .who > span { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mbox .who > .note { margin-left: 14px; white-space: normal; }
.mails > .madd { margin: 10px 0 2px; }
</style>
