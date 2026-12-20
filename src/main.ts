import { mount } from 'svelte';
import './app.css';
import App from './App.svelte';
import { bootObservability } from './lib/observability/boot';
bootObservability();
mount(App, { target: document.getElementById('app')! });
