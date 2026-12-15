import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { paraglideVitePlugin } from '@inlang/paraglide-js';

// `--mode single` gera um único HTML (prévia); o build normal alimenta web e Capacitor.
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [
    paraglideVitePlugin({ project: './project.inlang', outdir: './src/paraglide', strategy: ['localStorage', 'preferredLanguage', 'baseLocale'], emitTsDeclarations: true }),
    svelte(), ...(mode === 'single' ? [viteSingleFile()] : [])],
  build: { outDir: mode === 'single' ? 'dist-single' : 'dist', chunkSizeWarningLimit: 900 },
}));
