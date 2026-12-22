import { mount } from 'svelte';
import './app.css';
import App from './App.svelte';
import { blockNative } from './lib/native';
import { bootObservability } from './lib/observability/boot';
bootObservability();
blockNative(document);
mount(App, { target: document.getElementById('app')! });
