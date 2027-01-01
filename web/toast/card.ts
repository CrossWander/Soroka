// The card's state and its timers, in one place. What main sends (the card, the chat's next messages, the variants made after
// the card came) is listened to as this module loads, before main.ts awaits anything: main sends the card on did-finish-load.
// The events are taken in the order they came, once the texts are in. The parts (App.vue, Messages.vue, Reply.vue,
// Menus.vue) show this state and act through what is here.
import { computed, nextTick, ref, shallowRef } from 'vue';
import { errorText, invoke, on } from '../shared/bridge';
import { ready, t } from '../shared/i18n';
import type { Msg, Talk } from '../../src/shared/drafts';
import type { ToastView } from '../../src/shared/windows';

export const view = shallowRef<ToastView | null>(null); // the card as main sent it
export const n = ref(''); // a message card's draft ('': none)
let key: string | null = null; // the card's draft n, or its channel's stack
export const cardKey = () => key;
// the card's look: slid up, sliding away
export const shown = ref(false), going = ref(false);
export const hint = shallowRef({ text: '', error: false });
export const busy = ref(false); // what the user asked waits: the row's and the fields' buttons wait too
export const menu = ref<'' | 'more' | 'agent'>(''); // the open one of «⋯» and the agent's ▾
// A chat's card gathers its messages as they come. fresh: how many at the end just came; all: the user opened the earlier
// ones too ("↑ N earlier"), a new card starts with the last 3. sum: the AI's brief or answer in place of the messages (talk:
// the question and answer «Carry on in Summary» takes); briefDone: «In brief» answered, its link gone till the messages change.
export const msgs = shallowRef<Msg[]>([]);
export const fresh = ref(0), all = ref(false), briefOk = ref(false), briefDone = ref(false), scroll = ref(0);
// came: how many came so far. A bubble's key is its message's number, counted back from the newest: a message keeps it as the
// list moves on (main keeps the last 30), the next one takes a new one and is marked fresh anew; two equal ones differ too.
export const came = ref(0);
export const sum = shallowRef<{ head: string; text: string; talk?: Talk } | null>(null);
export const marks = shallowRef<string[]>([]);
export const askOpen = ref(false), askField = ref('');
export const replyOpen = ref(false), field = ref(''), reacted = ref(false), aiSpin = ref(false);
export const sending = ref(false); // the message is going out: the card is locked but for its ✕ (Sending.vue)
export const noAnswer = ref(false); // "AI marks…": the message waits for nothing from the user (the grey mark)
// the reply being written: the AI's variants (✨ and the opened field take the next one)
export const draft = { variants: [] as string[], next: 0 };
export const nextVariant = () => draft.variants[draft.next++ % draft.variants.length];

export const cut = (m: Msg) => m.text.length >= 50 && m.text.endsWith('…'); // as drafts.ts: a short one ending with "…" is whole
// a single short whole message of a direct chat stays the plain text it always was (a long one would lose its end there)
export const many = computed(() => { const m = msgs.value; return m.length > 1 || !!m[0]?.who || (m.length === 1 && (cut(m[0]) || m[0].text.length > 100)); });
export const first = computed(() => (many.value && !all.value ? Math.max(0, msgs.value.length - 3) : 0)); // the first message in sight
export const askable = computed(() => briefOk.value && !!n.value && msgs.value.length > 1); // a question about a chat's messages: not for a channel's card
export const askOne = computed(() => briefOk.value && !!n.value && msgs.value.length === 1); // one message: no "N messages" to stand beside, so in "⋯"

let cardEl: HTMLElement | undefined;
export const attach = (el: HTMLElement) => { cardEl = el; };
const hovered = () => !!cardEl?.matches(':hover');
export const focus = (id: 'field' | 'ask-field') => cardEl?.querySelector<HTMLInputElement>(`#${id}`)?.focus();

// ---- the timers ----
// life 0: a question to the user, the card waits for the answer; waiting: for what the user asked in it (whole texts, in brief)
// short: "AI marks…" marked it while it was up (life itself is never lowered by it); armedAt: when its timer last started
let life = 4000, armedAt = 0, short = false, timer: ReturnType<typeof setTimeout> | undefined, leaving: typeof timer, idle: typeof timer;
let replying = false, keys = false, waiting = false;
// A card that counts down (src/takes.ts): what is left, in its title. to: when it ends, null: it stands still. At the end the message goes: the
// card is locked as after its «Send», main closes it
let ending: typeof timer;
export const left = ref('');
function count(to?: number | null) {
  clearTimeout(ending);
  const s = to == null ? 60 : Math.max(0, Math.ceil((to - Date.now()) / 1000));
  left.value = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  sending.value = !s;
  if (to != null && s) ending = setTimeout(count, 250, to);
}
export const lifeAtLeast = (ms: number) => { life = Math.max(life, ms); };
export const hold = () => clearTimeout(timer);
// "AI marks…": 4 s once marked up, never longer than its own life; not once the user reacted to it (its 10 s stay)
const lifeNow = () => (short && !reacted.value ? Math.min(life, 4000) : life);
export const arm = () => {
  clearTimeout(timer);
  if (sending.value || replying || waiting || !life) return;
  armedAt = Date.now();
  timer = setTimeout(leave, lifeNow());
};
// A card left with the reply field open: after 2 minutes without a key, what is typed waits in "Replies" and the card goes,
// so the cards after it come. Not while the user waits on what they asked in the card: it holds the card (request()).
export function stillHere() {
  clearTimeout(idle);
  if (replying) idle = setTimeout(() => {
    if (waiting) return stillHere();
    const v = field.value.trim();
    if (v && !view.value?.sample) void invoke('draft:keep', n.value, v);
    leave();
  }, 120_000);
}
export function leave() {
  clearTimeout(timer);
  going.value = true; shown.value = false;
  leaving = setTimeout(() => void invoke('toast:hidden'), 230);
}
// -1 = the card itself; m: which of its messages Teams opens the chat at (the one clicked, else the first shown). What sends
// a message (confirmSend's «Send») keeps the card till that has gone: main closes it
// A text to send that is longer than its box (a note or a quote may push the words out of it): each press shows the next part, and only once its
// end was in sight does it send. seenTo: how far down it was
let seenTo = 0;
export const seen = (box: HTMLElement) => { seenTo = Math.max(seenTo, box.scrollTop + box.clientHeight); };
export const act = (i: number, m?: number) => {
  clearTimeout(timer);
  const box = view.value?.sends && i === 0 ? cardEl?.querySelector<HTMLElement>('#message') : null;
  if (box) {
    seen(box);
    if (seenTo < box.scrollHeight - 4) { box.scrollTop += box.clientHeight - 20; seen(box); return void say(t('card.readOn')); }
  }
  clearTimeout(ending);
  if (view.value?.sends && i === 0) sending.value = true; else shown.value = false;
  void invoke('toast:click', i, m);
};
// the user is reading or reaching for it; the app does not take it for a dead card meanwhile
export const enter = () => { clearTimeout(timer); void invoke('toast:hold'); };
export const away = () => { if (view.value?.until !== undefined) void invoke('toast:hold', false); if (!menu.value) arm(); };
// typing in a field: the card stays
export const typing = () => { replying = true; clearTimeout(timer); stillHere(); };
// The user turns to the card: it takes the keyboard (once) and stays.
export async function engage(id: 'field' | 'ask-field') {
  typing();
  if (!keys) { keys = true; await invoke('toast:focus'); }
  focus(id);
}
// a click into the field after a quick reaction (shown then without the keyboard)
export const touch = () => { if (!keys) void engage('field'); };

// the window fits the card, and the open menu above it (+ margins left for the shadow; the slide transform doesn't count)
export async function fit() {
  await nextTick();
  if (!cardEl) return;
  const open = cardEl.querySelector<HTMLElement>('.menu:not([hidden])');
  return invoke('toast:size', cardEl.offsetHeight + 32 + (open ? open.offsetHeight + 6 : 0));
}
export const say = (text: string, error = false) => { hint.value = { text, error }; return fit(); };
export function showMsgs(list: Msg[], freshCount = 0) {
  msgs.value = list; fresh.value = freshCount; came.value += freshCount; sum.value = null; briefDone.value = false;
  scroll.value++; // the newest in view
}
// What the user asked in the card and waits for: one at a time, and the card stays meanwhile (the mouse may leave it).
// A card closed meanwhile, with the next one in this window, does not take the answer.
export async function request<T>(label: string, ask: () => Promise<T>, show: (r: T) => void) {
  if (waiting) return;
  const mine = key;
  waiting = true; clearTimeout(timer); busy.value = true; void say(t(label));
  try { const r = await ask(); if (key === mine) { show(r); await say(''); } }
  catch (e) { if (key === mine) void say(errorText(e), true); }
  finally { waiting = false; busy.value = false; if (key === mine && !hovered()) arm(); }
}
// the whole texts of the messages Teams cut, from the chat itself (the user clicked: the chat gets read)
export const whole = () => request('card.reading', () => invoke('draft:whole', n.value), r => showMsgs(r));
// "Ask": the field takes the keyboard (once) and holds the card, as the reply field does
export async function openAsk() {
  askOpen.value = true; await fit();
  await engage('ask-field');
}
// The field opens in the card. stay ("Reply"): it takes the keyboard and the card waits, however long the user types.
// After a quick reaction it only shows: the keyboard stays where the user is typing until they click into the field.
export async function openField(stay: boolean) {
  clearTimeout(timer);
  replyOpen.value = true;
  if (draft.variants.length && !field.value) field.value = nextVariant(); // already made: drafts mode
  await fit();
  if (stay) await engage('field'); else arm();
}
export function closeField() {
  replying = false; clearTimeout(idle);
  replyOpen.value = false; field.value = '';
  void fit(); arm();
}

// ---- what main sends ----
function onToast(v: ToastView) {
  clearTimeout(leaving);
  view.value = v;
  briefOk.value = !!v.reply?.brief; all.value = false; askOpen.value = false; askField.value = '';
  n.value = v.reply?.n ?? ''; key = v.reply?.n ?? v.stack?.key ?? null;
  showMsgs(v.reply?.msgs ?? v.stack?.msgs ?? []);
  hint.value = { text: v.hint || '', error: false }; // its height is the card's from the start
  draft.variants = v.reply?.variants ?? []; draft.next = 0; count(v.until); replying = false; keys = false; clearTimeout(idle);
  replyOpen.value = !!v.sample; menu.value = ''; field.value = ''; reacted.value = false; marks.value = v.reply?.marks ?? [];
  noAnswer.value = !!v.reply?.noAnswer; short = false;
  life = v.life; seenTo = 0; armedAt = Date.now(); // a mark before the first arm counts from now, not from 0 (gone at once)
  shown.value = false; going.value = false; // App.vue fits the window to it, slides it up and arms it
}
// The chat's next message, while its card is up: into the card, and the card stays on for it (not under the mouse or
// the reply field: those keep it anyway). The variants were for fewer messages: ✨ makes new ones.
function onMsgs(v: { n: string; msgs: Msg[]; marks: string[] }) {
  if (v.n !== key) return;
  clearTimeout(leaving); going.value = false; shown.value = true; // it was just going: it stays
  const reading = sum.value; // the brief or the answer the user is reading stays; "Show them all" has the new one
  showMsgs(v.msgs, 1); // one message at a time
  sum.value = reading;
  marks.value = v.marks;
  draft.variants = []; draft.next = 0;
  noAnswer.value = false; short = false; // the newer message is not sorted: the mark goes, the card's own life comes back
  if (life) lifeAtLeast(10_000); // one that came marked had 4 s: a message card's 10 s
  if (hovered()) void invoke('toast:hold'); // the app set its minute again: still being read
  void fit();
  if (!replying && !menu.value && !hovered()) arm();
}
// drafts mode: the variants the app was still making when the card came
function onVariants(v: { n: string; variants: string[]; error?: string }) {
  if (v.n !== n.value) return;
  draft.variants = v.variants; draft.next = 0;
  void say(v.error || t('toast.replyReady'), !!v.error);
  if (replyOpen.value && !field.value && draft.variants.length) field.value = nextVariant();
}
// "AI marks…": the verdict came while the card is up. It leaves 1.5 s after it, the grey mark seen (the user's ask, 2026-12-16:
// it came 2–5 s in and the card stood 7–8 s), or sooner if its own life ends sooner; held (the mouse, the field, a menu, a
// request) it gets 4 s once let go (arm). Reacted to, it keeps its own life (lifeNow).
// A question to the user (life 0) is not marked away.
function onMark(v: { n: string }) {
  if (v.n !== n.value || going.value) return;
  noAnswer.value = true;
  if (!life) return;
  short = true;
  if (replying || waiting || menu.value || hovered() || reacted.value) return;
  clearTimeout(timer);
  timer = setTimeout(leave, Math.max(0, Math.min(1500, life - (Date.now() - armedAt))));
}
// in the order they came, once the texts are in: a card's next messages never come before the card
const inOrder = <P>(fn: (payload: P) => void) => (payload: P) => void ready.then(() => fn(payload));
on('toast', inOrder(onToast));
on('toast:msgs', inOrder(onMsgs));
on('toast:variants', inOrder(onVariants));
on('toast:mark', inOrder(onMark));
on('toast:until', inOrder(count));
