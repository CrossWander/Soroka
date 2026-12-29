// The tasks in the menu of Soroka's icon in the taskbar and in Start (right click), as the Teams app has them: Windows starts Soroka
// with their argument, and the one running gets it (main.ts second-instance).
import { app } from 'electron';
import { log } from './base';
import { t } from './i18n';
import type { Place } from './teams';

const PLACES: Place[] = ['chat', 'meeting', 'calendar'], ARG = '--open=';
// a whole argument, and one of these alone: any program may start Soroka with others
export const placeInArgv = (argv: string[]) => PLACES.find(p => argv.includes(ARG + p)) ?? null;
// At the start and when the language changes. The id is the shortcuts' (package.json appId): under another one Windows gives the menu to no
// icon of theirs. A dev run writes none: it would be in the installed app's menu
export function taskbarTasks() {
  if (!app.isPackaged || process.platform !== 'win32') return;
  app.setAppUserModelId('local.soroka');
  if (!app.setUserTasks(PLACES.map(p => ({ program: process.execPath, arguments: ARG + p, iconPath: process.execPath, iconIndex: 0, title: t(`task.${p}`), description: '' })))) log('taskbar: Windows did not take the tasks');
}
