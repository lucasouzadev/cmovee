// `npm run e2e`: compila, sobe o preview, roda a interface e o backend, e desliga o que subiu. Código de saída ≠ 0 se algo falhar.
// Opções: --prod inclui as consultas (sem envio) ao site em produção.
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PORT = 5199, URL = `http://localhost:${PORT}/`, out = mkdtempSync(join(tmpdir(), 'cmovee-e2e-'));
const build = spawnSync('npm', ['run', 'build'], { stdio: 'inherit' });
if (build.status) process.exit(build.status);
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
let code = 0;
try {
  for (let i = 0; i < 40; i++) { try { if ((await fetch(URL)).ok) break; } catch { /* ainda subindo */ } await new Promise(r => setTimeout(r, 250)); }
  code |= spawnSync('node', ['e2e/ui.mjs', URL, out], { stdio: 'inherit' }).status ?? 1;
  code |= spawnSync('node', ['e2e/api.mjs', out, ...process.argv.slice(2)], { stdio: 'inherit' }).status ?? 1;
  console.log(`\nCapturas em ${out}`);
} finally { server.kill(); }
process.exit(code);
