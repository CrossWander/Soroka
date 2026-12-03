// The first-run guide: the texts and what the switches stand at first, then the page (App.vue) in place of the body.
import '../shared/styles.css';
import './guide.css';
import { createApp } from 'vue';
import App from './App.vue';
import { invoke } from '../shared/bridge';
import { ready, t } from '../shared/i18n';
import { watchFrame } from '../shared/frame';

setTimeout(() => document.documentElement.classList.add('ready'), 1000); // shown even if filling it failed
watchFrame();
await ready;
document.title = t('guide.title');
const state = await invoke('guide:get').catch(() => null);
createApp(App, { state }).mount(document.body);
requestAnimationFrame(() => document.documentElement.classList.add('ready'));
