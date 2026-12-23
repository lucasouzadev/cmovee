// Medição do mapa no navegador (lote 6, M4): quadros por segundo e memória com o mapa aberto no RJ.
// Uso: node scripts/medir-quadros.mjs <url>   (THROTTLE=4 deixa a CPU 4× mais lenta, como aparelho fraco)
// Atenção: aqui a GPU é software (SwiftShader), então os quadros são piores que num celular de verdade;
// o número serve para comparar lugares e versões, não como promessa de FPS.
import { createRequire } from 'node:module';
const { chromium } = (() => { const r = createRequire(import.meta.url); try { return r('playwright'); } catch { return createRequire('/opt/node22/lib/node_modules/')('playwright'); } })();
const URL = process.argv[2] ?? 'http://localhost:5199/', RATE = Number(process.env.THROTTLE ?? 1), SPEED = Number(process.env.SPEED ?? 0);   // SPEED (m/s): anel maior
const LUGARES = process.env.LUGARES ? JSON.parse(process.env.LUGARES) : { Copacabana: [-22.9711, -43.1822], Tijuca: [-22.9249, -43.2326], Barra: [-23.0004, -43.3659] };   // LUGARES='{"Nome":[lat,lon]}' troca a lista
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const rows = ['| Lugar | Velocidade | CPU | Mapa pronto (ms) | FPS parado | FPS arrastando | Heap JS (MB) |', '|---|---|---|---|---|---|---|'];
for (const [nome, [lat, lon]] of Object.entries(LUGARES)) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true, geolocation: { latitude: lat, longitude: lon, accuracy: 8 }, permissions: ['geolocation'], colorScheme: 'dark', locale: 'pt-BR' });
  await ctx.addInitScript(speed => {
    localStorage.setItem('bussola.intro.v1', 'true'); localStorage.setItem('bussola.vista.v1', '"bussola"');
    if (!speed) return;   // GPS do Playwright não tem velocidade: injeta, para medir o anel de quem anda rápido
    const g = navigator.geolocation, real = g.watchPosition.bind(g);
    g.watchPosition = (ok, err, o) => real(pos => ok({ timestamp: pos.timestamp, coords: { latitude: pos.coords.latitude, longitude: pos.coords.longitude, accuracy: pos.coords.accuracy, altitude: null, altitudeAccuracy: null, heading: 0, speed } }), err, o);
  }, SPEED);
  await ctx.route('**/api/lembretes', r => r.fulfill({ json: { booked: {} } }));
  const p = await ctx.newPage(), cdp = await ctx.newCDPSession(p);
  await cdp.send('Performance.enable');
  if (RATE > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: RATE });
  await p.goto(URL); await p.waitForTimeout(3000);
  const t0 = Date.now();
  await p.locator('.mapbtn').click({ force: true });
  await p.waitForSelector('.where b', { timeout: 60000 }).catch(() => {}); await p.screenshot({ path: process.env.SHOT ? process.env.SHOT + '-' + nome + '.png' : '/dev/null' }).catch(() => {});
  const ready = Date.now() - t0;
  await p.waitForTimeout(2000);
  const fps = () => p.evaluate(() => new Promise(res => { let n = 0; const t = performance.now(); const f = () => { n++; if (performance.now() - t < 3000) requestAnimationFrame(f); else res(n / 3); }; requestAnimationFrame(f); }));
  const idle = await fps();
  const box = await p.locator('.card[role=dialog]').boundingBox();
  const drag = (async () => { for (let i = 0; i < 30; i++) { await p.mouse.move(box.x + 195, box.y + 500); await p.mouse.down(); await p.mouse.move(box.x + 195 + (i % 2 ? 120 : -120), box.y + 380, { steps: 8 }); await p.mouse.up(); } })();
  const moving = await fps(); await drag;
  const m = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x => [x.name, x.value]));
  rows.push(`| ${nome} | ${SPEED} m/s | ${RATE}× | ${ready} | ${idle.toFixed(0)} | ${moving.toFixed(0)} | ${(m.JSHeapUsedSize / 1048576).toFixed(0)} |`);
  await ctx.close();
}
await b.close();
console.log(rows.join('\n'));
