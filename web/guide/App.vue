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

<style>
/* The guide's own look: the settings' (web/shared/styles.css has the colours and the controls) on a card over the dimmed
   Teams page, in the same layer (src/panel.ts showSettings). Imported here so its rules come first (as in the settings' App.vue <style>). */
@import '../shared/styles.css';
:root { --text: #3b3b38; --dot: #d6d6d2; --dim: rgba(20,20,20,.34); }
@media (prefers-color-scheme: dark) { :root { --text: #d6d6d2; --dot: #4a4a47; --dim: rgba(0,0,0,.5); } }
html, body { height: 100%; }
html { opacity: 0; }
html.ready { opacity: 1; transition: opacity .15s ease-out; }
html.ready.leaving { opacity: 0; transition: opacity .12s ease-in; }
@media (prefers-reduced-motion: reduce) { html.ready, html.ready.leaving { transition: none; } }
/* at the window's top (web/shared/frame.ts): the band that moves the window, in the strip's colours, as on the settings */
.framed body::before { content: ""; position: fixed; top: 0; left: 0; right: 0; height: var(--frame-top); app-region: drag; background: #ebebeb; }
@media (prefers-color-scheme: dark) { .framed body::before { background: #1f1f1f; } }
/* the card's top and width the same on every step: it grows down only, so ✕ stays put between steps and the rows stay put
   when the status line shows under them (centred, both moved under the pointer) (2026-12-16) */
.dim { position: fixed; inset: 0; top: var(--frame-top, 0px); background: var(--dim); display: flex; align-items: flex-start; justify-content: center; padding: 12vh 16px 16px; box-sizing: border-box; overflow-y: auto; }
.card { width: 100%; max-width: 580px; max-height: 100%; overflow-y: auto; box-sizing: border-box; background: var(--card); border-radius: 10px; box-shadow: 0 12px 40px rgba(0,0,0,.24);
  padding: 24px 28px 20px; display: flex; flex-direction: column; gap: 12px; }
.head { display: flex; align-items: center; gap: 10px; }
.head span { font-size: 13px; color: var(--muted); }
#close { margin-left: auto; width: 32px; height: 32px; padding: 0; border: 0; background: transparent; color: var(--muted); font-size: 18px; }
#close:hover { color: var(--fg); background: var(--hover); }
h1 { margin: 0; font-size: 22px; font-weight: 600; }
.lead { margin: 0; font-size: 15px; line-height: 1.5; color: var(--text); }
.lead.small { font-size: 14px; color: var(--muted); }
.rows { border-top: 1px solid var(--line); }
.row { display: flex; align-items: center; gap: 16px; padding: 10px 0; border-bottom: 1px solid var(--line); }
.text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.name { font-size: 15px; font-weight: 600; }
.note { font-size: 13px; color: var(--muted); }
.found { font-size: 13px; color: var(--ok); }
.found.none { color: var(--muted); }
.link { font-size: 13px; border-radius: 0; }
.jira { display: flex; gap: 8px; align-items: center; margin-top: 4px; }
.jira input[type="url"] { flex: 1; height: 32px; box-sizing: border-box; padding: 0 10px; font-size: 13px; }
.jira button { height: 32px; font-size: 13px; padding: 0 12px; }
/* the switch of the settings page, a size larger */
.row input[type="checkbox"] { width: 44px; height: 24px; border-radius: 12px; }
.row input[type="checkbox"]::after { top: 4px; left: 4px; width: 14px; height: 14px; }
.row input[type="checkbox"]:checked::after { left: 24px; }
.foot { display: flex; align-items: center; gap: 12px; margin-top: 6px; }
/* «Skip» and the main button keep their own look under the pointer: not the shared buttons' hover */
.skip { border: 0; border-radius: 0; background: transparent; color: var(--muted); font-size: 14px; padding: 10px 4px; }
.skip:hover:not(:disabled) { color: var(--fg); background: transparent; }
.dots { margin-left: auto; display: flex; gap: 6px; }
.dots span { width: 6px; height: 6px; border-radius: 3px; background: var(--dot); }
.dots span.on { width: 18px; background: var(--accent); }
.main { border: 0; border-radius: 6px; background: var(--accent); color: #fff; font-size: 14px; font-weight: 600; padding: 10px 20px; }
.main:hover:not(:disabled) { background: var(--accent); }
@media (prefers-color-scheme: dark) { .main { color: #1f1f1e; } }
.second { font-size: 14px; padding: 9px 16px; }
#status { font-size: 12px; color: var(--muted); min-height: 1em; }
#status:empty { display: none; }
#status.warn { color: var(--warn); }
</style>
