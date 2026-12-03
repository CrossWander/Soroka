// The panel's "Replies" tab: the texts and the Jira address first, then the page (App.vue) in place of the body.
import '../shared/panel.css';
import './drafts.css';
import { createApp } from 'vue';
import App from './App.vue';
import { invoke } from '../shared/bridge';
import { ready, t } from '../shared/i18n';
import { watchFrame } from '../shared/frame';

watchFrame();
await ready;
document.title = t('drafts.title');
const { jiraUrl } = await invoke('settings:get');
createApp(App, { jiraUrl }).mount(document.body);
