// The call's compact window: the texts first, then the page (App.vue) in place of the body.
import './mini.css';
import './view'; // first: main sends the call as the page loads, before the texts are in
import { createApp } from 'vue';
import App from './App.vue';
import { ready } from '../shared/i18n';

await ready;
createApp(App).mount(document.body);
