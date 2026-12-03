// The incoming call card: the texts first, then the page (App.vue) in place of the body.
import './call.css';
import './ring'; // first: main sends the ring as the page loads, before the texts are in
import { createApp } from 'vue';
import App from './App.vue';
import { ready } from '../shared/i18n';

await ready;
createApp(App).mount(document.body);
