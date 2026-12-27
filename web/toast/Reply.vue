<script setup lang="ts">
// A message card's reply: "Reply", Teams' three quick reactions and the menus in one row; "Reply" opens the field above it
// (✨ the AI's variant, ➤ send), the quick replies under the field put theirs into it.
import { nextTick, ref } from 'vue';
import { errorText, invoke } from '../shared/bridge';
import { t } from '../shared/i18n';
import Menus from './Menus.vue';
import { aiSpin, busy, closeField, draft, engage, field, fit, focus, leave, lifeAtLeast, menu, n, nextVariant, openField, reacted, replyOpen, say, sending, touch, typing,
  view } from './card';

// Teams' own pictures of its quick reactions by their ids, as in its hover bar; offline, the font's glyph
const CDN = 'https://teams.public.onecdn.static.microsoft/evergreen-assets/personal-expressions/v2/assets/emoticons';
const REACTIONS = [{ id: 'yes', glyph: '👍' }, { id: 'heart', glyph: '❤️' }, { id: 'laugh', glyph: '😆' }];
const offline = ref<Record<string, boolean>>({});
const frames = (e: Event) => { const img = e.target as HTMLImageElement; img.style.setProperty('--frames', String(img.naturalHeight / img.naturalWidth)); }; // square frames, one under another

// ✨: the AI's variant into the field, to edit before sending; again: the next one. Text of the user's own in the field is what
// the reply must say: the AI writes the variants after it.
async function suggest() {
  void engage('field');
  const typed = field.value.trim(), hint = typed && !draft.variants.includes(typed) ? typed : '';
  if (!draft.variants.length || hint) {
    busy.value = true; aiSpin.value = true; void say(t('card.thinking'));
    try {
      const d = await invoke('draft:suggest', n.value, hint);
      draft.variants = d.variants; draft.next = 0;
      void say(d.error || '', !!d.error);
    } catch (e) { void say(errorText(e), true); }
    finally { busy.value = false; aiSpin.value = false; }
  }
  if (draft.variants.length) field.value = nextVariant();
  focus('field');
}
async function send() { // once: a second Enter while it goes out does nothing
  const text = field.value.trim();
  if (sending.value || busy.value) return;
  if (!text) return focus('field');
  sending.value = true; menu.value = ''; typing(); void fit(); // no open menu over the locked card; it stays till the message has gone
  try { await invoke('draft:send', n.value, text, false); leave(); }
  catch (e) { sending.value = false; void say(errorText(e), true); await nextTick(); focus('field'); } // the lock took the focus
}
function key(e: KeyboardEvent) {
  if (e.key === 'Enter') void send();
  if (e.key === 'Escape') closeField();
}
function pick(q: string) { field.value = q; void engage('field'); }
// Teams' quick reactions, on the other side's latest message. The card stays with the reply field open, in case there
// is something to say too; it goes on its own if the user does not start typing.
async function react(r: { id: string; glyph: string }) {
  busy.value = true;
  try {
    await invoke('react:pick', n.value, r.id, 1, true); // true: no second card saying it
    busy.value = false;
    reacted.value = true; // a second click would take it off in Teams
    lifeAtLeast(10_000);
    void say(t('card.reacted', { emoji: r.glyph }));
    void openField(false);
  } catch (e) { busy.value = false; void say(errorText(e), true); }
}
</script>

<template>
  <!-- clicks in the field are not "open the chat" -->
  <div id="reply" class="reply" :hidden="!replyOpen" @click.stop>
    <input id="field" v-model="field" :placeholder="t('card.field')" @pointerdown="touch" @input="typing" @keydown="key">
    <button id="ai" :class="['tool', { spin: aiSpin }]" :title="t('card.ai')" :hidden="!view?.reply?.ai" :disabled="busy" @click.stop="suggest">✨</button>
    <button id="send" class="send" :title="t('card.send')" :disabled="busy" @click.stop="send">➤</button>
  </div>
  <!-- under the open field (the sample card's stays without them) -->
  <div id="quick" class="quick" :hidden="!replyOpen || view?.sample || !view?.reply?.quick.length" @click.stop><button v-for="(q, i) in view?.reply?.quick" :key="i"
    @click.stop="pick(q)">{{ q }}</button></div>
  <div id="row" class="row" :hidden="!n">
    <button id="open" class="main" :hidden="replyOpen" :disabled="busy" @click.stop="openField(true)">{{ t('act.reply') }}</button>
    <button v-for="r in REACTIONS" :key="r.id" class="emoji" :data-react="r.id" :hidden="reacted" :disabled="busy" @click.stop="react(r)">
      <span v-if="!offline[r.id]"><img :alt="r.glyph" @error="offline[r.id] = true" @load="frames" :src="`${CDN}/${r.id}/default/30_anim_f.png`"></span>
      <template v-else>{{ r.glyph }}</template>
    </button>
    <Menus />
  </div>
</template>
