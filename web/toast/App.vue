<script setup lang="ts">
// A card in the corner above the clock: slides up, lives a few seconds, stays while the mouse is on it. The window is
// transparent and grows upward for a menu, so the card sits at the bottom of the page and tells main its height
// (toast:size); main puts the window in the corner and shows it, then the card slides up. The card itself opens the chat.
import { onMounted, ref, watch } from 'vue';
import { t } from '../shared/i18n';
import Messages from './Messages.vue';
import Reply from './Reply.vue';
import Sending from '../shared/Sending.vue';
import { act, arm, attach, away, enter, first, fit, going, hint, leave, left, n, noAnswer, say, sending, shown, view } from './card';

const card = ref<HTMLElement>();
onMounted(() => attach(card.value!));
// every card is one as new: the window is fitted to it, then it slides up and its life starts
watch(view, async v => {
  if (!v) return;
  await fit();
  requestAnimationFrame(() => { shown.value = true; });
  arm();
}, { immediate: true });

// The guide's example (sample): every button but ✕ says what it does on a real card instead of doing it — no AI, nothing sent,
// no chat opened. Capture phase: before the buttons' own handlers and the card's "open the chat".
function explain(e: MouseEvent) {
  const target = e.target as HTMLElement, b = target.closest('button');
  if (!view.value?.sample || b?.id === 'close' || target.matches('input')) return; // typing in the field is fine: Enter is caught below
  e.stopPropagation(); e.preventDefault();
  const what = b?.id || (b?.dataset.react ? 'react' : '');
  const key = `guide.sample.${what}`;
  void say(t(key) === key ? t('guide.sample.other') : t(key));
}
function explainEnter(e: KeyboardEvent) {
  if (view.value?.sample && e.key === 'Enter' && (e.target as HTMLElement).matches('#field, #ask-field')) { e.stopPropagation(); e.preventDefault(); void say(t('guide.sample.send')); }
}
</script>

<template>
  <div id="card" ref="card" :class="['card', { shown, leaving: going }]" @click.capture="explain" @keydown.capture="explainEnter" @click="act(-1, first)" @mouseenter="enter"
    @mouseleave="away">
    <div :inert="sending">
      <!-- the magpie, small, before the title: the card is Soroka's -->
      <div class="top"><img id="icon" alt="" :src="view?.icon"><div id="title" :class="['title', view?.tone]">{{ view?.title.replace('{left}', left) }}</div><span id="mark" class="mark" :hidden="!noAnswer">{{ t('card.noAnswer') }}</span></div>
      <Messages />
      <div id="hint" :class="['hint', { error: hint.error }]">{{ hint.text }}</div>
    </div>
    <button id="close" class="close" :title="view?.closeLabel" @click.stop="leave()">✕</button>
    <!-- a message card puts them in its "⋯" menu -->
    <div class="rest" :inert="sending"><div id="actions" class="actions"><button v-for="(a, i) in n ? [] : view?.actions" :key="i" @click.stop="act(i)">{{ a }}</button></div>
    <Reply /></div>
    <Sending v-if="sending" @click.stop />
  </div>
</template>

<style>
/* A card in the corner above the clock: slides up, lives a few seconds, stays while the mouse is on it.
   The window grows upward for the "⋯" menu, so the card sits at the bottom of the page. */
:root { color-scheme: light dark; --card: #ffffff; --fg: #1d1d1b; --muted: #616161; --line: rgba(0,0,0,.08); --accent: #5b5fc7; --on-accent: #ffffff; --error: #c4314b; --btn: rgba(0,0,0,.05); --btn-hover: rgba(0,0,0,.1); --field: #f5f5f5; --menu: #ffffff;
  --p1: #0f7b6c; --p2: #a15c00; }
@media (prefers-color-scheme: dark) { :root { --card: #2b2b2b; --fg: #f3f3f3; --muted: #b3b3b3; --line: rgba(255,255,255,.08); --accent: #9ea2ff; --on-accent: #16171d; --error: #ff8a9e; --btn: rgba(255,255,255,.07); --btn-hover: rgba(255,255,255,.13); --field: #1f1f1f; --menu: #323232;
  --p1: #6fd3c2; --p2: #f2b56b; } }
html, body { margin: 0; height: 100%; background: transparent; overflow: hidden; font: 14px/1.4 "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif; color: var(--fg); }
body { display: flex; flex-direction: column; justify-content: flex-end; }
[hidden] { display: none !important; }
/* the margin is the shadow’s reach: wider, it is cut at the window’s edge, a hard line on a light screen */
.card { margin: 12px 16px 20px; padding: 12px 14px; display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 0 12px; align-items: start; position: relative;
  background: var(--card); border: 1px solid var(--line); border-radius: 8px; box-shadow: 0 4px 16px rgba(0,0,0,.18), 0 1px 3px rgba(0,0,0,.1); cursor: pointer;
  opacity: 0; transform: translateY(110%); transition: opacity .38s cubic-bezier(.215,.61,.355,1), transform .38s cubic-bezier(.215,.61,.355,1); }
.card.shown { opacity: 1; transform: none; }
.card.leaving { transition-duration: .22s; transition-timing-function: cubic-bezier(.55,.055,.675,.19); }
.top { display: flex; align-items: center; gap: 6px; } /* the magpie, small, before the title: the card is Soroka's */
.top img { width: 16px; height: 16px; flex: none; }
.mark { margin-left: auto; flex: none; color: var(--muted); background: var(--btn); font-size: 11px; border-radius: 8px; padding: 0 7px; } /* "AI marks…": grey, at the end of the title row */
.mark[hidden] { display: none; }
.title { font-weight: 600; font-variant-numeric: tabular-nums; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
.title.accent { color: var(--accent); } .title.error { color: var(--error); }
.message { display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; }
/* a whole text (a letter, one to confirm): all of it, lines kept, scrolling past 260 px */
.message.full { display: block; -webkit-line-clamp: unset; white-space: pre-wrap; max-height: 260px; overflow-y: auto; scrollbar-width: thin; }
.message.asks { cursor: default; }
.sub { color: var(--muted); font-size: 12px; }
.sub:empty { display: none; }
/* a chat's messages as they came: one person's in a row as one run, the author over it in a group, the time under it */
/* the last 3 by default ("↑ N earlier" above them); all of them scroll, past 260 px, with a thin bar */
.talk { display: grid; gap: 5px; margin-top: 4px; max-height: 260px; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin; scrollbar-color: var(--btn-hover) transparent; }
.talk .link { justify-self: start; }
.run { display: grid; gap: 2px; justify-items: start; min-width: 0; }
.run .who { font-size: 12px; font-weight: 600; color: var(--accent); }
.run .who.p1 { color: var(--p1); } .run .who.p2 { color: var(--p2); }
.bubble { background: var(--btn); border-radius: 10px 10px 10px 3px; padding: 3px 9px; font-size: 13px; line-height: 1.35; max-width: 100%; box-sizing: border-box; overflow-wrap: anywhere; }
.run .bubble:not(:last-of-type) { border-radius: 10px; }
.bubble.me { box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--accent) 55%, transparent); } /* the one that mentions the user */
.run time { color: var(--muted); font-size: 11px; }
.bubble.cut { cursor: pointer; } .bubble.cut:hover { background: var(--btn-hover); } /* Teams cut it: a click brings the whole text */
/* "In brief": the AI's few lines in place of the messages */
.sum { margin-top: 4px; background: var(--btn); border-radius: 6px; padding: 8px 10px; display: grid; gap: 4px; justify-items: start; overflow-wrap: anywhere; cursor: default; }
.sum .head { color: var(--muted); font-size: 12px; }
.link { background: transparent; color: var(--muted); font-size: 12px; padding: 0; }
.link:hover { color: var(--fg); text-decoration: underline; }
.subline { display: flex; gap: 8px; align-items: baseline; }
.link.brief { color: var(--accent); } /* next to "N messages": the row below has no room for it */
.subline .link::before { content: '·'; display: inline-block; margin-right: 8px; color: var(--muted); } /* "3 messages · Ask" */
@media (prefers-reduced-motion: no-preference) { .bubble.fresh { animation: fresh 1.4s ease-out; } }
@keyframes fresh { from { background: color-mix(in srgb, var(--accent) 26%, transparent); } }
.hint { color: var(--muted); font-size: 12px; margin-top: 4px; }
.hint.error { color: var(--error); }
.hint:empty, .actions:empty { display: none; }
.rest { display: contents; } /* the card's own rows, locked together */
.actions { grid-column: 1 / 3; display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
button { font: inherit; font-size: 13px; border: 0; border-radius: 6px; color: var(--fg); cursor: pointer; }
.actions button, .main, .more > button { padding: 4px 10px; background: var(--btn); }
.actions button:first-child, .main { background: var(--accent); color: var(--on-accent); }
.actions button:hover, .more > button:hover { background: var(--btn-hover); }
.actions button:first-child:hover, .main:hover { filter: brightness(1.1); background: var(--accent); }
button:disabled { opacity: .6; cursor: default; }
button:focus-visible, input:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.close { background: transparent; color: var(--muted); font-size: 16px; line-height: 1; padding: 0 2px; margin: -4px -6px 0 0; }
.close { position: relative; z-index: 2; } /* over a message going out: that may take long, and the card is over the user's work */
.close:hover { color: var(--fg); }
.card:has(.menu:not([hidden])) .close { visibility: hidden; } /* an open menu over a short card left half of ✕ by its edge (2026-12-16) */
/* a message card: "Reply", Teams' three quick reactions and "⋯" in one row; "Reply" opens the field above it */
.row { grid-column: 1 / 3; display: flex; gap: 4px; margin-top: 10px; align-items: center; white-space: nowrap; position: relative; } /* a squeezed button keeps one line */
.row .main { margin-right: 6px; }
.emoji { background: transparent; font-size: 16px; padding: 3px 5px; line-height: 0; }
/* Teams' own pictures of its quick reactions, as in its hover bar: its strip of animation frames, cut to the first 20 px one.
   On hover the icon grows and the strip plays at 24 frames a second, 5 times over, then rests on the first frame, as in Teams. */
.emoji span { display: inline-block; width: 20px; height: 20px; overflow: hidden; }
.emoji img { display: block; width: 20px; height: auto; }
.emoji:hover span { transform: scale(1.2); }
@media (prefers-reduced-motion: no-preference) { .emoji:hover img { animation: frames calc(var(--frames) * 1s / 24) steps(var(--frames)) 5; } }
@keyframes frames { to { transform: translateY(-100%); } }
.emoji:hover { background: var(--btn-hover); }
.more { margin-left: auto; position: relative; }
.menu { position: absolute; right: 0; bottom: calc(100% + 6px); display: grid; min-width: 210px; padding: 4px; z-index: 1;
  background: var(--menu); border: 1px solid var(--line); border-radius: 8px; box-shadow: 0 6px 18px rgba(0,0,0,.25); }
.menu button { background: transparent; text-align: left; padding: 6px 10px; white-space: nowrap; }
.menu button:hover { background: var(--btn-hover); }
/* "↗" (the agent; its name in the tooltip) and its ▾ for another period; it stands out when the messages carry ray-ids, stack traces, issue keys, file names */
/* its menu at the row's right end, as "⋯"'s: from the button it ran out of the 392 px window (2026-12-16) */
.pick { display: flex; gap: 1px; }
.pick > button { padding: 4px 8px; background: var(--btn); border-radius: 6px 0 0 6px; }
.pick > button + button { padding: 4px 5px; border-radius: 0 6px 6px 0; }
.pick > button:hover { background: var(--btn-hover); }
.pick > .hot { color: var(--accent); box-shadow: inset 0 0 0 1px var(--accent); }
.reply { grid-column: 1 / 3; display: flex; gap: 6px; margin-top: 10px; cursor: default; }
.reply input { flex: 1; min-width: 0; font: inherit; font-size: 13px; padding: 5px 10px; border: 1px solid var(--accent); border-radius: 6px; background: var(--field); color: var(--fg); }
/* quick replies under the field: a click puts one into it */
.quick { grid-column: 1 / 3; display: flex; flex-wrap: wrap; gap: 4px; margin-top: 6px; cursor: default; }
.quick button { font-size: 12px; padding: 2px 9px; border-radius: 10px; background: var(--btn); }
.quick button:hover { background: var(--btn-hover); }
.tool { width: 30px; background: var(--btn); font-size: 14px; }
.tool:hover { background: var(--btn-hover); }
.send { width: 32px; background: var(--accent); color: var(--on-accent); }
/* the AI writing: the button turns into a spinning ring */
.spin { color: transparent; position: relative; }
.spin::after { content: ''; position: absolute; inset: 0; margin: auto; width: 12px; height: 12px; border-radius: 50%; box-sizing: border-box;
  border: 2px solid color-mix(in srgb, var(--accent) 25%, transparent); border-top-color: var(--accent); animation: spin .8s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .spin::after { animation-duration: 3s; } }
</style>
