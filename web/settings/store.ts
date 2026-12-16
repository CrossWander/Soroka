// The settings page's state: the settings as the app holds them, its status (every 3 s), the models the AIs offer, the
// footer line; save() and the "show" rounds that refill the fields from the settings — all but the one being typed in,
// and the one the app just turned down (kept as typed, to be fixed).
import { computed, reactive, ref, watch } from 'vue';
import { invoke, errorText } from '../shared/bridge';
import { t } from '../shared/i18n';
import { SCHEMA, type ScalarKey, type Settings } from '../../src/shared/settings';
import type { Status } from '../../src/shared/ipc';

export const state = reactive({
  settings: {} as Settings,
  shown: 0, // show rounds so far
  keep: null as Element | null, // the field this round leaves as it is
  status: null as Status | null,
  models: {} as Record<string, string>, // "provider:model" → 'ok', why not, or '' (not checked)
  footer: '',
  section: '', // the section open (App.vue); its folds start folded (Fold.vue)
});
export function show(s: Settings, keep: Element | null = null) { state.settings = s; state.keep = keep; state.shown++; }
// false: refused — the footer says why, the settings come again, the field stays as typed
export async function save(patch: Partial<Settings>, field?: FieldElement) {
  // the status read again before the rows redraw: the AI switched on shows its programs, not «install one», till the next round
  // (2026-12-16); saved, a status not read is no refusal
  try { const s = await invoke('settings:set', patch); await refresh().catch(() => {}); show(s); state.footer = t('set.saved'); return true; }
  catch (e) {
    state.footer = t('set.error', { text: errorText(e) });
    void invoke('settings:get').then(s => show(s, field && field.type !== 'checkbox' ? field : null));
    return false;
  }
}
export const refresh = () => invoke('status:get').then(s => { state.status = s; });

type FieldElement = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
// A field of one setting: its value (v-model), refilled on every show round unless it is the one kept or being typed in
// (a switch is refilled anyway); saved on change, as typed but trimmed; turned down → aria-invalid till the next round.
export function useField(key: ScalarKey) {
  // a switch shows any value as the app takes it (truthy: on), not only true
  const read = () => (SCHEMA[key].kind === 'switch' ? !!state.settings[key] : state.settings[key]);
  const el = ref<FieldElement>();
  const value = ref<string | boolean>(read());
  const invalid = ref(false);
  watch(() => state.shown, () => {
    const e = el.value;
    if (!e || e === state.keep || (e === document.activeElement && e.type !== 'checkbox')) return;
    value.value = read();
    invalid.value = false;
  });
  const changed = async () => {
    const e = el.value!;
    if (!(await save({ [key]: e.type === 'checkbox' ? (e as HTMLInputElement).checked : e.value.trim() }, e))) invalid.value = true;
  };
  return { el, value, invalid, changed };
}

// Hidden without a ready AI (ai: 'ready'), or while "Do not use AI" is on ('on'); before the first status, shown.
export const aiReady = computed(() => state.status?.ready ?? true);
export const hiddenFor = (ai?: 'ready' | 'on') => (ai === 'ready' ? !aiReady.value : ai === 'on' ? !!state.settings.aiOff : false);

// The models of every AI ready, grouped by AI ("provider:model"); a model the plan does not include stays, greyed out with
// the reason, and so does a chosen one whose AI is not ready now.
// provider id → its name; the same object while they stay the same, so the model lists are not rebuilt every 3 s
export const names = computed<Record<string, string>>(old => {
  const now = Object.fromEntries((state.status?.ai ?? []).map(p => [p.id, p.name]));
  return old && JSON.stringify(old) === JSON.stringify(now) ? old : now;
});
export const provider = (id: string) => id.slice(0, id.indexOf(':'));
const cap = (s: string) => `${s[0].toUpperCase()}${s.slice(1)}`;
function modelName(id: string) {
  const slug = id.slice(id.indexOf(':') + 1), [, family, ...version] = slug.split('-');
  return !slug ? t('set.modelDefault') : provider(id) === 'claude' && family ? `${cap(family)} ${version.join('.')}`.trim() : slug;
}
const TRAITS: Record<string, string> = { opus: 'set.fam.opus', sonnet: 'set.fam.sonnet', haiku: 'set.fam.haiku' };
export function modelGroups(current: string) {
  const all = Object.keys(state.models), ids = all.includes(current) || !current ? all : [...all, current];
  const groups = new Map<string, { label: string; options: { id: string; text: string; bad: boolean; why: string }[] }>();
  for (const id of ids) {
    const p = provider(id), bad = !(id in state.models) || (!!state.models[id] && state.models[id] !== 'ok');
    const trait = p === 'claude' && TRAITS[id.split('-')[1]];
    if (!groups.has(p)) groups.set(p, { label: names.value[p] ?? p, options: [] });
    groups.get(p)!.options.push({ id, bad, why: bad ? state.models[id] ?? '' : '', text: modelName(id) + (bad ? ` — ${t('set.modelOff')}` : trait ? ` — ${t(trait)}` : '') });
  }
  return [...groups.values()];
}
// per AI: its models usable / all
export const modelsLine = computed(() => {
  const by = new Map<string, string[]>();
  for (const id of Object.keys(state.models)) by.set(provider(id), [...(by.get(provider(id)) ?? []), id]);
  return [...by].map(([p, ids]) => `${names.value[p] ?? p}: ${ids.filter(id => state.models[id] === 'ok' || !state.models[id]).length}/${ids.length}`).join(' · ');
});
