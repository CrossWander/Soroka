// electron test/ui/summary.mts [page.html]: the panel's «Summary» tab against a stand-in of the app (lib.mts), the built page
// by default. The chat is the page's first <select>, the period its second; everything else by its visible text.
import { run } from './lib.mts';
import fixture from './fixture.json' with { type: 'json' };

run('dist/ui/summary/index.html', `!!document.querySelector('[role="tablist"]') && document.querySelector('select')?.options.length > 3`, ({ T, sleep, js, load, click, called, emit, typeIn, check }) => {
// on screen, visibility too: «Stop» shares its button with «Summarize» and is hidden by visibility
const seen = (text: string) => js(`[...document.querySelectorAll('body *')].some(e => [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim() === ${JSON.stringify(text)})
  && e.checkVisibility({ visibilityProperty: true }))`);
const has = (text: string) => js(`document.body.innerText.includes(${JSON.stringify(text)})`);
const chat = () => js(`document.querySelector('select').value`);
const pick = (id: string) => js(`(s => { s.value = ${JSON.stringify(id)}; s.dispatchEvent(new Event('change')); })(document.querySelector('select'))`);
const PIC = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>')}`;
// the picture on screen and loaded: a picture the page's CSP blocks is there, with no size
const loaded = (sel: string) => `(i => !!i && i.checkVisibility() && i.complete && i.naturalWidth > 0)(document.querySelector(${JSON.stringify(sel)}))`;
const ask = `input[placeholder="${T('summary.askPh')}"]`;
// a summary with its points' messages: one of today, one of the user's own of another day
const at = (d: Date) => String(d.getTime()), TODAY = new Date().toLocaleDateString('uk-UA', { day: '2-digit', month: '2-digit' });
const CHANNELS = [{ id: '19:ch@thread.tacv2', title: 'Команда · Загальний', type: 'channel' }, { id: '19:old@thread.skype', title: 'Команда · Архів', type: 'channel' }], CH = CHANNELS[0].id;
const WITH = [...fixture.chats, ...CHANNELS];
const asker = (days: number) => at(new Date(new Date().setHours(10, 5, 0, 0) - days * 86_400_000)), dayAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toLocaleDateString('uk-UA', { day: '2-digit', month: '2-digit' });
const POSTS = { text: 'Відкриті питання\n• Хто оновлює інструкцію?\n• Коли сканери?', count: 63, from: '19.12', posts: { read: 14, of: 14, cut: 0 }, refs: [
  { at: 41, chat: CH, mid: asker(22), who: 'Ірина Зразок', post: asker(22), wait: 22 }, { at: 57, chat: CH, mid: asker(1), who: 'Марко Тест', post: asker(1), wait: 1 }] };
const statusLine = () => js(`document.getElementById('status').textContent`);
const periods = () => js(`[...document.querySelectorAll('#period option')].map(o => o.value).join()`);
const SOURCED = { text: 'Головне\n• Каса стоїть.\n• Гляну ввечері', count: 2, from: '03.12', refs: [
  { at: 22, chat: 'c1', mid: at(new Date(new Date().setHours(14, 32, 0, 0))), who: 'Приклад Олена Іванівна' }, { at: 38, chat: 'c1', mid: at(new Date(new Date().setHours(16, 20, 0, 0) - 22 * 86_400_000)), who: '' }] };

// the fixture's decisions, the last one of yesterday: a year in a link would come with half a year's age
const LATE = new Date().setHours(10, 0, 0, 0) - 86_400_000 - Math.max(...fixture.decisions.map(d => d.at));
const DECISIONS = fixture.decisions.map(d => ({ ...d, at: d.at + LATE, refs: d.refs.map((r): typeof r & { post?: string } => ({ ...r, mid: String(Number(r.mid) + LATE) })) })), [A, B, C, D] = DECISIONS;
const whenOf = (d: typeof A) => new Date(Number(d.refs[0].mid)).toLocaleString('uk-UA', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const openDecisions = async (over: Record<string, unknown> = {}) => { await load(undefined, { answers: { 'decisions:get': DECISIONS }, ...over }); await pick('='); await sleep(300); };
const decided = () => js(`[...document.querySelectorAll('#out .dec')].map(e => [e.querySelector('.t').textContent, ...[...e.querySelectorAll('.was s')].map(s => s.textContent)])`);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

return {
  async decisions() { // the decisions of the summaries: no period, no AI's buttons, no run
    await openDecisions();
    const items = await decided();
    check('decisions: the newest first, what it replaced struck through under it', same(items, [[C.text], [B.text, A.text], [D.text]]), JSON.stringify(items));
    check('decisions: how many, from how many chats', (await statusLine()) === '3 рішення із 2 чатів і каналів', await statusLine());
    const ai = await Promise.all(['go', 'plain', 'handoff', 'agent', 'ask', 'stop'].map(k => seen(T(`summary.${k}`))));
    check('decisions: no period, no question, no AI', ai.every(x => !x) && !(await js(`document.querySelector('#period').checkVisibility()`)) && !(await js(`!!document.querySelector(${JSON.stringify(ask)})`)) && !(await called('summary:run')).length, JSON.stringify(ai));
    await js(`document.querySelectorAll('#out .dec')[0].querySelector('.src').click()`);
    await js(`document.querySelectorAll('#out .dec')[1].querySelector('.was .src').click()`);
    const opened = await called('summary:open');
    check('decisions: a link opens its message, a channel\'s its post', same(opened, [[C.chat, C.refs[0].mid, C.refs[0].post], [A.chat, A.refs[0].mid]]), JSON.stringify(opened));
  },
  async decFind() {
    await openDecisions();
    const field = `input[placeholder="${T('dec.find')}"]`, marks = () => js(`[...document.querySelectorAll('#out mark')].map(m => m.textContent).join()`);
    await typeIn(field, 'без чек');
    check('decFind: found and marked, in what it replaced too', same(await decided(), [[B.text, A.text]]) && (await statusLine()) === 'Знайдено 1 з 3' && (await marks()) === 'без,чек,Без,чек', `${await statusLine()} ${await marks()}`);
    await js(`navigator.clipboard.writeText = async text => { window.copied = text; }; 0`);
    await click(T('summary.copy'));
    const text = await js(`window.copied`);
    check('decFind: «Copy» gives what is shown', text === `• ${B.text} — Ірина Зразок, ${whenOf(B)} · Команда каси\n  було: ${A.text} — Олена Приклад, ${whenOf(A)}` && await seen(T('summary.copied')), text);
    await typeIn(field, 'нічого такого');
    check('decFind: nothing found: said, nothing to copy', !(await decided()).length && (await statusLine()) === 'Знайдено 0 з 3' && !(await js(`!!document.querySelector('#copy')?.checkVisibility()`)), await statusLine());
  },
  async decRemove() {
    await openDecisions({ answers: { 'decisions:get': DECISIONS, 'decisions:remove': [{ ...A, by: undefined }, D] } });
    const n = await js(`document.querySelectorAll('#out .dec .x').length`), names = await js(`[...document.querySelectorAll('#out .dec .x')].map(x => x.getAttribute('aria-label'))`);
    check('decRemove: each ✕ says which one it takes out', same(names, [C, B, D].map(d => `${T('dec.remove')}: ${d.text}`)), JSON.stringify(names));
    await js(`document.querySelectorAll('#out .dec')[1].querySelector('.x').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 2 }))`); // the second of a double click: the next one has come under the mouse
    await js(`document.querySelectorAll('#out .dec')[1].querySelector('.x').click()`);
    await sleep(150);
    check('decRemove: the focus goes to the next ✕', (await js(`document.activeElement.getAttribute('aria-label')`)) === `${T('dec.remove')}: ${A.text}`, await js(`document.activeElement.outerHTML.slice(0, 200)`));
    check('decRemove: ✕ on those that hold; the one it replaced holds again', n === 3 && same(await called('decisions:remove'), [[B.id]])
      && same(await decided(), [[D.text], [A.text]]) && (await statusLine()) === '2 рішення з 1 чату чи каналу', JSON.stringify([n, await decided(), await statusLine()]));
  },
  async decLast() { // the last one taken out; one whose author is not known
    const nobody = { ...D, refs: [{ chat: 'c1', mid: D.refs[0].mid }] };
    await openDecisions({ answers: { 'decisions:get': [nobody], 'decisions:remove': [] } });
    await js(`navigator.clipboard.writeText = async text => { window.copied = text; }; 0`);
    await click(T('summary.copy'));
    check('decLast: a message with no known author is not the user\'s', (await js(`window.copied`)) === `• ${D.text} — ${whenOf(D)} · Команда каси`, await js(`window.copied`));
    await js(`document.querySelector('#out .dec .x').click()`);
    await sleep(150);
    check('decLast: the list is empty, the focus on the picker', (await statusLine()) === T('dec.empty') && (await js(`document.activeElement.id`)) === 'chat', await js(`document.activeElement.id`));
  },
  async decNone() { // nothing kept yet; without AI the list is there all the same; an error
    await openDecisions({ answers: { 'decisions:get': [] } });
    check('decNone: says where they come from; no field, nothing to copy', (await statusLine()) === T('dec.empty') && !(await js(`document.querySelectorAll('main input, #out').length`)) && !(await seen(T('summary.copy'))), await statusLine());
    await openDecisions({ status: { ready: false, aiOff: true } });
    check('decNone: there without AI', (await decided()).length === 3 && !(await seen(T('summary.plain'))));
    await pick('c1');
    await sleep(150);
    check('decNone: back to a chat: its own buttons', await seen(T('summary.plain')) && await js(`document.querySelector('#period').checkVisibility()`));
    await openDecisions({ fail: ['decisions:get'] });
    await sleep(300);
    check('decNone: an error is said', (await statusLine()).includes('stub: failed') && await js(`document.getElementById('status').classList.contains('error')`), await statusLine());
  },
  async calm() {
    const got = [];
    for (const [chatId, count] of [['!', 0], ['*', 0], ['!', 3], ['c1', 0]]) {
      await load(undefined, { preset: { chatId, result: { text: 'x', count, from: '' } } }, { magpie: PIC });
      got.push([await js(loaded('#out img.magpie')), await seen(T('teams.pickTitle'))]);
    }
    await load(undefined, { preset: { chatId: '!', result: { text: 'x', count: 0, from: '' } } }, { magpie: PIC });
    await click(T('summary.go'));
    await sleep(1200);
    got.push([await js(loaded('#out img.magpie'))]); // the next run's result: gone
    check('calm: the magpie over an empty «what did I miss» or «today» only; gone at the next run',
      JSON.stringify(got) === '[[true,true],[true,true],[false,false],[false,false],[false]]', JSON.stringify(got));
  },
  async picker() {
    await load();
    const options = await js(`[...document.querySelector('select').options].map(o => o.textContent)`);
    const want = [T('summary.digest'), T('summary.missed'), T('summary.several'), T('summary.all'), T('summary.decisions'), T('summary.nest'), ...fixture.chats.map(c => c.title)];
    check('picker: today, the unread, several, a question over all of them, the decisions, the nest, then the chats; the newest picked', JSON.stringify(options) === JSON.stringify(want) && (await chat()) === 'c1', JSON.stringify(options));
  },
  async channels() {
    await load(undefined, { chats: WITH, summary: POSTS });
    const list = await js(`(s => ({ group: [...s.querySelectorAll('optgroup')].map(g => g.label), inside: [...s.querySelectorAll('optgroup option')].map(o => o.textContent), last: [...s.children].at(-1).tagName, before: [...s.querySelectorAll(':scope > option')].map(o => o.value) }))(document.querySelector('select'))`);
    check('channels: a group of their own after the chats; a chat is still the one picked', JSON.stringify([list.group, list.inside, list.last]) === JSON.stringify([[T('summary.channels')], CHANNELS.map(c => c.title), 'OPTGROUP'])
      && list.before.length === 6 + fixture.chats.length && (await chat()) === 'c1', JSON.stringify(list));
    await js(`(s => { s.value = 'n50'; s.dispatchEvent(new Event('change')); })(document.querySelector('#period'))`);
    await pick(CH);
    await sleep(200);
    const shown = [await periods(), await js(`document.querySelector('#period').value`), await seen(T('summary.go')), await seen(T('summary.plain')), await seen(T('summary.handoff')), await js(`!!document.querySelector('${ask}')`)];
    check('channels: picked, the periods by days alone, a week; the summary, the one without AI, the AI chat and a question stay', JSON.stringify(shown) === JSON.stringify(['d0,d1,d7,d30', 'd7', true, true, true, true]), JSON.stringify(shown));
    check('channels: no agent, no code; the hint says nothing is opened', !(await seen(T('summary.agent'))) && !(await js(`document.querySelector('#codeBox').checkVisibility()`)) && (await statusLine()) === T('summary.channelHint'), await statusLine());
    await js(`(s => { s.value = 'd30'; s.dispatchEvent(new Event('change')); })(document.querySelector('#period'))`);
    await click(T('summary.go'));
    await sleep(1200);
    const [args] = await called('summary:run');
    check('channels: the run has the channel, its name and the period; the status has the posts', args?.[0] === CH && args?.[1] === 'Команда · Загальний' && args?.[2] === 'd30' && args?.[3]?.channel === true && (await statusLine()) === '«Команда · Загальний» · 14 постів, 63 повідомлення з 19.12', JSON.stringify([args, await statusLine()]));
    const labels = await js(`[...document.querySelectorAll('#out .src')].map(b => [b.textContent, b.title, b.getAttribute('aria-label')])`);
    check('channels: an open question says how long it waits, in its link and to a screen reader', labels[0][0] === `↗ Ірина, ${dayAgo(22)} 10:05 · чекає 22 дні` && labels[1][0] === `↗ Марко, ${dayAgo(1)} 10:05 · чекає 1 день`
      && labels[0][1].endsWith(' · чекає 22 дні') && labels[0][1] === labels[0][2], JSON.stringify(labels));
    await click(labels[0][0]);
    check('channels: the link opens the post', JSON.stringify(await called('summary:open')) === JSON.stringify([[CH, POSTS.refs[0].mid, POSTS.refs[0].post]]));
    await pick('c2');
    await sleep(200);
    const back = await js(`document.querySelector('#period').value`);
    await pick(CHANNELS[1].id); // an older channel's id looks like an old group's
    await sleep(200);
    check('channels: the period of the chats and that of the channels are each kept', back === 'n50' && (await js(`document.querySelector('#period').value`)) === 'd30' && (await periods()) === 'd0,d1,d7,d30', back);
    await pick('+');
    await sleep(100);
    const ticks = await js(`[...document.querySelectorAll('#picklist input')].map(i => i.value)`);
    check('channels: none among the chats to tick', ticks.length === fixture.chats.length && !ticks.includes(CH), JSON.stringify(ticks));
    await js(`localStorage.clear()`);
  },
  async channelMore() { // more posts than are read; asked; the chats' own list without a channel
    await load(undefined, { chats: WITH, summary: { ...POSTS, posts: { read: 40, of: 57, cut: 141 } } });
    await pick(CH);
    await sleep(100);
    await click(T('summary.go'));
    await sleep(1200);
    check('channelMore: the status says how many of the posts were read', (await statusLine()) === '«Команда · Загальний» · останні пости: 40 із 57, 63 повідомлення з 19.12 · ранніх відповідей у довгих гілках пропущено: 141', await statusLine());
    await typeIn(ask, 'Хто чекає?');
    await click(T('summary.ask'));
    await sleep(1200);
    const args = (await called('summary:run')).at(-1);
    check('channelMore: a question about it, with no reply into a chat', args?.[0] === CH && args?.[3]?.question === 'Хто чекає?' && args?.[3]?.code === undefined && await has('Хто чекає?') && !(await seen(T('summary.reply'))) && await seen(T('summary.copy')), JSON.stringify(args));
    await load();
    check('channelMore: no channels, no group', !(await js(`!!document.querySelector('optgroup')`)));
    await load(undefined, { chats: CHANNELS });
    check('channelMore: channels alone: the digest is picked, not one of them', (await chat()) === '*', await chat());
  },
  async channelOpened() { // from the toast of one that ended unseen, over a chat with a period the channels have not
    await load(undefined, { chats: WITH });
    await js(`(s => { s.value = 'n50'; s.dispatchEvent(new Event('change')); })(document.querySelector('#period'))`);
    await emit('summary:preset', { chatId: CH, title: 'Команда · Загальний', result: POSTS });
    await sleep(200);
    const got = [await chat(), await js(`document.querySelector('#period').value`), await statusLine()];
    check('channelOpened: the channel with its result and a period of its own', JSON.stringify(got) === JSON.stringify([CH, 'd7', '«Команда · Загальний» · 14 постів, 63 повідомлення з 19.12']), JSON.stringify(got));
    await js(`(s => { s.value = 'd30'; s.dispatchEvent(new Event('change')); })(document.querySelector('#period'))`);
    await emit('summary:preset', { chatId: 'c2' }); // a card's «Summarize»
    await sleep(200);
    const own = [await js(`document.querySelector('#period').value`)];
    await js(`(s => { s.value = 'd0'; s.dispatchEvent(new Event('change')); })(document.querySelector('#period'))`);
    await emit('summary:preset', { chatId: CH, result: POSTS });
    await sleep(200);
    own.push(await js(`document.querySelector('#period').value`));
    check('channelOpened: a chat gets the chats\' period back, and a channel the channels\'', own.join() === 'n50,d30', own.join());
    await emit('summary:preset', { chatId: '19:gone@thread.tacv2', title: 'Команда · Кадри', result: POSTS }); // no longer in the list
    await sleep(200);
    check('channelOpened: one the list has not is a channel too', (await js(`document.querySelector('optgroup').lastElementChild.textContent`)) === 'Команда · Кадри' && (await periods()) === 'd0,d1,d7,d30' && !(await seen(T('summary.agent'))), await periods());
    await js(`localStorage.clear()`);
  },
  async nest() {
    await load(undefined, { answers: { 'summary:nest': fixture.nest } });
    await pick('#');
    await sleep(700);
    const heads = await js(`[...document.querySelectorAll('#nest h3')].map(h => h.textContent)`);
    const ai = [await seen(T('summary.go')), await seen(T('summary.plain')), await seen(T('summary.handoff')), await seen(T('summary.agent')), await js(`!!document.querySelector('${ask}')`)];
    const issue = await has(`DEMO-12 · ${fixture.jiraIssue.status} · ${fixture.jiraIssue.summary} ×3`);
    // who wrote it, unless the chat's name says so: a one-on-one («Олена Приклад»), the self-chat («Марко (ви)»); the user's own
    // in another chat: «ви»
    const where = await js(`[...document.querySelectorAll('#nest .where')].map(e => e.textContent)`);
    const who = where.every((s: string) => s.split(' · ').length === (/^(Олена Приклад|Марко \(ви\)) · /.test(s) ? 2 : 3)) && where.filter((s: string) => s.endsWith(` · ${T('nest.you')}`)).length === 1;
    check('nest: picked, it builds itself — issues, files, links; who wrote it unless the chat\'s name says so; no AI, no period, no run',
      JSON.stringify(heads) === JSON.stringify([T('nest.tasks'), T('nest.files'), T('nest.links')]) && ai.every(x => !x) && issue && who && where.length === 5
      && (await js(`document.querySelectorAll('select')[1].disabled`)) && (await called('summary:nest')).length === 1 && !(await called('summary:run')).length,
      JSON.stringify({ heads, ai, issue, where }));
  },
  async nestPass() { // the arrow keys in the closed picker change the chat at once: passing over the nest reads nothing
    await load(undefined, { answers: { 'summary:nest': fixture.nest } });
    await pick('#');
    await sleep(50);
    await pick(fixture.chats[0].id);
    await sleep(700);
    check('nestPass: passing over the nest reads nothing', !(await called('summary:nest')).length);
  },
  async nestOpen() {
    await load(undefined, { answers: { 'summary:nest': fixture.nest } });
    await pick('#');
    await sleep(700);
    for (const text of ['Дашборд продажів', 'Звіт за листопад.xlsx ×2', `DEMO-12 · ${fixture.jiraIssue.status} · ${fixture.jiraIssue.summary} ×3`]) await click(text);
    const got = [await called('open:link'), await called('open:jira')];
    check('nestOpen: a link and a file open by their address, an issue in Jira',
      JSON.stringify(got) === JSON.stringify([[['https://example.com/dash'], ['https://example.sharepoint.com/sites/demo/Report.xlsx']], [['DEMO-12']]]), JSON.stringify(got));
  },
  async nestCopy() {
    await load(undefined, { answers: { 'summary:nest': fixture.nest } });
    await pick('#');
    await sleep(700);
    await js(`Object.defineProperty(navigator.clipboard, 'writeText', { value: async s => { window.__copied = s; } }); 0`);
    await click(T('summary.copy'));
    await sleep(100);
    const text = await js('window.__copied ?? ""');
    check('nestCopy: «Copy» gives the groups, each line with its address', text.startsWith(T('nest.tasks')) && text.includes(T('nest.links')) && /^• .+ https:\/\/example\.com\/dash — /m.test(text),
      JSON.stringify(text));
  },
  async nestNone() {
    await load(undefined, { answers: { 'summary:nest': null } });
    await pick('#');
    await sleep(700);
    check('nestNone: without Teams\' local data it says so and lists nothing', await has(T('nest.noData'))
      && !(await js(`document.querySelectorAll('#nest button').length`)) && !(await seen(T('summary.copy'))));
  },
  async nestTray() {
    await load(undefined, { preset: { chatId: '#' }, answers: { 'summary:nest': fixture.nest } });
    await sleep(700);
    check('nestTray: from the tray the tab opens on the nest, built', (await chat()) === '#' && (await called('summary:nest')).length === 1);
  },
  async loading() { // the app reads the chats after whatever Teams work is ahead of it: the picker says so meanwhile
    await load(undefined, { slow: { 'chats:list': 6000 } }); // longer than load() waits for the list
    const shown = await js(`(s => s.options[s.selectedIndex]?.textContent ?? '')(document.querySelector('select'))`);
    check('loading: the picker says the chats are loading', shown === T('summary.loading'), JSON.stringify(shown));
  },
  async several() {
    await load();
    await pick('+');
    const boxes = await js(`[...document.querySelectorAll('#picklist input[type="checkbox"]')].filter(b => b.checkVisibility()).length`);
    await js(`[...document.querySelectorAll('#picklist input[type="checkbox"]')].slice(0, 11).forEach(b => b.click())`);
    const ticked = await js(`document.querySelectorAll('#picklist input[type="checkbox"]:checked').length`);
    check('several: the ticked chats show, at most 10', boxes === fixture.chats.length && ticked === 10, `${boxes} ${ticked}`);
  },
  async runShows() {
    await load();
    await click(T('summary.go'));
    await sleep(200);
    const busy = [await seen(T('summary.stop')), await js(`!!document.querySelector('.spin')?.checkVisibility()`)];
    await sleep(1000);
    const done = [await has(fixture.summary.text.split('\n')[0]), await seen(T('summary.copy')), await seen('DEMO-12 ↗'), !(await seen(T('summary.stop')))];
    const [args] = await called('summary:run');
    check('runShows: «Stop» and the spinner while it runs, then the summary, copy, a Jira key', busy.every(Boolean) && done.every(Boolean) && args?.[0] === 'c1' && args?.[1] === 'Олена Приклад',
      JSON.stringify({ busy, done, args }));
  },
  async stop() {
    await load();
    await click(T('summary.go'));
    await sleep(200);
    await click(T('summary.stop'));
    await sleep(100);
    check('stop: a second click stops it, by its chat', same(await called('summary:stop'), [['c1']]) && !(await seen(T('summary.stop'))) && (await statusLine()) === T('err.stopped'), JSON.stringify([await called('summary:stop'), await statusLine()]));
  },
  async question() {
    await load();
    await typeIn(ask, 'Що чекають від мене?');
    await click(T('summary.ask'));
    await sleep(1200);
    const [args] = await called('summary:run');
    check('question: asked, it shows with its answer', await has('Що чекають від мене?') && await has(fixture.answer) && args?.[3]?.question === 'Що чекають від мене?', JSON.stringify(args));
  },
  async sources() { // the points' links to their messages: who and when, the whole name in the tip; a press opens the message, the result stays
    await load(undefined, { preset: { chatId: 'c1', result: SOURCED } });
    const buttons = await js(`[...document.querySelectorAll('#out button')].map(b => [b.textContent, b.title, b.getAttribute('aria-label')])`);
    const tips = [T('summary.openAt', { who: 'Приклад Олена Іванівна', when: `${TODAY.split(' ')[0]}, 14:32` }), T('summary.openAt', { who: T('dg.me'), when: `${dayAgo(22)}, 16:20` })];
    await js(`Object.defineProperty(navigator.clipboard, 'writeText', { value: async s => { window.__copied = s; } }); 0`);
    await click(T('summary.copy'));
    await click('↗ Олена, 14:32');
    await sleep(100);
    const opened = await called('summary:open'), shown = await js(`document.getElementById('out').textContent`);
    check('sources: a point\'s links say who and when, the tip the whole name', JSON.stringify(buttons) === JSON.stringify([['↗ Олена, 14:32', tips[0], tips[0]], [`↗ я, ${dayAgo(22)} 16:20`, tips[1], tips[1]]]), JSON.stringify(buttons));
    check('sources: a press opens the message in its chat, the result stays', JSON.stringify(opened) === JSON.stringify([['c1', String(SOURCED.refs[0].mid)]]) && shown.includes('Каса стоїть.↗ Олена'), JSON.stringify([opened, shown]));
    check('sources: «Copy» gives the text alone', (await js('window.__copied')) === SOURCED.text, JSON.stringify(await js('window.__copied')));
  },
  async sourcesTalk() { // an answer's links, one opened from a toast or asked here; the next question takes the words alone
    await load(undefined, { summary: { ...fixture.summary, refs: [{ ...SOURCED.refs[0], at: fixture.answer.length }] }, preset: { chatId: 'c1', period: 'd7', history: [{ q: 'А?', a: 'Каса стоїть.', refs: [SOURCED.refs[0]] }] } });
    const before = await js(`document.querySelectorAll('#out .a button').length`);
    await typeIn(ask, 'Що чекають?');
    await click(T('summary.ask'));
    await sleep(1200);
    const [args] = await called('summary:run'), after = await js(`document.querySelectorAll('#out .a button').length`);
    check('sourcesTalk: every answer keeps its links, the talk goes on without them', before === 1 && after === 2 && JSON.stringify(args?.[3]?.history) === JSON.stringify([{ q: 'А?', a: 'Каса стоїть.' }]),
      JSON.stringify([before, after, args?.[3]?.history]));
    // the toast of the last answer brings the talk back from the app, the earlier answers without their links there
    await emit('summary:preset', { chatId: 'c1', period: 'd7', history: [{ q: 'А?', a: 'Каса' }, { q: 'Що чекають?', a: fixture.answer, refs: [{ ...SOURCED.refs[0], at: 3 }] }] });
    await sleep(100);
    const back = await js(`[...document.querySelectorAll('#out .a')].map(a => [a.querySelectorAll('button').length, a.textContent.startsWith('Каса стоїть.')])`);
    check('sourcesTalk: opened from its toast, the talk keeps the links and the whole text of the earlier answers', JSON.stringify(back) === JSON.stringify([[1, true], [1, false]]), JSON.stringify(back));
  },
  async sourcesPlain() { // without AI the line names the author and the time: an arrow, the tip the time alone
    await load(undefined, { preset: { chatId: 'c1', result: { ...SOURCED, refs: SOURCED.refs.map(({ who, ...r }) => r) } } });
    const buttons = await js(`[...document.querySelectorAll('#out button')].map(b => [b.textContent, b.title])`);
    check('sourcesPlain: an arrow alone, with its time in the tip', JSON.stringify(buttons) === JSON.stringify([['↗', T('summary.openAtTime', { when: `${TODAY.split(' ')[0]}, 14:32` })], ['↗', T('summary.openAtTime', { when: `${dayAgo(22)}, 16:20` })]]), JSON.stringify(buttons));
  },
  async sourcesNone() { // a summary kept by 0.37.0
    await load(undefined, { preset: { chatId: 'c1', result: { text: SOURCED.text, count: 2, from: '' } } });
    check('sourcesNone: a summary without links is its text', (await js(`document.getElementById('out').textContent`)) === SOURCED.text && !(await js(`document.querySelectorAll('#out button').length`)));
  },
  async preset() {
    await load(undefined, { preset: { chatId: 'c3' } });
    const picked = await chat();
    await load(undefined, { preset: { chatId: '*', result: { text: 'Дайджест дня: усе спокійно.', count: 5, from: '' } } });
    check('preset: right after the load it picks its chat, and shows a result it brings', picked === 'c3' && (await chat()) === '*' && await has('Дайджест дня: усе спокійно.'), picked);
  },
  async opensAt() { // «когда захожу с определённого чата, нужно его выбранным делать» (2026-12-27)
    const open = (id: string) => WITH.map(c => (c.id === id ? { ...c, open: true } : c)), got: unknown[] = [];
    const back = async (id: string) => { await js(`__stub.set('chats', ${JSON.stringify(open(id))})`); await emit('summary:shown'); await sleep(200); return chat(); }; // the tab again, its page kept
    await load(undefined, { chats: open('c3') });
    got.push(await chat());
    await load(undefined, { chats: open(CH) });
    got.push(await chat(), await periods());
    await load(undefined, { chats: open('c3'), preset: { chatId: 'c2' } }); // opened for a chat of its own
    got.push(await chat());
    check('opensAt: the chat open in Teams is the one picked, a channel with its own periods; one it is opened for goes first', same(got, ['c3', CH, 'd0,d1,d7,d30', 'c2']), JSON.stringify(got));
    await load(undefined, { chats: open('c3') });
    await pick('c5');
    const kept = [await back('c3'), await back('c2'), await back(CH), await periods()]; // the same chat open: what the user picked stays
    check('opensAt: the tab again, another chat opened meanwhile: that one', same(kept, ['c5', 'c2', CH, 'd0,d1,d7,d30']), JSON.stringify(kept));
    await pick('c1');
    await click(T('summary.go'));
    const during = await back('c3');
    await sleep(1000);
    const after = await chat();
    await pick('c1');
    const whole = await has(fixture.summary.text.split('\n')[0]);
    await typeIn(ask, 'Що чекають?');
    await click(T('summary.ask'));
    await sleep(1000);
    const talk = await back('c5');
    await pick('c1');
    const kept2 = [await has('Що чекають?'), await has(fixture.answer)];
    check('opensAt: over a run and a talk too: they go on and stay with their own chat', same([during, after, talk], ['c3', 'c3', 'c5']) && whole && kept2.every(Boolean), JSON.stringify([during, after, whole, talk, kept2]));
  },
  async presetWaits() { // opened for a chat during a run: another chat at once, the run goes on in its own
    await load();
    await click(T('summary.go'));
    await sleep(150);
    await emit('summary:preset', { chatId: 'c5' });
    await sleep(100);
    const other = [await chat(), await seen(T('summary.stop'))];
    await emit('summary:preset', { chatId: 'c1', result: { text: 'Давній підсумок.', count: 5, from: '' } }); // an older toast of the chat being summed up
    await sleep(100);
    const own = [await chat(), await seen(T('summary.stop')), await has('Давній підсумок.')];
    await sleep(1000);
    own.push(await has(fixture.summary.text.split('\n')[0]), await has('Давній підсумок.'));
    check('presetWaits: another chat is picked at once; an older result does not take the place of the one on its way', same(other, ['c5', false]) && same(own, ['c1', true, false, true, false]), JSON.stringify([other, own]));
    await click(T('summary.go'));
    await sleep(100);
    await emit('summary:preset', { chatId: 'c1', period: 'q', history: [{ q: 'А з картки?', a: 'Так.' }] });
    await sleep(100);
    const during = [await has('А з картки?'), await seen(T('summary.stop'))];
    await sleep(1000);
    check('presetWaits: a card\'s talk about the chat being summed up waits for the end', same(during, [false, true]) && await has('А з картки?'), JSON.stringify(during));
  },
  async twoAtOnce() { // «если нужно запустить для 2х одновременно, в отдельных пидсумках» (2026-12-28)
    const mark = () => js(`[...document.querySelectorAll('#chat option')].filter(o => o.textContent.endsWith(' ⏳')).map(o => o.value)`);
    const busy = async () => [await chat(), await seen(T('summary.stop')), await js(`!!document.querySelector('.spin')?.checkVisibility()`), await js(`document.querySelector('#period').disabled`)];
    await load(undefined, { takes: { c1: 2500, c2: 700 }, summaries: { c1: { text: 'Про перший.', count: 3, from: '' }, c2: { text: 'Про другий.', count: 4, from: '' } } });
    await click(T('summary.go'));
    await sleep(100);
    const a = await busy(), free = !(await js(`document.querySelector('#chat').disabled`));
    await pick('c2');
    await sleep(100);
    const b = await busy(), marked = await mark();
    check('twoAtOnce: while one runs another chat can be picked, its own buttons ready; the running one is marked in the list', same(a, ['c1', true, true, true]) && free && same(b, ['c2', false, false, false]) && same(marked, ['c1']), JSON.stringify([a, free, b, marked]));
    await click(T('summary.go'));
    await sleep(100);
    await pick('c1');
    await sleep(100);
    const back = await busy(), both = (await called('summary:run')).map((x: unknown[]) => x[0]);
    check('twoAtOnce: the second starts beside the first; back at the first, it still runs', same(back, a) && same(both, ['c1', 'c2']) && same(await mark(), ['c2']), JSON.stringify([back, both]));
    await sleep(700); // the second is done meanwhile
    const first = [await seen(T('summary.stop')), await has('Про другий.'), (await mark()).length];
    await pick('c2');
    await sleep(100);
    const second = [await has('Про другий.'), await seen(T('summary.copy')), (await statusLine()).startsWith(T('summary.lastAt', { time: '' }).split('·')[0])];
    await sleep(1700); // the first is done too
    const stays = [await has('Про другий.'), await has('Про перший.')];
    await pick('c1');
    await sleep(100);
    check('twoAtOnce: each result comes to its own chat, the one picked is left be; one that ended unseen says when', same([first, second, stays], [[true, false, 0], [true, true, true], [true, false]]) && await has('Про перший.'), JSON.stringify([first, second, stays]));
    const told = (await called('summary:at')).map((x: unknown[]) => x[0]);
    check('twoAtOnce: the app is told which chat is on screen', same(told, ['c1', 'c2', 'c1', 'c2', 'c1']), JSON.stringify(told));
  },
  async threeAtOnce() { // a fourth is refused, and wipes nothing
    await load(undefined, { takes: { c1: 1500, c2: 1500, '!': 1500 }, summaryLast: { c3: { ...fixture.summary, text: 'Минулий підсумок.', at: Date.UTC(2026, 11, 3, 9) } } });
    for (const id of ['c1', 'c2', '!', 'c3']) { await pick(id); await sleep(50); await click(T('summary.go')); }
    await sleep(50);
    check('threeAtOnce: three at once; a fourth says so, what is on screen stays', (await called('summary:run')).length === 3 && (await statusLine()) === T('summary.three') && await has('Минулий підсумок.') && !(await seen(T('summary.stop'))), await statusLine());
    await pick('c1');
    await click(T('summary.stop'));
    await pick('c3');
    await sleep(100);
    const freed = await statusLine();
    await click(T('summary.go'));
    await sleep(50);
    check('threeAtOnce: one stopped, the refusal is gone and the fourth starts', !freed.includes(T('summary.three')) && freed.includes('03.12') && (await called('summary:run')).length === 4 && await seen(T('summary.stop')), freed);
  },
  // ---- the review of 2026-12-28 ----
  async olderToast() { // a toast stays clickable for long (the tray's «Recent»): what it brings does not take the place of what came after it
    const show = (at: number, text: string) => emit('summary:preset', { chatId: 'c3', result: { text, count: 3, from: '', at } });
    await load();
    await typeIn(ask, 'Перше?');
    await click(T('summary.ask'));
    await sleep(1000);
    const first = { chatId: 'c1', period: 'd7', history: [{ q: 'Перше?', a: `${fixture.answer} (Перше?)`, refs: [] }] }, talk = () => js(`[...document.querySelectorAll('#out .q')].map(q => q.textContent)`);
    await typeIn(ask, 'Друге?');
    await click(T('summary.ask'));
    await sleep(100);
    await emit('summary:preset', first);
    await sleep(1000);
    const during = await talk();
    await emit('summary:preset', first);
    await sleep(100);
    check('olderToast: an earlier answer\'s toast leaves the later question be, during its run and after', same([during, await talk()], [['Перше?', 'Друге?'], ['Перше?', 'Друге?']]), JSON.stringify([during, await talk()]));
    await typeIn(ask, 'Третє?');
    await click(T('summary.ask'));
    await sleep(100);
    await emit('summary:preset', { chatId: 'c1', period: 'q', history: [{ q: 'З картки?', a: 'Так.' }] });
    await sleep(1000);
    check('olderToast: a card\'s talk that waited for a question\'s end comes before it, the answer stays', same(await talk(), ['З картки?', 'Перше?', 'Друге?', 'Третє?']), JSON.stringify(await talk()));
    await show(Date.UTC(2026, 11, 28, 12), 'Новий.');
    await sleep(100);
    const line = await statusLine();
    await show(Date.UTC(2026, 11, 28, 7), 'Старий.');
    await sleep(100);
    check('olderToast: nor does an earlier summary\'s; what is shown has its time', await has('Новий.') && !(await has('Старий.')) && line.includes('28.12') && (await statusLine()) === line, await statusLine());
  },
  async openedAgain() { // opened for the chat already picked: hours may have passed
    await load(undefined, { summaryLast: { c1: { ...fixture.summary, text: 'Минулий підсумок.', at: Date.UTC(2026, 11, 3, 9) } }, preset: { chatId: '!', result: { text: 'x', count: 0, from: '' } } }, { magpie: PIC });
    const calm = await seen(T('teams.pickTitle'));
    await emit('summary:preset', { chatId: '!' });
    await sleep(150);
    const missed = [calm, await seen(T('teams.pickTitle')), await statusLine()];
    check('openedAgain: «nothing missed» of an earlier time is gone', same(missed, [true, false, T('summary.missedHint')]), JSON.stringify(missed));
    await pick('c1');
    await js(`(s => { s.value = 'n50'; s.dispatchEvent(new Event('change')); })(document.querySelector('#period'))`);
    await click(T('summary.go'));
    await sleep(1000);
    const now = await statusLine();
    await emit('summary:shown'); // the panel opened again, its page kept
    await sleep(100);
    const later = await statusLine();
    await emit('summary:preset', { chatId: 'c1' }); // Ctrl+Shift+S, a card's button
    await sleep(150);
    check('openedAgain: a result says when it was made once the tab comes up again', !now.startsWith('Останній') && later.startsWith('Останній підсумок · ') && later.endsWith(now) && (await statusLine()).includes('03.12')
      && (await js(`document.querySelector('#period').value`)) === 'n50', JSON.stringify([now, later, await statusLine()]));
    await js(`localStorage.clear()`);
  },
  async cleared() { // «Очистити»: what is on screen and the summary the app keeps, of the picked chat alone
    const last = (text: string) => ({ ...fixture.summary, text, at: Date.UTC(2026, 11, 3, 9) }), CLEAR = T('summary.clear');
    await load(undefined, { summaryLast: { c1: last('Каса стоїть.'), c2: last('Сканери завтра.') } });
    const now = async () => [await js(`document.querySelector('#out').textContent`), await statusLine(), await seen(CLEAR), await seen(T('summary.copy'))], none = ['', T('summary.hint'), false, false];
    await js(`(s => { s.value = 'n50'; s.dispatchEvent(new Event('change')); })(document.querySelector('#period'))`);
    await js(`localStorage.clear()`);
    await click(CLEAR);
    await sleep(50);
    const after = [await now(), await called('summary:clear'), await js(`document.querySelector('#period').value`)];
    check('cleared: the result goes, and the one the app keeps; the period stays', same(after, [none, [['c1']], 'n50']), JSON.stringify(after));
    await pick('c2');
    await sleep(100);
    const other = await has('Сканери завтра.');
    await typeIn(ask, 'Що чекають?');
    await click(T('summary.ask'));
    await sleep(100);
    const busy = [await has('Сканери завтра.'), await seen(CLEAR)];
    await sleep(900);
    const answered = await has(fixture.answer);
    await click(CLEAR);
    await sleep(50);
    const talk = await now();
    await typeIn(ask, 'А ще?');
    await click(T('summary.ask'));
    await sleep(50);
    const history = (await called('summary:run')).map(a => a[3].history?.length ?? 0);
    await sleep(900);
    const alone = await seen(CLEAR); // an answer with no summary under it
    check('cleared: a talk too, the next question starts a new one; no button while the answer is on the way',
      same([other, busy, answered, talk, history, alone], [true, [true, false], true, none, [0, 0], true]), JSON.stringify([other, busy, answered, talk, history, alone]));
    await pick('c1');
    await sleep(100);
    check('cleared: back at its chat, nothing comes', same(await now(), none), JSON.stringify(await now()));
    await load(undefined, { preset: { chatId: '!', result: { text: 'x', count: 0, from: '' } } }, { magpie: PIC });
    check('cleared: «nothing missed» is cleared too', await seen(CLEAR) && !(await seen(T('summary.copy'))));
    await load(undefined, { broken: ['c1'], summaryLast: { c1: last('Каса стоїть.') } });
    await typeIn(ask, 'Що чекають?');
    await click(T('summary.ask'));
    await pick('c2');
    await sleep(1000);
    await pick('c1');
    await click(CLEAR);
    await sleep(50);
    const left = await js(`document.querySelector('#question').value`);
    check('cleared: a question that failed unseen stays in its field', left === 'Що чекають?' && same(await now(), none), left);
  },
  async talkEnd() { // back at a talk: its end, as when it was asked
    await load(undefined, { answer: 'Рядок.\n'.repeat(80) });
    await typeIn(ask, 'Що чекають?');
    await click(T('summary.ask'));
    await sleep(1000);
    const end = () => js(`(o => o.scrollHeight > o.clientHeight + 50 && o.scrollTop + o.clientHeight >= o.scrollHeight - 2)(document.getElementById('out'))`), asked = await end();
    await pick('=');
    await sleep(100);
    await pick('c1');
    await sleep(100);
    const nest = await end();
    await pick('c2');
    await sleep(100);
    await pick('c1');
    await sleep(100);
    check('talkEnd: back at a talk it stands at its end', asked && nest && await end(), JSON.stringify([asked, nest]));
  },
  async drawnOnce() { // the last summary is on its way: what was drawn stays till it is there, then changes once
    await load(undefined, { slow: { 'summary:last': 250 }, summaryLast: { c3: { ...fixture.summary, text: 'Минулий підсумок.', at: Date.UTC(2026, 11, 3, 9) } }, preset: { chatId: 'c1', result: { text: 'Свіжий.', count: 3, from: '' } } });
    await sleep(300);
    const before = [await has('Свіжий.'), await statusLine(), await seen(T('summary.copy'))];
    await pick('c3');
    await sleep(100);
    const meanwhile = [await has('Свіжий.'), await statusLine(), await seen(T('summary.copy'))];
    await sleep(300);
    const after = [await has('Свіжий.'), await has('Минулий підсумок.'), (await statusLine()).includes('03.12')];
    await pick('c2');
    await sleep(400);
    check('drawnOnce: another chat\'s last summary takes the place of what is drawn in one step; a chat with none, its hint', same(before, meanwhile) && same(after, [false, true, true]) && (await statusLine()) === T('summary.hint') && !(await seen(T('summary.copy'))), JSON.stringify([before, meanwhile, after, await statusLine()]));
  },
  async sideUnseen() { // «AI chat» of another chat: one at a time (one clipboard), and its failure is said where the user is
    await load(undefined, { slow: { 'summary:handoff': 400 }, fail: ['summary:handoff'] });
    await click(T('summary.handoff'));
    await pick('c2');
    await sleep(100);
    const locked = await js(`document.getElementById('handoff').disabled`);
    await sleep(700);
    check('sideUnseen: the button waits, the failure is said with its chat\'s name', locked && (await statusLine()) === 'Олена Приклад: stub: failed' && !(await js(`document.getElementById('handoff').disabled`)), await statusLine());
    await pick('c1');
    check('sideUnseen: and in its own chat', (await statusLine()) === 'stub: failed', await statusLine());
  },
  async pressedAgain() { // «Підсумок» pressed with the tab on screen: the chat open in Teams, whatever was picked by hand
    await load(undefined, { chats: WITH.map(c => (c.id === 'c3' ? { ...c, open: true } : c)) });
    await pick('c5');
    await click(T('summary.tab'));
    await sleep(150);
    check('pressedAgain: the chat open in Teams is picked', (await chat()) === 'c3' && !(await called('panel:tab')).length, await chat());
  },
  async typedGoes() { // a question typed during a summary, past a view that has no field
    await load(undefined, { broken: ['c2'] });
    await pick('c2');
    await typeIn(ask, 'Не вийде?');
    await click(T('summary.ask'));
    await sleep(1000);
    const again = [await js(`document.querySelector('#question').value`)];
    await pick('c5');
    await sleep(50);
    again.push(await js(`document.querySelector('#question').value`));
    check('typedGoes: a question that failed is still in the field, and goes along', same(again, ['Не вийде?', 'Не вийде?']), JSON.stringify(again));
    await pick('c1');
    await click(T('summary.go'));
    await typeIn(ask, 'А тут що?');
    await pick('=');
    await pick('c2');
    await sleep(50);
    const there = await js(`document.querySelector('#question').value`);
    await sleep(900);
    await pick('c1');
    await sleep(50);
    check('typedGoes: it goes along, and the summary\'s end does not take it', there === 'А тут що?' && (await js(`document.querySelector('#question').value`)) === 'А тут що?', there);
  },
  async unseenEnds() { // what ended while another chat was picked: an error, an answer; what is typed meanwhile
    await load(undefined, { broken: ['c1'] });
    await click(T('summary.go'));
    await pick('c2');
    await typeIn(ask, 'Що чекають?');
    await click(T('summary.ask'));
    await pick('c3');
    await sleep(100);
    const empty = await js(`document.querySelector('#question').value`);
    await typeIn(ask, 'А тут що?');
    const typedAt = async (id: string) => { await pick(id); await sleep(50); return js(`document.querySelector('#question').value`); };
    const busy = [await typedAt('c2'), await typedAt('c3')]; // into a busy chat it does not go
    await sleep(1000);
    const typed = [await js(`document.querySelector('#question').value`), (await statusLine()).includes('stub: failed')];
    await pick('c1');
    const failed = [await statusLine(), await js(`document.querySelector('#question').value`)];
    await pick('c2');
    await sleep(100);
    const talk = [await has('Що чекають?'), await has(fixture.answer), await js(`document.querySelector('#question').value`)];
    check('unseenEnds: the error and the answer wait in their own chats; a question being asked stays in its chat, one typed goes along',
      same([empty, busy, typed, talk], ['', ['Що чекають?', 'А тут що?'], ['А тут що?', false], [true, true, 'А тут що?']]) && failed[0].includes('stub: failed') && failed[1] === 'А тут що?', JSON.stringify([empty, busy, typed, failed, talk]));
  },
  async presetUnlisted() { // a chat the list has not (older than its 14 days, the self-chat): every button did nothing (2026-12-16)
    await load(undefined, { preset: { chatId: '48:notes', title: 'Марко (ви)' } });
    const shown = await js(`(s => s.options[s.selectedIndex]?.textContent ?? '')(document.querySelector('select'))`);
    await click(T('summary.go'));
    await sleep(100);
    const [args] = await called('summary:run');
    check('presetUnlisted: a chat not in the list joins it, picked, and its summary runs', (await chat()) === '48:notes' && shown === 'Марко (ви)'
      && args?.[0] === '48:notes' && args?.[1] === 'Марко (ви)', JSON.stringify({ shown, args }));
  },
  async sideRun() { // «AI chat» done during a summary put the spinner out and said «copied» over it (2026-12-16)
    await load();
    await click(T('summary.go'));
    await sleep(100);
    await click(T('summary.handoff'));
    await sleep(300);
    const during = [await js(`!!document.querySelector('.spin')?.checkVisibility()`), await has(T('summary.handoffDone'))];
    check('sideRun: AI chat done during a summary leaves its spinner and status be', during[0] && !during[1], JSON.stringify(during));
  },
  async sideFails() { // a side run failing during a summary: its error said once the summary is done, not lost (review of Q45)
    await load(undefined, { fail: ['summary:handoff'] });
    await click(T('summary.go'));
    await sleep(100);
    await click(T('summary.handoff'));
    await sleep(1300);
    const r = await js(`[document.getElementById('status').textContent, document.getElementById('status').classList.contains('error')]`);
    check('sideFails: AI chat failing during a summary says so once the summary is done', r[0].includes('stub: failed') && r[1], JSON.stringify(r));
  },
  async agentAsCards() { // only agents that send at once, none chosen: the cards have no «↗ Агент», nor has this tab (2026-12-16)
    await load(undefined, { status: { agent: false } });
    check('agentAsCards: no agent the cards would use, no «Агент»', !(await seen(T('summary.agent'))));
  },
  async noAi() {
    await load(undefined, { status: { ready: false } });
    check('noAi: without AI the summary without AI is the button, no question', !(await seen(T('summary.go'))) && await seen(T('summary.plain')) && !(await js(`document.querySelector('${ask}').checkVisibility()`)));
  },
  async handoffAgent() {
    await load();
    const agent = await seen(T('summary.agent'));
    await click(T('summary.handoff'));
    await sleep(100);
    await pick('*');
    const [h] = await called('summary:handoff');
    check('handoffAgent: AI chat gets the chat; the agent is offered for one chat only', agent && !(await seen(T('summary.agent'))) && h?.[0] === 'c1'
      && (await js(`document.querySelectorAll('select')[1].disabled`)), JSON.stringify({ agent, h }));
  },
  async code() {
    await load();
    const box = `document.querySelector('#codeBox')`;
    const offered = await js(`${box}.checkVisibility()`);
    await js(`document.querySelector('#code').click()`);
    await typeIn(ask, 'Де рахується підсумок звіту?');
    await click(T('summary.ask'));
    await sleep(200);
    const busy = await has(T('summary.askingCode', { title: 'Олена Приклад' }));
    await sleep(1000);
    const [args] = await called('summary:run');
    const offer = await seen(T('summary.resume'));
    await click(T('summary.resume'));
    await sleep(100);
    const [resumed] = await called('summary:resume');
    await pick('*');
    const after = [await js(`${box}.checkVisibility()`), await seen(T('summary.resume'))];
    check('code: «look at the code» asks with the code, says so, and offers «Carry on in Claude» with its session; for several chats neither stays',
      offered && busy && args?.[3]?.code === true && args?.[3]?.question === 'Де рахується підсумок звіту?' && offer && resumed?.[0] === '0b1c2d3e-0000-4000-8000-000000000001'
      && !after[0] && !after[1], JSON.stringify({ offered, busy, args, offer, resumed, after }));
  },
  async reply() {
    await load();
    const before = await seen(T('summary.reply'));
    await typeIn(ask, 'Що відповісти?');
    await click(T('summary.ask'));
    await sleep(1000);
    const offer = await seen(T('summary.reply'));
    await click(T('summary.reply'));
    await sleep(100);
    const [r] = await called('summary:reply');
    await pick('*');
    const after = await seen(T('summary.reply'));
    check('reply: under an answer about one chat, «Reply in the chat» hands over the chat and the answer; not before a question, nor for several chats',
      !before && offer && r?.[0] === 'c1' && r?.[1] === 'Олена Приклад' && r?.[2] === `${fixture.answer} (Що відповісти?)` && !after,
      JSON.stringify({ before, offer, r, after }));
  },
  async replyOnce() {
    await load(undefined, { slow: { 'summary:reply': 600 } });
    await typeIn(ask, 'Що відповісти?');
    await click(T('summary.ask'));
    await sleep(1000);
    await click(T('summary.reply'));
    await click(T('summary.reply'));
    await sleep(100);
    const busy = await has(T('summary.replying', { title: 'Олена Приклад' }));
    await sleep(800);
    const n = (await called('summary:reply')).length;
    check('replyOnce: a second click while the variants are made does nothing; the status says it works', n === 1 && busy, JSON.stringify({ n, busy }));
  },
  async codeNoClaude() {
    await load(undefined, { status: { ai: [{ id: 'claude', name: 'Claude Code', ready: false }, { id: 'codex', name: 'Codex', ready: true }] } });
    const noClaude = !(await js(`document.querySelector('#codeBox').checkVisibility()`));
    await load(undefined, { status: { aiOff: true } });
    check('codeNoClaude: no box without Claude Code ready, nor with AI off', noClaude && !(await js(`document.querySelector('#codeBox').checkVisibility()`)));
  },
  // a question over all the chats and channels (askAll.ts): with it there is the question alone
  async all() {
    const Q = 'Де ми вирішили про повернення?', all = `input[placeholder="${T('summary.allPh')}"]`, refs = [{ ...SOURCED.refs[0], at: 5 }, { ...SOURCED.refs[1], at: 5, who: 'Марко Тест', chat: '19:ch', post: '500' }];
    await load(undefined, { summary: { ...fixture.summary, refs, found: { talks: 9, read: 9, chats: 4, channels: 1, words: 'повернен / возврат, чек', skipped: 0 } } });
    await pick('?');
    await sleep(100);
    const alone = [await seen(T('summary.go')), await seen(T('summary.plain')), await seen(T('summary.handoff')), await seen(T('summary.agent')), await js(`document.querySelector('#period').checkVisibility()`), await js(`document.querySelector('#codeBox').checkVisibility()`)];
    check('all: the question alone, no period, no summary, no agent; the hint says nothing is opened', alone.every(x => !x) && await js(`!!document.querySelector(${JSON.stringify(all)})?.checkVisibility()`) && await has(T('summary.allHint')), JSON.stringify(alone));
    await typeIn(all, Q);
    await click(T('summary.ask'));
    await sleep(200);
    const busy = [await seen(T('summary.stop')), !(await seen(T('summary.ask'))), await has(T('summary.searching'))];
    await sleep(1000);
    const [args] = await called('summary:run'), status = await js(`document.getElementById('status').textContent`);
    check('all: asked, «Stop» in the button\'s place while it runs; the question is the run\'s name', busy.every(Boolean) && args?.[0] === '?' && args?.[1] === Q && args?.[3]?.question === Q && !(await seen(T('summary.stop'))), JSON.stringify([busy, args]));
    check('all: the status says what was found where, and the words', status === 'Знайдено 9 розмов у 4 чатах і в 1 каналі. Слова: повернен / возврат, чек', status);
    check('all: no reply into a chat from it', await has(Q) && !(await seen(T('summary.reply'))) && await seen(T('summary.copy')));
    const tips = await js(`[...document.querySelectorAll('#out button')].map(b => b.title)`);
    for (const label of ['↗ Олена, 14:32', `↗ Марко, ${dayAgo(22)} 16:20`]) await click(label);
    check('all: a link into a channel opens its post, and says so', JSON.stringify(await called('summary:open')) === JSON.stringify([['c1', SOURCED.refs[0].mid], ['19:ch', SOURCED.refs[1].mid, '500']])
      && tips[1] === T('summary.openAtPost', { who: 'Марко Тест', when: `${dayAgo(22)}, 16:20` }) && tips[0] === T('summary.openAt', { who: 'Приклад Олена Іванівна', when: `${TODAY}, 14:32` }), JSON.stringify([await called('summary:open'), tips]));
    await typeIn(all, 'А хто?');
    await click(T('summary.ask'));
    await sleep(1200);
    const next = (await called('summary:run'))[1];
    check('all: a further question goes with the talk', next?.[3]?.question === 'А хто?' && next?.[3]?.history?.length === 1 && next?.[3]?.history[0].q === Q, JSON.stringify(next));
  },
  async allStop() {
    await load();
    await pick('?');
    await typeIn(`input[placeholder="${T('summary.allPh')}"]`, 'Де?');
    await click(T('summary.ask'));
    await sleep(200);
    await click(T('summary.stop'));
    await sleep(100);
    check('allStop: «Stop» stops the question over all the chats', same(await called('summary:stop'), [['?']]) && (await called('summary:run')).length === 1);
  },
  async allFound() { // what the status says of a search: more found than read, days, chats not read; none found
    const got = [];
    for (const found of [{ talks: 57, read: 20, chats: 21, channels: 0, words: 'чек', skipped: 3 }, { talks: 2, read: 2, chats: 0, channels: 2, words: 'чек', days: 7, skipped: 0 }, { talks: 0, read: 0, chats: 214, channels: 12, words: 'чек', skipped: 0 }]) {
      await load(undefined, { summary: { ...fixture.summary, found } });
      await pick('?');
      await typeIn(`input[placeholder="${T('summary.allPh')}"]`, 'Де?');
      await click(T('summary.ask'));
      await sleep(1100);
      got.push(await js(`document.getElementById('status').textContent`));
    }
    check('allFound: how many the AI read, the days, the chats not read; nothing found, where it looked', JSON.stringify(got) === JSON.stringify(['Знайдено 57 розмов в 21 чаті. ШІ прочитав 20 з них. Не прочитано чатів і каналів: 3. Слова: чек',
      'Знайдено 2 розмови у 2 каналах. За 7 днів. Слова: чек', 'Нічого не знайдено у 214 чатах і у 12 каналах. Слова: чек']), JSON.stringify(got));
  },
  async allBack() { // opened from its toast: what was found is said again, not that the talk came from a card
    await load(undefined, { preset: { chatId: '?', period: 'd7', history: [{ q: 'Де?', a: 'Так.', refs: [], found: { talks: 57, read: 20, chats: 21, channels: 0, words: 'чек', skipped: 0 } }] } });
    const status = await js(`document.getElementById('status').textContent`);
    check('allBack: opened from its toast, the answer has its status line', status === 'Знайдено 57 розмов в 21 чаті. ШІ прочитав 20 з них. Слова: чек' && await has('Так.'), status);
  },
  async allNoAi() {
    await load(undefined, { status: { ready: false } });
    await pick('?');
    await sleep(100);
    const none = [await has(T('summary.allNoAi')), await js(`document.querySelector('#question').checkVisibility()`), await seen(T('summary.plain'))];
    check('allNoAi: without AI it says what it needs, and offers nothing', none[0] && !none[1] && !none[2], JSON.stringify(none));
  },
  async last() {
    await load(undefined, { summaryLast: { c1: { ...fixture.summary, text: 'Минулий підсумок.', at: Date.UTC(2026, 11, 3, 9) } } });
    check('last: the chat\'s last summary shows with its time', await has('Минулий підсумок.') && await has('03.12'));
    await load(undefined, { slow: { 'summary:last': 150 }, summaryLast: { c3: { ...fixture.summary, text: 'Минулий підсумок.', at: Date.UTC(2026, 11, 3, 9) } }, preset: { chatId: 'c3', result: { text: 'Щойно готовий.', count: 3, from: '' } } });
    await sleep(300);
    check('last: it does not come over a result the tab was opened with', await has('Щойно готовий.') && !(await has('Минулий підсумок.')));
  },
};
});
