// The sign-in card: the state first (state.ts listens at once), then the texts, then the page (App.vue) in place of the body.
import './signin.css';
import './state'; // first: main sends the state as the page loads, before the texts are in
import { createApp } from 'vue';
import App from './App.vue';
import { ready } from '../shared/i18n';

await ready;
createApp(App).mount(document.body);
