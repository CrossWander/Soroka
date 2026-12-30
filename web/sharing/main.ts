// The controls of the user's own share: the texts and what is shared first, then the page (App.vue) in place of the body.
import { view } from './view'; // first: main may send while the texts are awaited
import { createApp } from 'vue';
import App from './App.vue';
import { invoke } from '../shared/bridge';
import { ready } from '../shared/i18n';

await ready;
view.value ??= await invoke('sharing:get');
createApp(App).mount(document.body);
