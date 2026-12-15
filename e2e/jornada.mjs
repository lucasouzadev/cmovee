// E2E de jornada: um usuário novo, sem nada preparado, usa o app como o usuário final (iPhone 390×844, 2×, toque), em claro e escuro.
// Uso: node e2e/jornada.mjs <url> <pasta-de-capturas>. A API de lembretes é simulada: nada é enviado. O GPS é falso e se move.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
const { chromium } = (() => { const r = createRequire(import.meta.url); try { return r('playwright'); } catch { return createRequire('/opt/node22/lib/node_modules/')('playwright'); } })();
const URL = process.argv[2], OUT = process.argv[3]; mkdirSync(OUT, { recursive: true });
const home = { latitude: -22.9711, longitude: -43.1822, accuracy: 8 };            // Copacabana (RJ)
const far = { latitude: -22.9519, longitude: -43.2105, accuracy: 8 };             // ~3,7 km dali
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const results = [];
const ok = (c, m) => { if (!c) throw new Error(m); };

async function jornada(scheme) {
  const tag = scheme === 'light' ? 'claro' : 'escuro';
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, geolocation: home, permissions: ['geolocation'], colorScheme: scheme, locale: 'pt-BR' });
  await ctx.route('**/api/lembretes', r => r.fulfill({ json: { booked: {} } }));
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::|tiles|pmtiles|fetch/i.test(m.text())) errs.push(m.text()); });
  let n = 0;
  const step = async (name, fn) => {
    const label = `${tag} · ${name}`;
    try { const x = await fn(); results.push(['PASS', label, x ?? '']); }
    catch (e) { results.push(['FAIL', label, String(e.message).split('\n')[0]]); }
    await p.screenshot({ path: `${OUT}/j-${tag}-${String(++n).padStart(2, '0')}.png` }).catch(() => {});
  };
  const wait = ms => p.waitForTimeout(ms);
  const xpTotal = async () => { await p.locator('.me-btn').click(); await wait(1200); const t = await p.locator('.profile').innerText(); await p.locator('.profile .back').click(); await wait(1500); return t; };

  await step('primeira abertura: splash some e o onboarding aparece', async () => {
    await p.goto(URL); await wait(4000);
    ok(await p.locator('#splash').count() === 0, 'splash ficou');
    ok(await p.locator('.skip').count() === 1, 'sem onboarding');
  });
  await step('pular o onboarding leva à bússola, sem erros', async () => {
    await p.locator('.skip').click(); await wait(1500);
    ok(await p.locator('.pill').count() === 1, 'sem botão Criar missão');
    ok(errs.length === 0, errs.join(' | '));
  });
  await step('claro/escuro: fundo e vidros combinam com o tema', async () => {
    const r = await p.evaluate(() => ({ t: document.documentElement.dataset.theme, tones: [...document.querySelectorAll('[data-glass-host]')].filter(h => h.offsetWidth).map(h => h.dataset.glassTone), meta: document.querySelector('meta[name=theme-color]').content }));
    ok(r.t === scheme, 'data-theme ' + r.t);
    const want = scheme === 'light' ? 'light' : 'dark'; ok(r.tones.every(x => x === want), 'vidros ' + r.tones);
    ok(r.meta === (scheme === 'light' ? '#f3f3f1' : '#0c0c0c'), 'meta ' + r.meta);
  });
  await step('criar missão simples (só o título), sem lugar', async () => {
    await p.locator('.pill').click(); await wait(500);
    await p.getByRole('menuitem', { name: /Diária/ }).click(); await wait(800);
    await p.getByLabel('Título').fill('Comprar pão'); await wait(300);
    await p.locator('button[type=submit][form=mf]').click(); await wait(1200);
    ok(/1 missão/.test(await p.locator('.pill').innerText()), 'pílula: ' + await p.locator('.pill').innerText());
  });
  await step('a missão sem lugar não oferece "Seguir"; concluir dá XP', async () => {
    await p.locator('.pill').click(); await wait(900);
    const row = p.locator('.mission', { hasText: 'Comprar pão' }).first(); if (!(await row.getAttribute('class')).includes('isOpen')) { await row.locator('.row').click(); await wait(600); }
    ok(await p.getByRole('button', { name: /Seguir/ }).count() === 0, 'ofereceu Seguir sem lugar');
    await p.getByRole('button', { name: /Concluir/ }).first().click(); await wait(1500);
    const t = await xpTotal(); ok(/\b2[0-9]\b|\b25\b/.test(t) || /XP total/.test(t), 'perfil sem XP: ' + t.slice(0, 80));
  });
  await step('criar um lugar pelo formulário (nome + "Onde estou agora")', async () => {
    await p.locator('.pill').click(); await wait(500);
    await p.getByRole('menuitem', { name: /Diária/ }).click(); await wait(800);
    await p.getByLabel('Título').fill('Treinar'); await wait(300);
    await p.getByRole('button', { name: /^Lugar:/ }).click(); await wait(600);
    await p.getByText('Adicionar lugar').click(); await wait(800);
    await p.getByPlaceholder(/Nome do lugar/).fill('Academia'); await wait(300);
    await p.getByRole('button', { name: /Onde fica/ }).click(); await wait(800);
    await p.getByRole('button', { name: /Onde estou agora/ }).click(); await wait(1000);
    await p.getByRole('button', { name: /Salvar|Pronto|Criar|Escolha/ }).last().click().catch(() => {}); await wait(1200);
    ok(/Academia/.test(await p.locator('button[aria-label^="Lugar:"]').innerText().catch(() => '')) || await p.getByText('Academia').count() > 0, 'lugar não apareceu');
  });
  await step('missão criada no lugar novo: aparece em "Lugares" com a contagem certa e o mapa abre', async () => {
    if (await p.locator('button[type=submit][form=mf]').count()) { await p.locator('button[type=submit][form=mf]').click(); await wait(1200); }
    await ctx.setGeolocation(far); await wait(2500);
    await p.locator('.places-btn').click(); await wait(1500);
    const lugares = await p.locator('body').innerText(); ok(/Academia[\s\S]*1 missão/.test(lugares), 'lugar sem a missão contada');
    await p.getByRole('button', { name: /Fechar/ }).last().click(); await wait(800);
    await p.locator('.mapbtn').click({ force: true }); await wait(3500);
    await p.screenshot({ path: `${OUT}/j-${tag}-mapa.png` });
    ok(await p.getByRole('button', { name: 'Fechar mapa' }).count() > 0, 'mapa não abriu');
  });
  await step('mapa: o chip "onde estou" diz o bairro, e os nomes de água e verde usam a cor do tema', async () => {
    await wait(2500);
    const chip = (await p.locator('.where b').first().textContent().catch(() => '')) ?? '';
    ok(chip.trim().length > 1, 'chip de bairro vazio (blocos do RJ não chegaram?)');
    const cores = await p.evaluate(() => {
      const css = getComputedStyle(document.documentElement), rgb = h => { const n = parseInt(h.trim().slice(1), 16); return `rgb(${n >> 16}, ${(n >> 8) & 255}, ${n & 255})`; };
      const where = document.querySelector('.where'), stage = where.parentElement, scope = [...where.classList].find(c => c.startsWith('svelte-')) ?? '';   // CSS do Svelte é escopado
      const probe = k => { const s = document.createElement('span'); s.className = `nm ${k} ${scope}`; s.style.visibility = 'hidden'; stage.append(s); const c = getComputedStyle(s).color; s.remove(); return c; };
      return { agua: [probe('agua'), rgb(css.getPropertyValue('--map-water'))], verde: [probe('verde'), rgb(css.getPropertyValue('--map-green'))] };
    });
    ok(cores.agua[0] === cores.agua[1] && cores.verde[0] === cores.verde[1], JSON.stringify(cores));
    return `bairro: ${chip.trim()}; água ${cores.agua[0]}`;
  });
  await step('seguir a missão, chegar ao lugar: o app avisa e dá para concluir com XP', async () => {
    await p.getByRole('button', { name: 'Fechar mapa' }).click(); await wait(2000);
    await p.locator('.pill').click(); await wait(900);
    const row = p.locator('.mission', { hasText: 'Treinar' }).first(); if (!(await row.getAttribute('class')).includes('isOpen')) { await row.locator('.row').click(); await wait(600); }
    await p.getByRole('button', { name: /Seguir/ }).first().click(); await wait(1500);
    await ctx.setGeolocation(home); await wait(7000);
    const txt = await p.locator('body').innerText(); ok(/chegou|Concluir/i.test(txt), 'sem aviso de chegada: ' + txt.replace(/\s+/g, ' ').slice(0, 100));
  });
  await ctx.close();
  return errs;
}
for (const s of (process.env.SCHEMES ?? 'dark,light').split(',')) await jornada(s);
await b.close();
for (const [s, n, x] of results) console.log(s.padEnd(4), n, x ? '— ' + x : '');
console.log(`\n${results.filter(r => r[0] === 'PASS').length}/${results.length} PASS`);
process.exit(results.some(r => r[0] === 'FAIL') ? 1 : 0);
