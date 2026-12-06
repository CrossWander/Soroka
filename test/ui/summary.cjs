// electron test/ui/summary.cjs [page.html]: the panel's «Summary» tab against a stand-in of the app (lib.cjs), the built page
// by default. The chat is the page's first <select>, the period its second; everything else by its visible text.
const { run } = require('./lib.cjs');
const fixture = require('./fixture.json');

run('dist/ui/summary/index.html', `!!document.querySelector('[role="tablist"]') && document.querySelector('select')?.options.length > 3`, ({ T, sleep, js, load, click, called, emit, typeIn, check }) => {
// on screen, visibility too: «Stop» shares its button with «Summarize» and is hidden by visibility
const seen = text => js(`[...document.querySelectorAll('body *')].some(e => [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim() === ${JSON.stringify(text)})
  && e.checkVisibility({ visibilityProperty: true }))`);
const has = text => js(`document.body.innerText.includes(${JSON.stringify(text)})`);
const chat = () => js(`document.querySelector('select').value`);
const pick = id => js(`(s => { s.value = ${JSON.stringify(id)}; s.dispatchEvent(new Event('change')); })(document.querySelector('select'))`);
const PIC = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>')}`;
// the picture on screen and loaded: a picture the page's CSP blocks is there, with no size
const loaded = sel => `(i => !!i && i.checkVisibility() && i.complete && i.naturalWidth > 0)(document.querySelector(${JSON.stringify(sel)}))`;
const ask = `input[placeholder="${T('summary.askPh')}"]`;

return {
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
    const want = [T('summary.digest'), T('summary.missed'), T('summary.several'), ...fixture.chats.map(c => c.title)];
    check('picker: today, the unread, several, then the chats; the newest picked', JSON.stringify(options) === JSON.stringify(want) && (await chat()) === 'c1', JSON.stringify(options));
  },
  async loading() { // the app reads the chats after whatever Teams work is ahead of it: the picker says so meanwhile
    await load(undefined, { slow: { 'chats:list': 6000 } }); // longer than load() waits for the list
    const shown = await js(`(s => s.options[s.selectedIndex]?.textContent ?? '')(document.querySelector('select'))`);
    check('loading: the picker says the chats are loading', shown === T('summary.loading'), JSON.stringify(shown));
  },
  async several() {
    await load();
    await pick('+');
    const boxes = await js(`[...document.querySelectorAll('input[type="checkbox"]')].filter(b => b.checkVisibility()).length`);
    await js(`[...document.querySelectorAll('input[type="checkbox"]')].slice(0, 11).forEach(b => b.click())`);
    const ticked = await js(`document.querySelectorAll('input[type="checkbox"]:checked').length`);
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
    check('stop: a second click stops it', (await called('summary:stop')).length === 1);
  },
  async question() {
    await load();
    await typeIn(ask, 'Що чекають від мене?');
    await click(T('summary.ask'));
    await sleep(1200);
    const [args] = await called('summary:run');
    check('question: asked, it shows with its answer', await has('Що чекають від мене?') && await has(fixture.answer) && args?.[3]?.question === 'Що чекають від мене?', JSON.stringify(args));
  },
  async preset() {
    await load(undefined, { preset: { chatId: 'c3' } });
    const picked = await chat();
    await load(undefined, { preset: { chatId: '*', result: { text: 'Дайджест дня: усе спокійно.', count: 5, from: '' } } });
    check('preset: right after the load it picks its chat, and shows a result it brings', picked === 'c3' && (await chat()) === '*' && await has('Дайджест дня: усе спокійно.'), picked);
  },
  async presetWaits() {
    await load();
    await click(T('summary.go'));
    await sleep(150);
    await emit('summary:preset', { chatId: 'c5' });
    await sleep(100);
    const during = await chat();
    await sleep(1100);
    check('presetWaits: during a run a preset waits for its end', during === 'c1' && (await chat()) === 'c5', `${during} ${await chat()}`);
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
  async last() {
    await load(undefined, { summaryLast: { c1: { ...fixture.summary, text: 'Минулий підсумок.', at: Date.UTC(2026, 11, 3, 9) } } });
    check('last: the chat\'s last summary shows with its time', await has('Минулий підсумок.') && await has('03.12'));
  },
};
});
