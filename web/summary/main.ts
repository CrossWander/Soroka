// The panel's "Summary" tab: the texts and two settings first, then the page (App.vue) in place of the body.
import '../shared/panel.css';
import './summary.css';
import './preset'; // first: the preset may come before the texts
import { createApp } from 'vue';
import App from './App.vue';
import { invoke } from '../shared/bridge';
import { ready, t } from '../shared/i18n';
import { watchFrame } from '../shared/frame';

watchFrame();
await ready;
document.title = t('summary.title');
const { jiraUrl, summaryBackground } = await invoke('settings:get');
createApp(App, { jiraUrl, summaryBackground }).mount(document.body);
