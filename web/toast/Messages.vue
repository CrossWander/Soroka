<script setup lang="ts">
// The card's messages: a chat's as they came (one person's in a row as one run, the author over it in a group, the time
// under it), or the plain text; «In brief» and «Ask» with the AI's lines in place of them. Texts come from Teams and the AI:
// text only.
import { computed, nextTick, ref, watch } from 'vue';
import { invoke } from '../shared/bridge';
import { plural, t } from '../shared/i18n';
import type { Msg } from '../../src/shared/drafts';
import { act, all, askable, askField, askOpen, briefDone, briefOk, busy, came, cut, fit, first, focus, fresh, leave, many, msgs, n, openAsk, request, scroll, seen, showMsgs,
  stillHere, sum, typing, view, whole } from './card';

const talk = ref<HTMLElement>();
const people = computed(() => [...new Set(msgs.value.map(m => m.who).filter(Boolean))]); // the colours by who wrote first, earlier ones too
const runs = computed(() => {
  const out: { who?: string; items: { m: Msg; i: number }[] }[] = [];
  msgs.value.forEach((m, i) => {
    if (i < first.value) return;
    const r = out.at(-1);
    if (r && r.who === m.who) r.items.push({ m, i }); else out.push({ who: m.who, items: [{ m, i }] });
  });
  return out;
});
const colour = (who: string) => { const i = people.value.indexOf(who); return `who${i % 3 ? ` p${i % 3}` : ''}`; };
const readFirst = computed(() => (msgs.value.some(cut) ? t('card.briefRead') : '')); // the cut ones are read whole first
// From 4 messages "In brief" offers the AI's few lines instead (briefOk: not for a chat kept from the AI)
const briefable = computed(() => briefOk.value && msgs.value.length >= 4 && !briefDone.value);
const cutHere = (m: Msg) => cut(m) && !!n.value; // a channel's card has no chat to read
watch(scroll, () => { if (talk.value) talk.value.scrollTop = talk.value.scrollHeight; }, { flush: 'post' });

async function older() {
  all.value = true; showMsgs(msgs.value);
  await nextTick();
  talk.value!.scrollTop = 0;
  void fit();
}
function showAll() { all.value = true; showMsgs(msgs.value); void fit(); }
const brief = () => request('card.briefing', () => invoke('draft:brief', n.value), r => {
  showMsgs(r.msgs); // whole now, for "Show them all"
  sum.value = { head: t('card.briefHead', { count: plural(r.msgs.length) }), text: r.text };
  briefDone.value = true;
});
// "Ask": a question about the card's messages, answered in it; "Carry on in Summary" takes question and answer there
function ask() {
  const q = askField.value.trim();
  if (!q) return focus('ask-field');
  void request('card.asking', () => invoke('draft:ask', n.value, q), r => {
    showMsgs(r.msgs);
    sum.value = { head: t('card.answerHead'), text: r.text, talk: { q, a: r.text } };
    askField.value = '';
    stillHere(); // two minutes to read it
  });
}
function carryOn() { // the talk goes on there
  if (!sum.value?.talk) return;
  void invoke('draft:continue', n.value, sum.value.talk);
  leave();
}
</script>

<template>
  <div id="subline" class="subline" :hidden="msgs.length < 2 && !askable"><span id="sub" class="sub">{{ msgs.length > 1 ? plural(msgs.length) : '' }}</span><button
    id="brief" class="link brief" :hidden="!briefable" :title="readFirst" :disabled="busy" @click.stop="brief">{{ t('card.brief') }}</button><button
    id="ask-open" class="link brief" :hidden="!askable || askOpen" :title="readFirst" @click.stop="openAsk">{{ t('card.ask') }}</button></div>
  <!-- the text to confirm (whole, the card waiting for an answer): reading it is none -->
  <div id="message" :class="['message', { full: view?.full, asks: view?.full && !view.life }]" :hidden="many" @scroll="seen($event.target as HTMLElement)" @click="view?.full && !view.life && $event.stopPropagation()">{{ view?.message || '' }}</div>
  <div id="talk" ref="talk" class="talk" :hidden="!many || !!sum">
    <button v-if="first" class="link" @click.stop="older">{{ t('card.older', { count: plural(first) }) }}</button>
    <div v-for="(r, k) in runs" :key="k" class="run">
      <span v-if="r.who" :class="colour(r.who)">{{ r.who }}</span>
      <!-- a cut one: a click brings the whole text; another: the chat at this message -->
      <div v-for="{ m, i } in r.items" :key="came - msgs.length + i" :class="['bubble', { me: m.me, cut: cutHere(m), fresh: i >= msgs.length - fresh }]" :title="cutHere(m) ? t('card.whole') : undefined"
        @click.stop="cutHere(m) ? whole() : act(-1, i)">{{ m.text }}</div>
      <time>{{ r.items.at(-1)!.m.time }}</time>
    </div>
  </div>
  <!-- clicks in the field are not "open the chat" -->
  <div id="askbox" class="reply" :hidden="!askOpen" @click.stop><input id="ask-field" v-model="askField" maxlength="500" :placeholder="t('card.askPh')" @input="typing"
    @keydown.enter="ask"><button id="ask-send" class="send" :title="t('card.send')" :disabled="busy" @click.stop="ask">➤</button></div>
  <!-- reading it is not "open the chat" -->
  <div id="sum" class="sum" :hidden="!sum" @click.stop><div id="sum-head" class="head">{{ sum?.head }}</div><div id="sum-text">{{ sum?.text }}</div><button
    id="show-all" class="link" @click.stop="showAll">{{ t('card.showAll') }}</button><button id="continue" class="link brief" :hidden="!sum?.talk" @click.stop="carryOn">{{
    t('card.continue') }}</button></div>
</template>
