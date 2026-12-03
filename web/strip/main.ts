// The strip over Teams: the texts and the app's state first, then the page (App.vue) in place of the body.
import './strip.css';
import { strip } from './state'; // the strip event is listened to from here on, before anything is awaited
import { createApp } from 'vue';
import App from './App.vue';
import { invoke } from '../shared/bridge';
import { ready } from '../shared/i18n';

await ready;
strip.value = await invoke('strip:get');
createApp(App).mount(document.body);
