// The settings page: the texts first, then the page (App.vue) in place of the body.
import '../shared/styles.css';
import './settings.css';
import { createApp } from 'vue';
import App from './App.vue';
import { ready, t } from '../shared/i18n';
import { watchFrame } from '../shared/frame';
import { state } from './store';

setTimeout(() => document.documentElement.classList.add('ready'), 1000); // shown even if filling it failed
watchFrame();
await ready;
document.title = t('set.title');
state.footer = t('set.footer');
createApp(App).mount(document.body);
