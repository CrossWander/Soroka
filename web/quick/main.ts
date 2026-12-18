// The quick view of the chats during a call, over the main window's Teams while it loads (src/quickView.ts): the texts and
// the chats first, then the page (App.vue) in place of the body. quick:going: Teams has the chat, the page fades out.
import '../shared/panel.css';
import './quick.css';
import { createApp } from 'vue';
import App from './App.vue';
import { invoke, on } from '../shared/bridge';
import { ready, t } from '../shared/i18n';

on('quick:going', () => document.documentElement.classList.add('going')); // listened to before anything is awaited
await ready;
document.title = t('quick.chip');
const state = await invoke('quick:get');
// Teams' own styles (quickView.ts keepLook) over the measured defaults of quick.css: CSS variables with plain values only
for (const [k, v] of Object.entries(state?.look?.vars ?? {})) if (/^--[a-z-]+$/.test(k) && /^[\w\s#(),.%'"-]*$/.test(v)) document.documentElement.style.setProperty(k, v);
createApp(App, { chats: state?.chats ?? [], first: state?.open ?? '', look: state?.look, band: state?.band ?? 16 }).mount(document.body);
