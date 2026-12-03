// What Teams says of the user (settings.presence). Teams in a web page counts only input inside its own page and, 5 minutes
// without it, shows the user away even while they work in other apps. Once a minute Soroka gives the page that input:
// while the computer is in use, the way Teams desktop goes ('', the default), or always ('always'). A status the user set
// in Teams by hand wins over both: Teams keeps it until it expires.
import { powerMonitor } from 'electron';
import { settings } from './base';
import { status } from './main';
import { nudgePresence } from './teams';

setInterval(() => {
  if (status !== 'ready' || (settings.presence !== 'always' && powerMonitor.getSystemIdleState(60) !== 'active')) return;
  nudgePresence().catch(() => {}); // reloading: the next minute tries again
}, 60_000);
