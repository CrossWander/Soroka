// The tray icon's panel: the texts and what it shows first, then the page (App.vue) in place of the body.
import { view } from './view'; // first: main may send while the texts are awaited
import { createApp } from 'vue';
import '../shared/styles.css';
import App from './App.vue';
import { invoke } from '../shared/bridge';
import { ready } from '../shared/i18n';

await ready;
view.value ??= await invoke('tray:get');
createApp(App).mount(document.body);
