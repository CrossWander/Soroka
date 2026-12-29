// The tasks of Soroka's icon in the taskbar (src/taskbar.ts): what Windows is given, and what a start with one of them asks for.
import { expect, test, vi } from 'vitest';

const h = vi.hoisted(() => ({ packaged: true, id: '', tasks: [] as { arguments: string; title: string }[], logs: [] as string[], takes: true }));
vi.mock('electron', () => ({ app: { get isPackaged() { return h.packaged; }, setAppUserModelId: (id: string) => { h.id = id; }, setUserTasks: (t: never[]) => { h.tasks = t; return h.takes; } } }));
vi.mock('../src/base', () => ({ log: (s: string) => { h.logs.push(s); } }));
vi.mock('../src/i18n', () => ({ t: (k: string) => k }));
const { placeInArgv, taskbarTasks } = await import('../src/taskbar');
const pkg = (await import('../package.json')).default;

test.runIf(process.platform === 'win32')('each task starts Soroka with an argument it knows, under the id of its shortcuts', () => {
  taskbarTasks();
  expect(h.id).toBe(pkg.build.appId); // another one: the menu belongs to no icon
  expect(h.tasks.map(t => [t.title, placeInArgv(['Soroka.exe', '--allow-file-access-from-files', t.arguments])])).toEqual([['task.chat', 'chat'], ['task.meeting', 'meeting'], ['task.calendar', 'calendar']]);
  h.takes = false; taskbarTasks();
  expect(h.logs).toEqual(['taskbar: Windows did not take the tasks']);
});
test('a dev run writes none: they would be in the installed app\'s menu', () => {
  h.packaged = false; h.tasks = []; h.id = '';
  taskbarTasks();
  expect([h.tasks, h.id]).toEqual([[], '']);
});
test('any other argument asks for nothing', () => {
  for (const a of ['--open=', '--open=settings', '--open=chat2', 'chat', 'msteams:/l/chat/0/0?x=--open=chat']) expect(placeInArgv(['Soroka.exe', a])).toBeNull();
});
