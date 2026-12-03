// The message card: what main sends first (card.ts listens at once), then the texts, then the page (App.vue) in place of the body.
import './toast.css';
import './card'; // first: main sends the card as the page loads, before the texts are in
import { createApp } from 'vue';
import App from './App.vue';
import { ready } from '../shared/i18n';

await ready;
createApp(App).mount(document.body);
