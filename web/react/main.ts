// The reactions window: the texts and the card's chat first, then the page (App.vue) in place of the body.
import './react.css';
import { createApp } from 'vue';
import App from './App.vue';
import { invoke } from '../shared/bridge';
import { ready, t } from '../shared/i18n';

await ready;
document.title = t('react.window');
const n = new URLSearchParams(location.search).get('n') ?? '';
const { title, recent } = await invoke('react:get', n);
createApp(App, { n, title, recent }).mount(document.body);
