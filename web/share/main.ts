// The screen picker: the texts and the screens and windows first, then the page (App.vue) in place of the body.
import './share.css';
import { createApp } from 'vue';
import App from './App.vue';
import { invoke } from '../shared/bridge';
import { ready, t } from '../shared/i18n';

await ready;
document.title = t('share.title');
createApp(App, { sources: await invoke('share:sources') }).mount(document.body);
