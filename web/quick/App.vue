<script setup lang="ts">
// The quick view: the chats and one chat's latest messages, read-only, drawn as Teams draws them — its left rail, the chat
// list, the chat's header and messages, the compose box — so Teams taking over moves nothing (2026-12-18: «должно все
// выглядеть так же»; sizes and colours measured on the user's Teams). A click on a chat shows it and tells the loaded Teams to
// open it; a chat that cannot be read leaves the one shown, and Teams' target with it. Nothing else takes a click.
import { computed, nextTick, onMounted, ref } from 'vue';
import { invoke, on } from '../shared/bridge';
import { locale, t } from '../shared/i18n';
import type { QuickChat, QuickLook, QuickMsg } from '../../src/shared/quick';

const props = defineProps<{ chats: QuickChat[]; first: string; look?: QuickLook; band: number }>();
const open = ref(props.first), msgs = ref<QuickMsg[]>([]), box = ref<HTMLElement>();
const cur = computed(() => props.chats.find(c => c.id === open.value));
let asked = 0; // the latest click wins: an earlier chat's answer coming late is dropped
async function show(id: string, pick: boolean) {
  const n = ++asked, got = await invoke('quick:messages', id).catch(() => null);
  if (n !== asked || !got) return;
  open.value = id; msgs.value = got;
  if (pick) void invoke('quick:pick', id);
  await nextTick();
  box.value?.scrollTo(0, box.value.scrollHeight);
}
onMounted(() => { if (open.value) void show(open.value, false); });
on('quick:open', id => { if (id !== open.value) void show(id, false); }); // a card's chat, which Teams opens (src/quickView.ts openQuick)
// where the user stopped in the messages: the first one whose bubble is in sight and how far down it sits, as Teams' own
// place is read (src/teams.ts leftOff), for Teams to open the chat there; none at the newest
let spotTimer = 0;
function scrolled() {
  clearTimeout(spotTimer);
  spotTimer = window.setTimeout(() => {
    const b = box.value;
    if (!b) return;
    const top = b.getBoundingClientRect().top, bub = (m: Element) => m.querySelector('.bub')!.getBoundingClientRect().top;
    const m = b.scrollHeight - b.scrollTop - b.clientHeight < 50 ? undefined : [...b.querySelectorAll<HTMLElement>('.m[data-mid]')].find(e => bub(e) >= top);
    void invoke('quick:spot', open.value, m ? { mid: m.dataset.mid!, at: Math.round(bub(m) - top) } : null);
  }, 150);
}

// an avatar: the first letters of the first two words (of one word, its first two), picked by the name (a one-on-one chat
// and its person share it) from Teams' own: a light shade with its dark letters (the first three measured on the user's Teams)
const PALETTE = [['#e9ddd7', '#4d291c'], ['#fdefca', '#7c5e13'], ['#cfdae0', '#182e34'], ['#e5e0f4', '#3b2e7a'], ['#f6dbe7', '#6d1f45'],
  ['#d6efe6', '#0b5a3c'], ['#fbe0d2', '#7a3a1b'], ['#dce4f5', '#24396b']] as const;
const initials = (s: string) => { const [a = '', b] = s.match(/\p{L}+/gu) ?? []; return (b ? a.charAt(0) + b.charAt(0) : a.slice(0, 2)).toUpperCase(); };
const colour = (s: string) => { const [background, color] = PALETTE[Math.abs([...s].reduce((h, c) => (h * 31 + c.codePointAt(0)!) | 0, 0)) % PALETTE.length]!; return { background, color }; };
const two = (n: number) => String(n).padStart(2, '0');
const hm = (at: number) => { const d = new Date(at); return `${two(d.getHours())}:${two(d.getMinutes())}`; };
const dayOf = (at: number) => new Date(at).toDateString();
const dayLabel = (at: number) => {
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  return dayOf(at) === dayOf(Date.now()) ? t('quick.today') : dayOf(at) === yesterday.toDateString() ? t('quick.yesterday')
    : new Date(at).toLocaleDateString(locale(), { day: 'numeric', month: 'long' });
};
// as Teams groups them: one author's messages within 5 minutes on a day under one name and time, 2 px apart
const newDay = (i: number) => i === 0 || dayOf(msgs.value[i]!.at) !== dayOf(msgs.value[i - 1]!.at);
const starts = (i: number) => {
  const m = msgs.value[i]!, p = msgs.value[i - 1];
  return newDay(i) || !p || p.author !== m.author || p.mine !== m.mine || m.at - p.at > 5 * 60_000;
};
</script>

<template>
  <div class="body">
    <div class="band" :style="{ height: `${band}px` }"></div><!-- with the strip above: Teams' header's height, so nothing moves when Teams comes; none under Teams' header itself -->
    <div class="main">
      <!-- the user's own rail, as Teams drew it at its last load (quickView.ts keepLook); none yet: empty, its width -->
      <nav class="rail" :class="{ pic: !!look?.rail }" :style="{ width: `${look?.width || 68}px` }" aria-hidden="true"><img v-if="look?.rail" :src="look.rail" :style="{ width: `${look.width}px` }" alt=""></nav>
      <div class="list" :style="look?.list ? { width: `${look.list}px` } : undefined">
        <h1>{{ t('quick.title') }}</h1>
        <div class="sec"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5l3 3 3-3" /></svg>{{ t('quick.chats') }}</div>
        <div v-for="c in chats" :key="c.id" class="row" :class="{ sel: c.id === open, unread: c.unread }" role="button" tabindex="0" @click="c.id !== open && show(c.id, true)"
          @keydown.enter.space.prevent="c.id !== open && show(c.id, true)">
          <div class="av" :style="colour(c.title)">{{ initials(c.title) }}</div>
          <div class="t"><div class="n"><span>{{ c.title }}</span><time>{{ c.time }}</time></div><div class="p">{{ c.preview }}</div></div>
          <span v-if="c.mention" class="at">@</span>
        </div>
      </div>
      <div class="chat">
        <div class="head"><div v-if="cur" class="av" :style="colour(cur.title)">{{ initials(cur.title) }}</div><b>{{ cur?.title }}</b><span class="tab">{{ t('quick.title') }}</span></div>
        <!-- picture C (2026-12-18): as Teams' own bar under the chat's header, over the messages: nothing moves when it goes -->
        <div class="note" role="status"><svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.5" /><path d="M8 7.2v4M8 4.9v.1" /></svg>{{ t('quick.note') }}</div>
        <div ref="box" class="msgs" @scroll.passive="scrolled">
          <template v-for="(m, i) in msgs" :key="m.id">
            <div v-if="newDay(i)" class="day"><span>{{ dayLabel(m.at) }}</span></div>
            <div class="m" :class="{ mine: m.mine, first: starts(i) }" :data-mid="m.id">
              <div v-if="starts(i) && !m.mine" class="av" :style="colour(m.author)">{{ initials(m.author) }}</div>
              <div v-if="starts(i)" class="who"><span v-if="!m.mine">{{ m.author }}</span>{{ hm(m.at) }}</div>
              <div class="bub">
                <div v-if="m.quote !== undefined" class="q"><b v-if="m.replyTo">{{ m.replyTo }}</b><span>{{ m.quote }}</span></div>{{ m.text }}<div v-if="m.images" class="img">{{ t('quick.image') }}</div>
                <div v-for="(f, k) in m.files" :key="k" class="file">📎 {{ f }}</div>
              </div>
              <div v-if="m.reactions.length" class="reacts"><span v-for="r in m.reactions" :key="r.emoji" class="react">{{ r.emoji }} {{ r.count }}</span></div>
            </div>
          </template>
        </div>
        <div class="compose">{{ t('quick.loading') }}</div>
      </div>
    </div>
  </div>
</template>

<style>
/* The quick view (App.vue) as Teams draws its chats. Teams' own styles, read off its page (quickView.ts keepLook), come as
   inline variables on <html> (main.ts) and win; below, the defaults: sizes and dark colours measured on the user's Teams
   (2026-12-18, 100 % scale), the light ones Teams' light palette as best known. The page sits under Soroka's 32 px strip;
   its 16 px band makes the two Teams' 48 px header, so the rail, the list and the chat start where Teams' do. */
:root { --band: #ebebeb; --rail: #ebebeb; --rail-line: #e0e0e0; --list: #f5f5f5; --list-line: #e0e0e0; --chat: #fafafa; --head-line: #e0e0e0;
  --sel: #ffffff; --hover: #f0f0f0; --bub: #ffffff; --mine: #e8ebfa; --compose: #ffffff; --compose-line: #d1d1d1; --fg: #242424; --muted: #616161;
  --accent: #5b5fc7; --tab: #5b5fc7; --at: #c4314b; --quote: rgba(0, 0, 0, .04); }
@media (prefers-color-scheme: dark) { :root { --band: #1f1f1f; --rail: #0a0a0a; --rail-line: #222222; --list: #1a1a1a; --list-line: #313131; --chat: #1f1f1f;
  --head-line: #0a0a0a; --sel: #242424; --hover: #2a2a2a; --bub: #292929; --mine: #2b2b40; --compose: #292929; --compose-line: #3d3d3d; --fg: #ffffff;
  --muted: #adadad; --accent: #7f85f5; --tab: #7579eb; --at: #e37d80; --quote: rgba(0, 0, 0, .15); } }
/* Teams has the chat, up under the clear view (quickView.ts closeQuick): the page blurs out into it in 250 ms, Fluent 2's
   curveEasyEase; the blur keeps the two layouts' texts from reading over each other. A click now would pick nothing. */
html { transition: opacity .25s cubic-bezier(.33, 0, .67, 1), filter .25s cubic-bezier(.33, 0, .67, 1); }
html.going { opacity: 0; filter: blur(8px); pointer-events: none; }
* { box-sizing: border-box; }
html, body { height: 100%; }
/* the background on .body, not on body: body's is the canvas', which no fade of <html> takes away */
body { margin: 0; overflow: hidden; color: var(--fg); font: 14px/20px var(--font, "Segoe UI", system-ui, sans-serif); user-select: none; }
.body { height: 100%; display: flex; flex-direction: column; background: var(--chat); }
.band { height: 16px; flex: none; background: var(--band); }
.main { flex: 1; display: flex; min-height: 0; will-change: transform; } /* its own layer: grey antialiasing, as Teams' text has (no colour fringes) */
.av { width: 32px; height: 32px; border-radius: 50%; flex: none; display: grid; place-items: center; font-size: 12px; font-weight: 600; } /* its colours: App.vue colour() */
/* the left rail: the user's own as a picture (its edge in it), else empty at its width */
.rail { flex: none; background: var(--rail); border-right: 1px solid var(--rail-line); overflow: hidden; }
.rail.pic { border-right: 0; }
.rail img { display: block; }
/* the chat list */
.list { width: 320px; flex: none; background: var(--list); border-right: 1px solid var(--list-line); overflow-y: auto; }
.list h1 { margin: 0; height: 60px; display: flex; align-items: center; padding-left: 32px; font-size: 18px; line-height: 24px; font-weight: 700; }
.sec { display: flex; align-items: center; gap: 4px; height: 28px; padding-left: 20px; color: var(--muted); }
.sec svg { width: 12px; height: 12px; fill: none; stroke: currentColor; stroke-width: 1.3; stroke-linecap: round; stroke-linejoin: round; }
.row { display: flex; gap: 12px; height: 52px; margin: 0 16px; padding: 0 12px 0 16px; align-items: center; border-radius: 4px; cursor: pointer; color: var(--row-fg, var(--muted)); }
.row:hover { background: var(--hover); }
.row.sel { background: var(--sel); cursor: default; color: var(--fg); }
.row .av { width: 36px; height: 36px; font-size: 13px; }
.row .t { flex: 1; min-width: 0; }
.row .n { display: flex; justify-content: space-between; gap: 8px; }
.row .n span:first-child { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-size: var(--row-size, 14px); }
.row .n time { font-size: 12px; flex: none; }
.row .p { font-size: 12px; line-height: 16px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.row.unread { color: var(--fg); }
.row.unread .n span:first-child, .row.unread .p, .row.sel .p { font-weight: 600; } /* the open chat's line too, as Teams */
.at { color: var(--at); font-weight: 700; flex: none; }
/* the chat */
.chat { flex: 1; display: flex; flex-direction: column; min-width: 0; position: relative; }
/* «Teams is still loading — view only» as Teams' own bar for a notice, under the chat's header, over the messages */
.note { position: absolute; z-index: 1; top: 69px; left: 20px; right: 20px; display: flex; align-items: center; gap: 8px; min-height: 32px; padding: 6px 12px;
  border-radius: 4px; background: var(--mine); box-shadow: 0 2px 4px rgba(0, 0, 0, .14); font-weight: 600; }
.note svg { width: 16px; height: 16px; flex: none; fill: none; stroke: var(--accent); stroke-width: 1.5; stroke-linecap: round; }
.head { height: 61px; flex: none; display: flex; align-items: center; gap: 12px; padding: 0 20px; border-bottom: 1px solid var(--head-line); }
.head b { font-size: 18px; line-height: 24px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.head .tab { position: relative; align-self: stretch; display: flex; align-items: center; flex: none; font-weight: 600; margin-left: -1px; }
.head .tab::after { content: ''; position: absolute; left: 0; right: 0; bottom: 2px; height: 3px; border-radius: 2px; background: var(--tab); }
/* at the bottom like Teams, scrollable to the top: margin-top:auto (flex-end puts what overflows out of reach) */
.msgs { flex: 1; overflow-y: auto; padding: 16px 72px; display: flex; flex-direction: column; gap: 2px; container-type: inline-size; }
.msgs > * { flex: none; }
.msgs > :first-child { margin-top: auto; }
.day { display: flex; align-items: center; gap: 12px; margin: 16px 0 4px; color: var(--muted); font-size: 12px; }
.day::before, .day::after { content: ''; flex: 1; border-top: 1px solid var(--list-line); }
.m { position: relative; display: flex; flex-direction: column; align-items: flex-start; }
.m.first { margin-top: 14px; }
.m.mine { align-self: flex-end; align-items: flex-end; }
.m .av { position: absolute; left: -40px; top: 19px; }
.who { font-size: var(--label-size, 12px); line-height: 16px; color: var(--label-fg, var(--muted)); margin-bottom: 3px; }
.who span { margin-right: 8px; }
.bub { background: var(--bub); padding: var(--bub-pad, 8px 16px); border-radius: var(--bub-radius, 6px); max-width: var(--bub-max, 80cqw); white-space: pre-wrap; overflow-wrap: anywhere; user-select: text;
  color: var(--msg-fg, var(--fg)); font-size: var(--msg-size, 14px); line-height: var(--msg-line, 20px); font-weight: var(--msg-weight, 400); }
.img, .file { font-weight: 400; }
/* the width each side wraps at by Teams' rules (quickView.ts READ: the user's calc(100% - 140px)), else 80% of the column */
.m.mine .bub { background: var(--mine); max-width: var(--mine-max, 80cqw); }
.q { position: relative; display: flex; flex-direction: column; width: fit-content; max-width: 100%; border: 1px solid var(--compose-line); border-radius: 4px;
  background: var(--quote); padding: 7px 12px 8px 16px; margin: 3px 0 5px; white-space: normal; }
/* a quote as Teams frames it (recorded 2026-12-18): as wide as its lines, a bar inside its left edge, the author small and dim, the words bold */
.q::before { content: ''; position: absolute; left: 3px; top: 3px; bottom: 3px; width: 2px; border-radius: 1px; background: var(--muted); opacity: .6; }
.q b { font-size: 12px; line-height: 16px; color: var(--muted); font-weight: 400; }
.q span { font-weight: 600; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.reacts { display: flex; gap: 4px; margin-top: -6px; padding: 0 8px; position: relative; }
.react { padding: 0 6px; border-radius: 10px; background: var(--bub); border: 1px solid var(--compose-line); font-size: 12px; line-height: 18px; }
.img { margin-top: 6px; padding: 10px 12px; border: 1px dashed var(--compose-line); border-radius: 4px; color: var(--muted); font-size: 12px; }
.file { margin-top: 4px; color: var(--muted); font-size: 12px; }
.compose { flex: none; height: 44px; margin: 0 72px 25px; padding: 0 13px; display: flex; align-items: center; border: 1px solid var(--compose-line); border-radius: var(--compose-radius, 4px);
  background: var(--compose); color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
</style>
