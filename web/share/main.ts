// The screen picker: the texts and the screens and windows known so far first (state.ts), then the page (App.vue) in place of the body.
import './share.css';
import { createApp } from 'vue';
import App from './App.vue';
import { ready, t } from '../shared/i18n';
import { listed } from './state';

await Promise.all([ready, listed]);
document.title = t('share.title');
createApp(App).mount(document.body);
