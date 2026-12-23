// The bell's list in the panel: the texts first, then the page (App.vue) in place of the body.
import '../shared/panel.css';
import { createApp } from 'vue';
import App from './App.vue';
import { ready, t } from '../shared/i18n';
import { watchFrame } from '../shared/frame';

watchFrame();
await ready;
document.title = t('notices.head');
createApp(App).mount(document.body);
