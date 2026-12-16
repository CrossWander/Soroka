<script setup lang="ts">
// The first-run guide: what Soroka adds to Teams, step by step, with its switches; a card over the dimmed Teams page, in the
// settings' layer (src/panel.ts showSettings). ?at=<step> starts at that step; ✕, «Skip» and Esc close it (src/guide.ts).
import { nextTick, reactive, ref } from 'vue';
import type { GuideState } from '../../src/shared/windows';
import type { Settings } from '../../src/shared/settings';
import { invoke, errorText } from '../shared/bridge';
import { t } from '../shared/i18n';

const props = defineProps<{ state: GuideState | null }>();
const icon = new URLSearchParams(location.search).get('icon') ?? undefined; // the app's icon, from main
let s = props.state;
const close = (to?: 'settings' | 'ai') => invoke('guide:close', to);
addEventListener('keydown', e => { if (e.key === 'Escape') void close(); }); // as the settings and Teams' own dialogs

// step 3 (where the AI buttons are) only with an AI on and ready
const steps = () => [1, 2, ...(s?.ai.ready && !s.aiOff ? [3] : []), 4];
// the step on screen, and the steps as they were when it showed: the count and the dots
const step = ref(0), list = ref<number[]>([]);

// The values as they are: the guide switches on nothing by itself
const form = reactive({ ai: false, found: '', none: false, how: false, jira: false, url: '', login: true, quiet: false, quietNote: '',
  remind: false, remindNote: '', digest: false, digestNote: '' });
const url = ref<HTMLInputElement>(), main = ref<HTMLButtonElement>();
const urlBad = ref(false); // an address the app turned down: it stays as typed, to be fixed
function fill() {
  if (!s) return;
  const quiet = !!(s.quietFrom && s.quietTo);
  Object.assign(form, {
    ai: !s.aiOff, found: s.aiOff ? '' : s.ai.name ? `● ${t('guide.aiFound', { name: s.ai.name })}` : t('guide.aiNone'), none: !s.ai.name, how: !s.aiOff && !s.ai.name,
    jira: !!s.jiraUrl, login: !!s.jiraUrl,
    quiet, quietNote: t('guide.quietNote', quiet ? { from: s.quietFrom, to: s.quietTo } : { from: '19:00', to: '09:00' }),
    remind: !!s.remindAfter, remindNote: t('guide.remindNote', { when: t(`set.remind${s.remindAfter || '240'}`) }),
    digest: !!s.digestAt, digestNote: t('guide.digestNote', { at: s.digestAt || '09:00' }),
  });
  if (document.activeElement !== url.value && !urlBad.value) form.url = s.jiraUrl;
}
// Through settings:set, as the settings page: its own checks, its own error in the status line, nothing half-saved.
// address: the Jira field's own save, which turns it red when refused
const status = reactive({ text: '', warn: false });
// «Next» waits for the last save: the steps follow what it changed — the AI switched on, once found, brings step 3 (2026-12-16)
let saving: Promise<void> = Promise.resolve();
const save = (patch: Partial<Settings>, address = false) => (saving = saveNow(patch, address));
async function saveNow(patch: Partial<Settings>, address: boolean) {
  try {
    await invoke('settings:set', patch);
    if (address) urlBad.value = false;
    Object.assign(status, { text: t('set.saved'), warn: false });
  } catch (e) {
    if (address) urlBad.value = true;
    Object.assign(status, { text: t('set.error', { text: errorText(e) }), warn: true });
  }
  s = await invoke('guide:get');
  fill();
}
// Jira: on = an address; the switch on without one only asks for it. It goes back off once drawn on: v-model redraws a
// switch only when its value differs from the last drawn one.
async function jira() {
  if (form.jira) { await nextTick(); form.jira = !!s?.jiraUrl; url.value!.focus(); return; }
  form.url = '';
  void save({ jiraUrl: '' }, true);
}
// AI programs found or signed in meanwhile (the settings refresh every 3 s too)
setInterval(async () => {
  const next = await invoke('guide:get').catch(() => null);
  if (next && JSON.stringify(next.ai) !== JSON.stringify(s?.ai)) { s = next; fill(); }
}, 3000);

function show(at: number) {
  step.value = at;
  list.value = steps();
  status.text = '';
  if (at === 2) fill();
  void nextTick(() => main.value!.focus());
}
const next = async () => {
  const at = step.value;
  await saving.catch(() => {});
  if (step.value !== at) return; // clicked twice while it saved: one step on
  const l = steps(); show(l[l.indexOf(at) + 1] ?? 4);
};
const asked = Number(new URLSearchParams(location.search).get('at'));
const first = [1, 2, 3, 4].includes(asked) ? asked : 1;
show(steps().includes(first) ? first : 4);
</script>

<template>
  <div class="dim">
    <div class="card" role="dialog" aria-modal="true" aria-labelledby="title">
      <div class="head">
        <img :src="icon" width="28" height="28" alt="">
        <span>{{ t('guide.of', { n: list.indexOf(step) + 1, total: list.length }) }}</span>
        <button id="close" :aria-label="t('toast.close')" :title="t('toast.close')" @click="close()">✕</button>
      </div>
      <h1 id="title">{{ t(`guide.s${step}.title`) }}</h1>
      <p class="lead" :class="{ small: step === 2 }">{{ t(`guide.s${step}.text`) }}</p>

      <!-- step 2: what Soroka adds, each with its switch; saved through settings:set, as the settings page does -->
      <div class="rows" :hidden="step !== 2">
        <label class="row"><span class="text"><span class="name">{{ t('guide.ai') }}</span><span class="note">{{ t('guide.aiNote') }}</span>
            <span><span class="found" :class="{ none: form.none }">{{ form.found }}</span> <button class="link" :hidden="!form.how" @click="close('ai')">{{ t('guide.aiHow') }}</button></span></span>
          <input type="checkbox" role="switch" v-model="form.ai" :aria-label="t('guide.ai')" @change="save({ aiOff: !form.ai })"></label>
        <div class="row"><span class="text"><span class="name">{{ t('guide.jira') }}</span><span class="note">{{ t('guide.jiraNote') }}</span>
            <span class="jira"><input ref="url" type="url" v-model="form.url" maxlength="200" placeholder="https://jira.example.com" :aria-label="t('guide.jiraUrl')" spellcheck="false"
                :aria-invalid="urlBad ? 'true' : undefined" @change="save({ jiraUrl: form.url.trim() }, true)" @keydown.enter="url?.blur()">
              <button :disabled="!form.login" @click="invoke('jira:login')">{{ t('guide.jiraLogin') }}</button></span></span>
          <input type="checkbox" role="switch" v-model="form.jira" :aria-label="t('guide.jira')" @change="jira"></div>
        <label class="row"><span class="text"><span class="name">{{ t('set.quiet') }}</span><span class="note">{{ form.quietNote }}</span></span>
          <input type="checkbox" role="switch" v-model="form.quiet" :aria-label="t('set.quiet')"
            @change="save(form.quiet ? { quietFrom: '19:00', quietTo: '09:00' } : { quietFrom: '', quietTo: '' })"></label>
        <label class="row"><span class="text"><span class="name">{{ t('guide.remind') }}</span><span class="note">{{ form.remindNote }}</span></span>
          <input type="checkbox" role="switch" v-model="form.remind" :aria-label="t('guide.remind')" @change="save({ remindAfter: form.remind ? '240' : '' })"></label>
        <label class="row"><span class="text"><span class="name">{{ t('set.digest') }}</span><span class="note">{{ form.digestNote }}</span></span>
          <input type="checkbox" role="switch" v-model="form.digest" :aria-label="t('set.digest')" @change="save({ digestAt: form.digest ? '09:00' : '' })"></label>
      </div>
      <div id="status" role="status" :class="{ warn: status.warn }">{{ status.text }}</div>

      <div class="foot">
        <button class="skip" :hidden="step === 4" @click="close()">{{ t('guide.skip') }}</button>
        <div class="dots" aria-hidden="true"><span v-for="x in list" :key="x" :class="{ on: x === step }"></span></div>
        <button class="second" :hidden="step !== 3 && step !== 4" @click="step === 4 ? close('settings') : next()">{{ t(step === 4 ? 'guide.settings' : 'guide.next') }}</button>
        <button ref="main" class="main" @click="step === 4 ? close() : step === 3 ? invoke('guide:where') : next()">{{
          t(step === 4 ? 'toast.close' : step === 3 ? 'guide.s3.show' : 'guide.next') }}</button>
      </div>
    </div>
  </div>
</template>
