import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { sentryVitePlugin } from '@sentry/vite-plugin';
import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { paraglideVitePlugin } from '@inlang/paraglide-js';
import { themeHead } from './src/lib/theme';

// Observability (docs/specs/2026-12-20-observability.md). Environment: Vercel's VERCEL_ENV, or APP_ENV for a
// Capacitor build made by hand; anything but `production` is `preview`.
const appEnv = (process.env.VERCEL_ENV ?? process.env.APP_ENV) === 'production' ? 'production' : 'preview';
function shortSha(): string {
  const sha = process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.GITHUB_SHA;
  if (sha) return sha.slice(0, 7);
  try { return execSync('git rev-parse --short=7 HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return 'local'; }
}
const version = (JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }).version;
const release = `cmovee-web@${version}+${shortSha()}`;
// Source maps are built only to upload them, then deleted: none is published.
const sentryToken = process.env.SENTRY_AUTH_TOKEN;

// `--mode single` gera um único HTML (prévia); o build normal alimenta web e Capacitor.
export default defineConfig(({ mode }) => ({
  base: './',
  define: { __APP_ENV__: JSON.stringify(appEnv), __APP_RELEASE__: JSON.stringify(release) },
  plugins: [
    paraglideVitePlugin({ project: './project.inlang', outdir: './src/paraglide', strategy: ['localStorage', 'preferredLanguage', 'baseLocale'], emitTsDeclarations: true }),
    // Tema em uma fonte: o <head> do tema (meta, --bg e script) sai de src/lib/theme.ts.
    { name: 'tema', transformIndexHtml: (html: string) => html.replace('<!--tema-->', themeHead()) },
    svelte(), ...(mode === 'single' ? [viteSingleFile()] : []),
    sentryVitePlugin({
      org: 'lucasouza', project: 'cmovee-web', authToken: sentryToken, disable: !sentryToken || mode === 'single', telemetry: false,
      release: { name: release }, sourcemaps: { filesToDeleteAfterUpload: ['dist/**/*.map'] },
    })],
  build: { outDir: mode === 'single' ? 'dist-single' : 'dist', chunkSizeWarningLimit: 900, sourcemap: sentryToken && mode !== 'single' ? 'hidden' : false },
}));
