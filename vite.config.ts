import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { paraglideVitePlugin } from '@inlang/paraglide-js';
import { themeHead } from './src/lib/theme';

// `--mode single` gera um único HTML (prévia); o build normal alimenta web e Capacitor.
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [
    paraglideVitePlugin({ project: './project.inlang', outdir: './src/paraglide', strategy: ['localStorage', 'preferredLanguage', 'baseLocale'], emitTsDeclarations: true }),
    // Tema em uma fonte: o <head> do tema (meta, --bg e script) sai de src/lib/theme.ts.
    { name: 'tema', transformIndexHtml: (html: string) => html.replace('<!--tema-->', themeHead()) },
    svelte(), ...(mode === 'single' ? [viteSingleFile()] : [])],
  build: { outDir: mode === 'single' ? 'dist-single' : 'dist', chunkSizeWarningLimit: 900 },
}));
