// npm run test:ui (electron test/ui/settings.cjs [page.html]): the settings page's behaviour against a stand-in of the app
// (lib.cjs), the built page by default. Fields by [name], everything else by its visible text.
const { run } = require('./lib.cjs');

run('dist/ui/settings/index.html', `document.documentElement.classList.contains('ready')`, ({ T, sleep, js, load, shown, calls, key, check, typeIn }) => {
const sets = async () => (await calls()).filter(c => c[0] === 'settings:set').map(c => c[1]);
const type = (name, text) => typeIn(`[name="${name}"]`, text);

return {
  async save() {
    await load();
    await js(`(e => { e.value = 'dark'; e.dispatchEvent(new Event('change', { bubbles: true })); })(document.querySelector('[name="theme"]'))`);
    await sleep(300);
    check('save: a changed choice is saved', (await sets()).some(p => p.theme === 'dark'), JSON.stringify(await sets()));
  },
  async refuse() {
    await load();
    await type('jiraUrl', 'http://x');
    await js(`document.activeElement.blur()`);
    await sleep(400);
    const [invalid, value] = await js(`(e => [e.getAttribute('aria-invalid'), e.value])(document.querySelector('[name="jiraUrl"]'))`);
    check('refuse: a refused value turns red and stays', invalid === 'true' && value === 'http://x', `${invalid} ${value}`);
  },
  async keep() {
    await load('notify'); // the field's section: a field of a hidden one takes no typing
    await type('keywords', 'abc');
    await js(`(e => { e.value = 'dark'; e.dispatchEvent(new Event('change', { bubbles: true })); })(document.querySelector('[name="theme"]'))`); // a save answer meanwhile
    await sleep(3500); // a status refresh meanwhile
    const [value, focused] = await js(`(e => [e.value, document.activeElement === e])(document.querySelector('[name="keywords"]'))`);
    check('keep: the field being typed in keeps its text', value === 'abc' && focused, `${value} ${focused}`);
  },
  async closeSaves() {
    await load('notify');
    await type('keywords', 'xyz');
    await js(`document.activeElement?.blur(); document.documentElement.classList.add('leaving')`); // what closeSettings() runs
    await sleep(400);
    check('closeSaves: closing saves the text typed', (await sets()).some(p => p.keywords === 'xyz'), JSON.stringify(await sets()));
  },
  async esc() {
    await load();
    await key('Escape');
    check('esc: Esc closes', (await calls()).some(c => c[0] === 'settings:close'));
  },
  async close() {
    await load();
    await js(`document.querySelector('[title="${T('toast.close')}"]').click()`);
    await sleep(200);
    check('close: ✕ closes', (await calls()).some(c => c[0] === 'settings:close'));
  },
  async at() {
    await load('ai');
    check('at: ?at=ai opens «ШІ»', (await js(`document.querySelector('h2')?.textContent`)) === T('set.sec.ai') && await shown(T('set.aiOff')));
    await load();
    check('at: no ?at opens «Загальне»', (await js(`document.querySelector('h2')?.textContent`)) === T('set.sec.general'));
  },
  async nav() {
    await load();
    await js(`__find(${JSON.stringify(T('set.sec.teams'))}).click()`);
    await sleep(200);
    check('nav: a section on the left opens on the right', (await js(`document.querySelector('h2')?.textContent`)) === T('set.sec.teams') && await shown(T('set.diag')));
  },
  async aiReady() {
    await load('notify');
    const on = await shown(T('set.triage'));
    await load('notify', { status: { ready: false } });
    check('aiReady: no ready AI hides the AI rows', on && !(await shown(T('set.triage'))) && await shown(T('set.groups')));
  },
  async aiOff() {
    await load('ai');
    const before = [await shown(T('set.aiOffNote')), await shown(T('set.webChat'))];
    await load('ai', { settings: { aiOff: true } });
    const after = [await shown(T('set.aiOffNote')), await shown(T('set.webChat'))];
    check('aiOff: «Do not use AI» hides the AI rows and shows its note', !before[0] && before[1] && after[0] && !after[1], JSON.stringify({ before, after }));
  },
  async models() {
    await load('ai');
    await js(`__find(${JSON.stringify(T('set.modelsCheck'))}).click()`);
    await sleep(150);
    const busy = [await shown(T('set.modelsChecking')), await js(`__find(${JSON.stringify(T('set.modelsCheck'))}).disabled`), await js(`!!document.querySelector('.spin')`)];
    await sleep(1200);
    const done = [await shown(T('set.modelsChecking')), await js(`__find(${JSON.stringify(T('set.modelsCheck'))}).disabled`)];
    check('models: «check models» shows the spinner till it answers', busy.every(Boolean) && !done[0] && !done[1], JSON.stringify({ busy, done }));
  },
  async styleLearn() {
    await load('replies');
    await js(`__find(${JSON.stringify(T('set.styleLearn'))}).click()`);
    await sleep(150);
    const busy = await shown(T('set.styleReading'));
    await sleep(1200);
    check('styleLearn: «learn my style» shows progress, then fills and saves', busy && await shown(T('set.styleDone')) && (await sets()).some(p => p.style === 'Коротко і по ділу.'));
  },
  async token() {
    const pwd = `(e => !!e && e.checkVisibility())(document.querySelector('input[type="password"]'))`;
    await load();
    const ok = [await shown(T('set.jiraTokenOk', { user: 'Test User' })), !(await js(pwd)), await shown(T('set.jiraTokenDelete'))];
    await load(undefined, { token: { user: 'Test User', other: true, bad: false } });
    const other = [await shown(T('set.jiraTokenOther')), await js(pwd)];
    await load(undefined, { token: { user: 'Test User', other: false, bad: true } });
    const bad = [await shown(T('set.jiraTokenRejected')), await js(pwd)];
    await load(undefined, { token: null });
    const none = [await js(pwd), !(await shown(T('set.jiraTokenDelete'))), !(await shown(T('set.jiraTokenOther')))];
    check('token: works / another address / refused / none', [...ok, ...other, ...bad, ...none].every(Boolean), JSON.stringify({ ok, other, bad, none }));
  },
  async note() {
    await load('notify');
    const short = T('set.triageShort'), full = T('set.triageNote');
    await js(`__find(${JSON.stringify(short)}).click()`);
    await sleep(100);
    const opened = await shown(full);
    await js(`__find(${JSON.stringify(full)}).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))`);
    await sleep(100);
    check('note: a short note opens its full text on click and closes on Enter', opened && await shown(short));
  },
  async frame() {
    await load();
    await js(`__stub.emit('frame', { top: 48, right: 138 })`);
    await sleep(100);
    const [framed, top, right] = await js(`[document.documentElement.classList.contains('framed'), document.documentElement.style.getPropertyValue('--frame-top'), document.documentElement.style.getPropertyValue('--frame-right')]`);
    check('frame: the window-top band follows main', framed && top === '48px' && right === '138px', `${framed} ${top} ${right}`);
  },
  async customAi() {
    await load('replies');
    const style = await shown(T('set.styleNote'));
    await load('replies', { status: { ready: false } });
    const styleOff = !(await shown(T('set.styleNote')));
    await load('ai');
    const own = [await shown(T('set.agent')), await shown(T('set.projectDir'))];
    await load('ai', { settings: { aiOff: true } });
    const ownOff = [!(await shown(T('set.agent'))), !(await shown(T('set.projectDir')))];
    check('customAi: rows of their own hide as their setting (style: no ready AI; agent, folder: AI off)', [style, styleOff, ...own, ...ownOff].every(Boolean),
      JSON.stringify({ style, styleOff, own, ownOff }));
  },
  async selfCheckFails() {
    await load('teams', { fail: ['teams:check'] });
    await js(`__find(${JSON.stringify(T('set.check'))}).click()`);
    await sleep(600);
    check('selfCheckFails: a failed check does not stay «checking»', !(await shown(T('set.checking'))));
  },
  async tokenEnterTwice() {
    await load(undefined, { token: null });
    await js(`(e => { e.value = 'tok'; e.dispatchEvent(new Event('input')); for (let i = 0; i < 2; i++) e.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); })(document.querySelector('input[type="password"]'))`);
    await sleep(600);
    const n = (await calls()).filter(c => c[0] === 'jira:tokenSet').length;
    check('tokenEnterTwice: Enter while saving sends the token once', n === 1, `${n} calls`);
  },
  async switchTruthy() {
    await load('notify', { settings: { groups: 'x' } }); // a hand-edited file: the app takes it as on
    check('switchTruthy: a switch whose value is not a boolean shows as the app takes it', await js(`document.querySelector('[name="groups"]').checked`));
  },
  async jiraLong() {
    await load();
    const long = `https://jira.example.com/${'a'.repeat(230)}`;
    await type('jiraUrl', long);
    await js(`document.activeElement.blur()`);
    await sleep(400);
    const [invalid, length] = await js(`(e => [e.getAttribute('aria-invalid'), e.value.length])(document.querySelector('[name="jiraUrl"]'))`);
    check('jiraLong: a too-long Jira address is refused in red, not cut', invalid === 'true' && length === long.length, `${invalid} ${length}`);
  },
  async fullScreen() {
    await load('notify');
    check('fullScreen: the full-screen row shows its value', (await js(`document.querySelector('[name="fullScreen"]').value`)) === 'urgent' && await shown(T('set.fullScreen')));
  },
  async statusSchedule() {
    await load();
    const row = await js(`['lunchFrom', 'lunchTo', 'offWorkFrom', 'offWorkTo'].map(n => document.querySelector('input[type="time"][name="' + n + '"]')?.value)
      .concat(['lunchStatus', 'offWorkStatus'].map(n => document.querySelector('select[name="' + n + '"]')?.options.length))`);
    check('statusSchedule: two windows with their times and four statuses each, in General', JSON.stringify(row) === JSON.stringify(['13:00', '14:00', '19:00', '09:00', 4, 4])
      && await shown(T('set.statusSchedule')), JSON.stringify(row));
    await js(`(e => { e.value = 'Away'; e.dispatchEvent(new Event('change', { bubbles: true })); })(document.querySelector('[name="lunchStatus"]'))`);
    await sleep(300);
    check('statusSchedule: a status picked is saved', (await sets()).some(p => p.lunchStatus === 'Away'), JSON.stringify(await sets()));
  },
  async poorNetVideo() {
    await load();
    const [on, after] = await js(`(e => [e?.checked, !!e && !!document.querySelector('[name="offWorkStatus"]')
      && !!(document.querySelector('[name="offWorkStatus"]').compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING)])(document.querySelector('[name="poorNetVideo"]'))`);
    check('poorNetVideo: the weak-connection switch is on, after the status schedule', on === true && after && await shown(T('set.poorNetVideo')), `${on} ${after}`);
  },
};
});
