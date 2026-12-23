// E2E da interface (Chromium, 390×844, toque). Uso: node e2e/ui.mjs <url> <pasta-de-capturas>. Precisa do pacote `playwright`
// (instalado globalmente, ou em NODE_PATH). A API de lembretes é simulada: nada é enviado.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
const req = createRequire(import.meta.url);
const load = () => { try { return req('playwright'); } catch { return createRequire('/opt/node22/lib/node_modules/')('playwright'); } };
const { chromium } = load();
const URL = process.argv[2], OUT = process.argv[3]; mkdirSync(OUT, { recursive: true });
const me = { latitude: -23.5614, longitude: -46.6559 };
const results = [];
const ONLY = process.env.ONLY ? new RegExp(process.env.ONLY) : null;   // ONLY='UI 5c' roda só os testes cujo nome casa
const t = async (name, fn) => { if (ONLY && !ONLY.test(name)) return; try { const extra = await fn(); results.push(['PASS', name, extra ?? '']); } catch (e) { results.push(['FAIL', name, String(e.message).split('\n')[0]]); } };
const ok = (c, m) => { if (!c) throw new Error(m); };
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const D = 864e5;
const defs = [
  { id: 'w', name: 'Trabalho', iconName: 'briefcase', icon: 'M2 2h20v20H2z', color: '#4aa8ff' }, { id: 'h', name: 'Casa', iconName: 'house', icon: 'M2 2h20v20H2z', color: '#ffd00d' },
  { id: 'g', name: 'Academia', iconName: 'barbell', icon: 'M2 2h20v20H2z', color: '#ff3c82' }, { id: 'm', name: 'Mercado', iconName: 'basket', icon: 'M2 2h20v20H2z', color: '#ff9f2e' }];
const pos = { w: { lat: me.latitude - 0.002, lon: me.longitude }, h: { lat: me.latitude + 0.0006, lon: me.longitude }, g: { lat: me.latitude + 0.002, lon: me.longitude + 0.001 }, m: { lat: me.latitude, lon: me.longitude + 0.004 } };
async function ctxWith(seed = {}, opts = {}) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true, geolocation: me, permissions: ['geolocation'], colorScheme: 'dark', locale: 'pt-BR', ...opts });
  await ctx.addInitScript(([seed]) => { for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, JSON.stringify(v)); }, [seed]);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::|tiles|pmtiles|fetch/i.test(m.text())) errs.push(m.text()); });
  return { ctx, p, errs };
}
const mk = (id, title, placeId, hours, priority, status, extra = {}) => ({ id, title, notes: '', placeId, due: Date.now() + hours * 36e5, conditions: [], status, priority, ...extra });
const base = (extra = {}) => ({ 'bussola.vista.v1': 'bussola', 'bussola.intro.v1': true, 'bussola.nome.v1': 'Mira Kim', 'bussola.lugares-defs.v1': defs, 'bussola.lugares.v1': pos, ...extra });
const lembretes = async ctx => { await ctx.route('**/api/lembretes', r => r.fulfill({ json: { booked: {} } })); };
const mo = async p => { const h = p.getByRole('button', { name: /^Mais opções/ }); if (await h.count() && (await h.getAttribute('aria-expanded')) === 'false') { await h.click(); await p.waitForTimeout(500); } };   // o formulário novo guarda prazo, prioridade e condições em "Mais opções"

// ---------- 1. primeira abertura ----------
await t('UI 1 · primeira abertura limpa: sem erros, splash some, bússola desenha', async () => {
  const { ctx, p, errs } = await ctxWith({});
  await p.goto(URL); await p.waitForTimeout(3500);
  ok(await p.locator('#splash, .splash').count() === 0, 'splash continua no DOM');
  const onboard = await p.locator('.skip').count();
  ok(errs.length === 0, 'erros: ' + errs.join(' | '));
  await p.screenshot({ path: OUT + '/e1-first.png' }); await ctx.close();
  return onboard ? 'onboarding visível' : 'sem onboarding';
});
await t('UI 1b · onboarding: "Pular" leva à bússola e lembra a escolha', async () => {
  const { ctx, p } = await ctxWith({}); await p.goto(URL); await p.waitForTimeout(3000);
  await p.locator('.skip').click(); await p.waitForTimeout(800);
  ok(await p.locator('.skip').count() === 0, 'onboarding não fechou');
  await p.reload(); await p.waitForTimeout(2500);
  ok(await p.locator('.skip').count() === 0, 'onboarding voltou após recarregar'); await ctx.close();
});

// ---------- 2. perfil ----------
const done = Array.from({ length: 9 }, (_, i) => mk('x' + i, 'Feita ' + i, ['w', 'h', 'g'][i % 3], 0, 2, 'done', { doneAt: Date.now() - i * D - 36e5, xp: 25, due: Date.now() - i * D }));
// Um bônus antigo deixa o XP em 300 (nível 3 vai até 449): concluir +60 nos testes não sobe de nível, e o aviso de nível não cobre a tela no meio do teste.
const bonus = mk('xb', 'Bônus antigo', 'w', 0, 2, 'done', { doneAt: Date.now() - 9 * D, xp: 75, due: Date.now() - 9 * D });
const trailSeed = [mk('a', 'Reunião com o time', 'w', 3, 3, 'active', { step: 1 }), mk('b', 'Treino de pernas', 'g', 5, 2, 'open', { step: 2 }), mk('c', 'Comprar frutas', 'm', 8, 1, 'open'), mk('d', 'Pagar a conta de luz', 'h', -2, 2, 'open'), ...done, bonus];
await t('UI 2 · perfil: stats, 11 adesivos (4 ganhos), globo tramado, sem neon/anel/barra', async () => {
  const { ctx, p } = await ctxWith(base({ 'bussola.vista.v1': 'perfil', 'bussola.missoes.v1': trailSeed })); await lembretes(ctx);
  await p.goto(URL); await p.waitForTimeout(3000);
  const n = await p.locator('.badge').count(); ok(n === 11, 'adesivos: ' + n);
  const got = await p.locator('.badge.got').count(); ok(got >= 3, 'ganhos: ' + got);
  ok(await p.locator('.badge svg').count() >= 11, 'sem SVG de adesivo');
  ok(await p.locator('.avatar .ring, .avatar circle[data-dot]').count() === 0, 'anel pontilhado ainda existe');
  const bar = await p.evaluate(() => getComputedStyle(document.querySelector('.profile')).scrollbarWidth); ok(bar === 'none', 'scrollbar: ' + bar);
  const ink = await p.evaluate(() => { const c = document.querySelector('.cover canvas'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let k = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) k++; return k / (c.width * c.height); });
  ok(ink > 0.05 && ink < 0.7, 'densidade do cover: ' + ink.toFixed(2));
  await p.screenshot({ path: OUT + '/e2-profile.png' }); await ctx.close(); return 'cover ' + (ink * 100).toFixed(0) + '% tinta';
});
await t('UI 2a · foto no perfil: avatar em meio-tom na resolução do aparelho; o cover é só uma textura curta e esmaecida', async () => {
  const { ctx, p } = await ctxWith({}); await lembretes(ctx);
  const photo = await p.evaluate(() => { const c = document.createElement('canvas'); c.width = c.height = 300; const g = c.getContext('2d'); g.fillStyle = '#789'; g.fillRect(0, 0, 300, 300);
    const gr = g.createRadialGradient(120, 130, 10, 150, 150, 100); gr.addColorStop(0, '#f2d0b0'); gr.addColorStop(1, '#8a5a3a'); g.fillStyle = gr; g.beginPath(); g.ellipse(150, 150, 80, 100, 0, 0, 7); g.fill();
    g.fillStyle = '#222'; for (const x of [120, 180]) { g.beginPath(); g.ellipse(x, 135, 12, 6, 0, 0, 7); g.fill(); } g.strokeStyle = '#822'; g.lineWidth = 6; g.beginPath(); g.arc(150, 185, 28, 0.2, 2.9); g.stroke(); return c.toDataURL('image/jpeg', 0.9); });
  await ctx.close();
  const { ctx: c2, p: p2 } = await ctxWith(base({ 'bussola.vista.v1': 'perfil', 'bussola.avatar.v1': photo, 'bussola.missoes.v1': trailSeed })); await lembretes(c2);
  await p2.goto(URL); await p2.waitForTimeout(3000);
  const stat = sel => p2.evaluate(s => { const c = document.querySelector(s); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let on = 0, white = 0, n = 0; for (let i = 0; i < d.length; i += 4) { n++; if (d[i + 3]) { on++; if (d[i] > 200) white++; } } return { w: c.width, h: c.height, on: on / n, white: white / n }; }, sel);
  const cover = await stat('.cover canvas'), face = await stat('.face canvas');
  ok(cover.on > 0.05 && cover.on < 0.95 && cover.h < 120, 'cover sem meio-tom (tinta ' + cover.on.toFixed(2) + ')');
  ok(face.w === face.h && face.w >= 100, 'avatar não está na resolução da tela: ' + face.w + '×' + face.h);
  ok(face.white > 0.1 && face.white < 0.9, 'avatar sem as duas tintas: branco ' + face.white.toFixed(2));
  await p2.screenshot({ path: OUT + '/e2a-photo.png' }); await c2.close(); return `avatar ${face.w}px, ${(face.white * 100).toFixed(0)}% claro; cover ${(cover.on * 100).toFixed(0)}% tinta`;
});
await t('UI 2b · perfil: rolar a prateleira e a página não mostra barra', async () => {
  const { ctx, p } = await ctxWith(base({ 'bussola.vista.v1': 'perfil', 'bussola.missoes.v1': trailSeed })); await p.goto(URL); await p.waitForTimeout(2500);
  const s = await p.evaluate(() => { const e = document.querySelector('.shelf'); return [getComputedStyle(e).scrollbarWidth, e.scrollWidth > e.clientWidth]; });
  ok(s[0] === 'none' && s[1], 'prateleira ' + s.join(',')); await ctx.close();
});

// ---------- 3. e-mail no perfil ----------
const mailOk = { email: 'a@b.co', proof: 'PROVA', proofEmail: 'a@b.co' };
await t('UI 3 · e-mail confirmado fica fechado; Alterar abre; digitar não fecha; sair com e-mail válido fecha', async () => {
  const { ctx, p } = await ctxWith(base({ 'bussola.vista.v1': 'perfil', 'bussola.email.v2': mailOk, 'bussola.missoes.v1': trailSeed })); await lembretes(ctx);
  await p.goto(URL); await p.waitForTimeout(2500);
  await p.getByRole('tab', { name: 'Ajustes' }).click(); await p.waitForTimeout(400);
  ok(await p.locator('.mail.shut').count() === 1, 'campo não está fechado');
  ok(await p.locator('input.mail').count() === 0, 'input exposto');
  await p.locator('.mail.shut').click({ position: { x: 20, y: 10 } }); await p.waitForTimeout(200);
  ok(await p.locator('input.mail').count() === 0, 'tocar no texto abriu a edição');
  await p.getByRole('button', { name: 'Alterar e-mail' }).click(); await p.waitForTimeout(300);
  ok(await p.locator('input.mail').evaluate(e => e === document.activeElement), 'input sem foco');
  await p.locator('input.mail').fill('novo@x.co'); await p.waitForTimeout(150);
  ok(await p.locator('input.mail').count() === 1, 'fechou durante a digitação');
  await p.locator('input.mail').press('Enter'); await p.waitForTimeout(300);
  ok(await p.locator('.mail.shut').count() === 1, 'não fechou ao confirmar'); 
  const txt = await p.locator('.mail.shut span').innerText(); ok(txt === 'novo@x.co', 'texto: ' + txt);
  await p.screenshot({ path: OUT + '/e3-mail.png' }); await ctx.close();
});
await t('UI 3b · e-mail novo: pedir confirmação chama a API e mostra "Link enviado"', async () => {
  const { ctx, p } = await ctxWith(base({ 'bussola.vista.v1': 'perfil', 'bussola.missoes.v1': trailSeed })); const calls = [];
  await ctx.route('**/api/lembretes', r => { const j = JSON.parse(r.request().postData() ?? '{}'); calls.push(j.action ?? 'agenda'); r.fulfill({ json: j.action === 'confirm' ? { sent: true } : { booked: {} } }); });
  await p.goto(URL); await p.waitForTimeout(2500); await p.getByRole('tab', { name: 'Ajustes' }).click();
  await p.getByLabel('E-mail para lembretes de prazo').fill('teste@ex.co'); await p.getByLabel('E-mail para lembretes de prazo').press('Enter'); await p.waitForTimeout(400);
  await p.getByRole('button', { name: 'Enviar link de confirmação' }).click(); await p.waitForTimeout(600);
  ok(await p.getByRole('button', { name: 'Link enviado' }).count() === 1, 'sem "Link enviado"'); ok(calls.includes('confirm'), 'API não chamada: ' + calls); await ctx.close();
});

// ---------- 4. tarefas e trilha ----------
const ids = async p => p.locator('.stop .row b:not(.n)').allInnerTexts();
const openTrail = async p => { await p.locator('.tasks .row').first().click(); await p.waitForTimeout(500); await p.locator('.tasks .trail-link').click(); await p.waitForTimeout(600); };
await t('UI 4 · trilha: folha própria; ordenar, pôr da lista, tirar; formulário sem chip de trilha', async () => {
  const { ctx, p } = await ctxWith(base({ 'bussola.vista.v1': 'perfil', 'bussola.missoes.v1': trailSeed })); await lembretes(ctx);
  await p.goto(URL); await p.waitForTimeout(2500); await openTrail(p);
  let t0 = await ids(p); ok(t0.join('|') === 'Reunião com o time|Treino de pernas', 'trilha inicial: ' + t0);
  await p.getByRole('button', { name: 'Descer na trilha' }).first().click(); await p.waitForTimeout(250);
  t0 = await ids(p); ok(t0.join('|') === 'Treino de pernas|Reunião com o time', 'após descer: ' + t0);
  await p.getByRole('button', { name: /^Pôr .* na trilha$/ }).first().click(); await p.waitForTimeout(250);
  ok((await ids(p)).length === 3, 'pôr da lista: ' + (await ids(p)).length);
  await p.getByRole('button', { name: 'Tirar da trilha' }).last().click(); await p.waitForTimeout(250);
  ok((await ids(p)).length === 2, 'tirar'); await p.screenshot({ path: OUT + '/e4-trail.png' });
  await p.keyboard.press('Escape'); await p.waitForTimeout(400);
  ok(await p.locator('.tasks .add').evaluate(e => getComputedStyle(e).boxShadow === 'none'), 'botão Nova ainda tem sombra/neon');
  await p.locator('.tasks .add').click(); await p.waitForTimeout(600);
  ok(await p.locator('form .chip.trail').count() === 0, 'chip de trilha no formulário'); await ctx.close();
});
await t('UI 4b · trilha: parada só de hoje "aqui agora" e "marcar no mapa"; não vira lugar salvo', async () => {
  const { ctx, p } = await ctxWith(base({ 'bussola.vista.v1': 'perfil', 'bussola.missoes.v1': trailSeed })); await lembretes(ctx);
  await p.goto(URL); await p.waitForTimeout(3000); await openTrail(p);
  await p.getByLabel('Parada só de hoje').fill('Buscar encomenda');
  await p.getByRole('radio', { name: 'Aqui agora' }).click(); await p.getByRole('button', { name: 'Pôr na trilha' }).click(); await p.waitForTimeout(500);
  let t0 = await ids(p); ok(t0.at(-1) === 'Buscar encomenda', 'aqui agora: ' + t0);
  ok(await p.locator('.stop small', { hasText: 'Só hoje' }).count() === 1, 'sem marca "só hoje"');
  await p.getByLabel('Parada só de hoje').fill('Deixar a chave');
  await p.getByRole('radio', { name: 'Marcar no mapa' }).click(); await p.waitForSelector('.card .marking', { timeout: 30000 }); await p.waitForTimeout(3000);
  ok(await p.getByRole('button', { name: 'Usar este ponto' }).isDisabled(), 'confirmar sem ponto');
  await p.mouse.click(250, 330); await p.waitForTimeout(500);
  ok(await p.locator('.card svg.spot').count() === 1, 'sem marcador no toque'); ok(await p.locator('.card polyline.road').count() === 0, 'rota aparece ao marcar'); await p.screenshot({ path: OUT + '/e4b-mark.png' });
  await p.getByRole('button', { name: 'Usar este ponto' }).click(); await p.waitForTimeout(900);
  ok(await p.locator('.card').count() === 0, 'mapa não fechou');
  ok(await p.getByRole('radio', { name: 'Ponto marcado' }).getAttribute('aria-checked') === 'true', 'ponto não ficou marcado');
  await p.getByRole('button', { name: 'Pôr na trilha' }).click(); await p.waitForTimeout(500);
  t0 = await ids(p); ok(t0.at(-1) === 'Deixar a chave' && t0.length === 4, 'marcar no mapa: ' + t0);
  const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('bussola.lugares-defs.v1')).filter(d => d.until).length); ok(saved === 2, 'lugares só de hoje: ' + saved);
  await p.screenshot({ path: OUT + '/e4b-trail.png' }); await ctx.close(); return t0.join(' → ');
});

// ---------- 5. mapa ----------
const touchOf = async (ctx, p) => { const cdp = await ctx.newCDPSession(p); return (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((q, i) => ({ x: q[0], y: q[1], id: i })) }); };
await t('UI 5 · mapa: giro dos dedos acompanha o sentido; N volta; sem rastro', async () => {
  const { ctx, p } = await ctxWith(base({ 'bussola.missoes.v1': trailSeed })); await lembretes(ctx);
  await p.goto(URL); await p.waitForSelector('.mapbtn', { timeout: 30000 }); await p.waitForTimeout(1500); await p.locator('.mapbtn').click(); await p.waitForTimeout(3500);
  const touch = await touchOf(ctx, p);
  const ang = async () => p.evaluate(() => { const m = /rotate\((-?[\d.]+)deg\)/.exec(document.querySelector('.card .needle').style.transform); return +m[1]; });
  const cx = 195, cy = 420, r = 90, at = a => [[cx + r * Math.cos(a), cy + r * Math.sin(a)], [cx - r * Math.cos(a), cy - r * Math.sin(a)]];
  const spin = async sign => { await touch('touchStart', at(0)); for (let i = 1; i <= 12; i++) { await touch('touchMove', at(sign * i * (Math.PI / 3) / 12)); await p.waitForTimeout(30); } await touch('touchEnd', []); await p.waitForTimeout(300); };
  const a0 = await ang(); await spin(+1); const a1 = await ang();     // sentido horário na tela (y para baixo)
  const dcw = ((a1 - a0 + 540) % 360) - 180;
  await spin(-1); await spin(-1); const a2 = await ang(); const dccw = ((a2 - a1 + 540) % 360) - 180;
  ok(dcw > 40 && dcw < 80, 'horário moveu agulha ' + dcw.toFixed(0) + '° (esperado ≈ +60: o conteúdo gira junto)');
  ok(dccw < -80, 'anti-horário moveu ' + dccw.toFixed(0) + '°');
  ok(await p.locator('.card polyline.trail').count() === 0, 'rastro ainda existe');
  await p.locator('.card .north').click(); await p.waitForTimeout(400); ok(Math.abs(await ang()) < 1.5, 'N não voltou');
  await ctx.close(); return `horário ${dcw.toFixed(0)}°, anti-horário ${dccw.toFixed(0)}°`;
});
await t('UI 5b · mapa: seguindo uma missão só mostra o pino dela e o da próxima parada', async () => {
  const { ctx, p } = await ctxWith(base({ 'bussola.missoes.v1': trailSeed })); await lembretes(ctx);
  await p.goto(URL); await p.waitForSelector('.mapbtn', { timeout: 30000 }); await p.waitForTimeout(1500); await p.locator('.mapbtn').click(); await p.waitForTimeout(3500);
  const pins = async () => (await p.locator('.card .pin').evaluateAll(es => es.map(e => e.getAttribute('aria-label').split(',')[0]))).sort();
  const a = await pins(); ok(a.join() === 'Academia,Trabalho', 'pinos: ' + a);
  await p.screenshot({ path: OUT + '/e5-map.png' }); await ctx.close(); return a.join(' + ');
});
await t('UI 5c · concluir a parada ativa puxa a próxima da trilha; "Desfazer" devolve', async () => {
  const { ctx, p } = await ctxWith(base({ 'bussola.missoes.v1': trailSeed })); await lembretes(ctx);
  await p.goto(URL); await p.waitForSelector('.mapbtn', { timeout: 30000 }); await p.waitForTimeout(1500); await p.locator('.mapbtn').click(); await p.waitForTimeout(3500);
  await p.locator('.card .pin[aria-label^="Trabalho"]').click({ timeout: 5000 }).catch(async e => { await p.screenshot({ path: OUT + '/e5c-fail.png' }); throw e; }); await p.waitForTimeout(700);
  await p.screenshot({ path: OUT + '/e5c-panel.png' });
  await p.getByRole('button', { name: /^Concluir/ }).first().click({ timeout: 5000 }); await p.waitForTimeout(900);
  const notice = p.locator('.notice'); ok(await notice.count() === 1, 'sem aviso'); ok(await notice.getAttribute('data-glass-skip') !== null, 'aviso sem data-glass-skip');
  const body = await notice.innerText(); ok(/próxima/i.test(body), 'aviso não cita a próxima: ' + body.replace(/\n/g, ' '));
  const pins = (await p.locator('.card .pin').evaluateAll(es => es.map(e => e.getAttribute('aria-label').split(',')[0]))).sort(); ok(pins.includes('Academia'), 'pinos após concluir: ' + pins);
  await notice.getByRole('button', { name: 'Desfazer' }).click(); await p.waitForTimeout(700);
  const back = (await p.locator('.card .pin').evaluateAll(es => es.map(e => e.getAttribute('aria-label').split(',')[0]))).sort(); ok(back.join() === 'Academia,Trabalho', 'após desfazer: ' + back);
  await ctx.close(); return 'aviso: ' + body.replace(/\n/g, ' · ');
});

// ---------- 5d. desistir e condições ----------
await t('UI 5d · desistir perto do objetivo pede confirmação e dá metade do XP', async () => {
  const seed = [mk('k', 'Regar as plantas', 'h', 4, 2, 'active'), ...done];
  const { ctx, p } = await ctxWith(base({ 'bussola.missoes.v1': seed })); await lembretes(ctx);
  await p.goto(URL); await p.waitForSelector('.mapbtn', { timeout: 30000 }); await p.waitForTimeout(1500); await p.locator('.mapbtn').click(); await p.waitForTimeout(3500);
  ok(await p.locator('.card .here').count() === 1, 'sem "Você está aqui" a 67 m da Casa');
  ok(await p.locator('.card .pin[aria-label^="Casa"]').count() === 0, 'pino da Casa continua sobre você');
  await p.locator('.card .here .tag').click(); await p.waitForTimeout(700);
  await p.getByRole('button', { name: 'Desistir' }).click(); await p.waitForTimeout(300);
  const arm = await p.locator('.slide .text').innerText(); ok(/desistir · \+\d+ XP/.test(arm), 'trilho: ' + arm);
  ok(await p.locator('.notice').count() === 0, 'fechou no primeiro toque');
  const k = await p.locator('.slide .knob').boundingBox(), tr = await p.locator('.slide').boundingBox();
  await p.mouse.move(k.x + 24, k.y + 24); await p.mouse.down(); await p.mouse.move(k.x + 80, k.y + 24, { steps: 4 }); await p.mouse.up(); await p.waitForTimeout(600);
  ok(await p.locator('.notice').count() === 0, 'meio caminho já confirmou');
  await p.mouse.move(k.x + 24, k.y + 24); await p.mouse.down(); await p.mouse.move(tr.x + tr.width - 20, k.y + 24, { steps: 10 }); await p.mouse.up(); await p.waitForTimeout(900);
  const body = await p.locator('.notice').innerText(); ok(/desistiu/i.test(body) && /metade/i.test(body), 'aviso: ' + body.replace(/\n/g, ' '));
  await ctx.close(); return arm;
});
await t('UI 5e · condições: frase-resumo, e "só depois de" explica quando não há outra missão', async () => {
  const { ctx, p } = await ctxWith(base({ 'bussola.vista.v1': 'perfil', 'bussola.missoes.v1': [] })); await lembretes(ctx);
  await p.goto(URL); await p.waitForTimeout(2000); await p.locator('.tasks .row').click(); await p.waitForTimeout(400);
  await p.locator('.add').click(); await p.waitForTimeout(600);
  await mo(p);
  await p.getByRole('button', { name: /^Condições/ }).click(); await p.waitForTimeout(200);
  ok(await p.getByText('crie outra missão primeiro').count() === 0, 'explicação do encadeamento ainda aparece');
  ok((await p.locator('.acc .acc .head em').innerText()) === 'Sempre liberada', 'resumo inicial');
  await p.locator('label.check:has(input.cb) input').first().check(); await p.getByRole('button', { name: 'seg' }).click(); await p.waitForTimeout(150);
  const r = await p.locator('.acc .acc .head em').innerText(); ok(r === 'Libera seg · 8h–18h', 'resumo: ' + r);
  await p.screenshot({ path: OUT + '/e5e-conds.png' }); await ctx.close(); return r;
});

await t('UI 5f · rota: seguindo, a linha vai pelas ruas na bússola e no mapa; pinos em gota 3D', async () => {
  const { ctx, p } = await ctxWith(base({ 'bussola.missoes.v1': trailSeed })); await lembretes(ctx);
  await p.goto(URL); await p.waitForSelector('.mapbtn', { timeout: 30000 }); await p.waitForTimeout(2500);
  const nc = (await p.locator('polyline.road').first().getAttribute('points').catch(() => '') || '').trim().split(/\s+/).length;
  ok(nc >= 3, 'bússola sem rota pelas ruas: ' + nc + ' pontos');
  await p.locator('.mapbtn').click(); await p.waitForTimeout(3500);
  await p.locator('.card .north').click(); await p.waitForTimeout(1200);   // o mapa abre virado para a rua; o teste mede com o norte em cima
  const nm = (await p.locator('.card polyline.road').getAttribute('points').catch(() => '') || '').trim().split(/\s+/).length;
  ok(nm >= 3, 'mapa sem rota: ' + nm + ' pontos'); ok(await p.locator('.card line.route').count() === 0, 'linha reta ainda aparece');
  ok(await p.locator('.card .pin svg.drop').count() === await p.locator('.card .pin').count(), 'pino sem gota 3D');
  await p.screenshot({ path: OUT + '/e5f-route.png' }); await ctx.close(); return `bússola ${nc} pts, mapa ${nm} pts`;
});
await t('UI 5g · pino de lugar concluído hoje ganha ✓ e apaga', async () => {
  const seed = [mk('o', 'Comprar frutas', 'm', 8, 1, 'open'), mk('z', 'Treino', 'g', 0, 2, 'done', { doneAt: Date.now() - 6e5, xp: 25 })];
  const { ctx, p } = await ctxWith(base({ 'bussola.missoes.v1': seed })); await lembretes(ctx);
  await p.goto(URL); await p.waitForSelector('.mapbtn', { timeout: 30000 }); await p.waitForTimeout(1500); await p.locator('.mapbtn').click(); await p.waitForTimeout(3500);
  const d = await p.locator('.card .pin.done').evaluateAll(es => es.map(e => e.getAttribute('aria-label')));
  ok(d.length === 1 && /^Academia.*concluído/.test(d[0]), 'concluídos: ' + d);
  await ctx.close(); return d[0];
});

// ---------- 5h. componentes de vidro ----------
await t('UI 5h · abas: a lente vai até a aba escolhida (clique e setas)', async () => {
  const { ctx, p } = await ctxWith(base({ 'bussola.vista.v1': 'perfil', 'bussola.missoes.v1': trailSeed })); await lembretes(ctx);
  await p.goto(URL); await p.waitForTimeout(2500);
  const lens = async () => p.locator('.lens').first().evaluate(e => e.getBoundingClientRect().x);
  const tab = n => p.getByRole('tab', { name: n });
  const x0 = await lens(); await tab('Ajustes').click(); await p.waitForTimeout(700); const x1 = await lens();
  ok(x1 - x0 > 60, 'lente não andou: ' + x0 + '→' + x1); ok(await tab('Ajustes').getAttribute('aria-selected') === 'true', 'aba não selecionada');
  await tab('Ajustes').focus(); await p.keyboard.press('ArrowLeft'); await p.waitForTimeout(700);
  ok(await tab('Semana').getAttribute('aria-selected') === 'true', 'seta não trocou'); ok(await tab('Semana').evaluate(e => e === document.activeElement), 'foco não seguiu');
  await ctx.close(); return `lente ${x0.toFixed(0)} → ${x1.toFixed(0)} px`;
});
await t('UI 5i · menu do avatar: cresce do botão, setas, Esc fecha e devolve o foco', async () => {
  const { ctx, p } = await ctxWith(base({ 'bussola.vista.v1': 'perfil', 'bussola.missoes.v1': trailSeed })); await lembretes(ctx);
  await p.goto(URL); await p.waitForTimeout(2500);
  await p.getByRole('button', { name: 'Foto e perfil' }).click(); await p.waitForTimeout(500);
  const items = await p.getByRole('menuitem').allInnerTexts(); ok(items.join('|') === 'Escolher foto|Rever a introdução', 'itens: ' + items);
  ok(await p.getByRole('menuitem').first().evaluate(e => e === document.activeElement), 'foco não foi ao 1º item');
  await p.keyboard.press('ArrowDown'); ok(await p.getByRole('menuitem').nth(1).evaluate(e => e === document.activeElement), 'seta não desceu');
  await p.screenshot({ path: OUT + '/e5i-menu.png' });
  await p.keyboard.press('Escape'); await p.waitForTimeout(400);
  ok(await p.getByRole('menu').count() === 0, 'Esc não fechou'); ok(await p.getByRole('button', { name: 'Foto e perfil' }).evaluate(e => e === document.activeElement), 'foco não voltou');
  await p.getByRole('button', { name: 'Foto e perfil' }).click(); await p.waitForTimeout(400); await p.getByRole('menuitem', { name: 'Rever a introdução' }).click(); await p.waitForTimeout(500);
  ok(await p.locator('.skip').count() === 1, 'introdução não abriu'); await ctx.close(); return items.join(', ');
});
await t('UI 5j · formulário: lugar pela lista, prazo em rolo, switch e caixa de marcar', async () => {
  const { ctx, p } = await ctxWith(base({ 'bussola.vista.v1': 'perfil', 'bussola.missoes.v1': trailSeed })); await lembretes(ctx);
  await p.goto(URL); await p.waitForTimeout(2000); await p.locator('.tasks .row').first().click(); await p.waitForTimeout(400);
  await p.locator('.tasks .add').click(); await p.waitForTimeout(600);
  await p.getByLabel('Título').fill('Levar o carro');
  await p.getByRole('button', { name: /^Lugar:/ }).click(); await p.waitForTimeout(400);
  ok(await p.locator('.list [role=option]').count() === 6, 'opções: ' + await p.locator('.list [role=option]').count());
  await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
  const lugar = await p.getByRole('button', { name: /^Lugar:/ }).innerText(); ok(lugar === 'Casa', 'lugar: ' + lugar);
  await mo(p);
  const due0 = await p.getByRole('button', { name: /^Prazo:/ }).innerText();
  await p.getByRole('button', { name: /^Prazo:/ }).click(); await p.waitForTimeout(500);
  await p.getByRole('spinbutton', { name: 'Hora' }).focus(); await p.keyboard.press('ArrowDown'); await p.waitForTimeout(700);
  let due1 = await p.getByRole('button', { name: /^Prazo:/ }).innerText();
  if (due1 === due0) { await p.keyboard.press('ArrowUp'); await p.keyboard.press('ArrowUp'); await p.waitForTimeout(700); due1 = await p.getByRole('button', { name: /^Prazo:/ }).innerText(); }   // perto da meia-noite a roda não passa do dia ok(due1 !== due0 && /\d\d:\d\d/.test(due1), 'prazo: ' + due0 + ' → ' + due1);
  await p.screenshot({ path: OUT + '/e5j-reel.png' });
  await p.getByRole('button', { name: /^Condições/ }).click(); await p.waitForTimeout(200);
  const sw = p.getByRole('switch', { name: /Só estando no lugar/ }); ok(!(await sw.isDisabled()), 'switch desligado com lugar escolhido');
  await sw.check(); await p.locator('input.cb').check(); await p.waitForTimeout(150);
  const r = await p.locator('.acc .acc .head em').innerText(); ok(/8h–18h/.test(r) && /em Casa/.test(r), 'resumo: ' + r);
  await p.screenshot({ path: OUT + '/e5j-form.png' });
  await p.getByRole('button', { name: /Salvar|Criar/ }).first().click(); await p.waitForTimeout(600);
  const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('bussola.missoes.v1')).find(m => m.title === 'Levar o carro'));
  ok(saved && saved.placeId === 'h' && saved.conditions.length === 2, 'salvo: ' + JSON.stringify(saved?.conditions));
  await ctx.close(); return `${lugar}; ${due0} → ${due1}; ${r}`;
});
await t('UI 5k · avisos empilham (o novo na frente) e a pílula rola os números', async () => {
  const seed = [mk('a', 'Reunião', 'w', 3, 2, 'active'), mk('b', 'Treino', 'g', 5, 2, 'open'), mk('c', 'Pão', 'm', 5, 1, 'open')];
  const { ctx, p } = await ctxWith(base({ 'bussola.missoes.v1': seed })); await lembretes(ctx);
  await p.goto(URL); await p.waitForSelector('.pill', { timeout: 30000 }); await p.waitForTimeout(2000);
  ok(await p.locator('.pill .odo').count() >= 2, 'pílula sem odômetro: ' + await p.locator('.pill').innerText());
  await p.locator('.pill').click(); await p.waitForTimeout(600);
  for (const n of ['Treino', 'Pão']) {
    await p.locator('.mission .row', { hasText: n }).click(); await p.waitForTimeout(400);
    await p.screenshot({ path: OUT + '/e5k-' + n + '.png' });
    await p.locator('.mission.isOpen .btn-done').click(); await p.waitForTimeout(500);
    if (n === 'Treino' && !(await p.locator('.mission .row', { hasText: 'Pão' }).isVisible())) { await p.locator('.pill').click(); await p.waitForTimeout(600); }
  }
  const n = await p.locator('.notice').count(), back = await p.locator('.notice.back').count();
  ok(n === 2 && back === 1, `avisos ${n}, atrás ${back}`);
  await p.screenshot({ path: OUT + '/e5k-stack.png' }); await ctx.close(); return `${n} avisos, ${back} atrás`;
});

// ---------- 6. vidro x aviso ----------
await t('UI 6a · aparência: Claro troca o tema, persiste; Automático segue o sistema', async () => {
  const { ctx, p } = await ctxWith(base({ 'bussola.vista.v1': 'perfil', 'bussola.missoes.v1': trailSeed })); await lembretes(ctx);
  await p.goto(URL); await p.waitForTimeout(2500);
  const th = () => p.evaluate(() => document.documentElement.dataset.theme);
  ok(await th() === 'dark', 'padrão deveria ser escuro: ' + await th());
  await p.getByRole('tab', { name: 'Ajustes' }).click(); await p.waitForTimeout(500);
  await p.getByRole('tab', { name: 'Claro' }).click(); await p.waitForTimeout(600);
  ok(await th() === 'light', 'não ficou claro'); const bg = await p.evaluate(() => getComputedStyle(document.body).backgroundColor);
  ok(!/\(1[0-9]?, |\(\d, /.test(bg), 'fundo ainda escuro: ' + bg);
  await p.screenshot({ path: OUT + '/e6a-claro.png' });
  await p.reload(); await p.waitForTimeout(2200); ok(await th() === 'light', 'não persistiu');
  await p.emulateMedia({ colorScheme: 'light' }); await p.getByRole('tab', { name: 'Ajustes' }).click(); await p.getByRole('tab', { name: 'Automático' }).click(); await p.waitForTimeout(500);
  ok(await th() === 'light', 'auto com sistema claro'); await p.emulateMedia({ colorScheme: 'dark' }); await p.waitForTimeout(500);
  ok(await th() === 'dark', 'auto não seguiu o sistema'); await ctx.close(); return 'claro → persiste → auto segue';
});
await t('UI 6b · idioma: English troca os textos, o <html lang> e persiste; Español idem', async () => {
  const { ctx, p } = await ctxWith(base({ 'bussola.vista.v1': 'perfil', 'bussola.missoes.v1': trailSeed })); await lembretes(ctx);
  await p.goto(URL); await p.waitForTimeout(2500);
  ok(await p.evaluate(() => document.documentElement.lang) === 'pt-BR', 'lang inicial');
  await p.getByRole('tab', { name: 'Ajustes' }).click(); await p.waitForTimeout(500);
  await p.getByRole('tab', { name: 'English' }).click(); await p.waitForTimeout(3000);
  ok(await p.evaluate(() => document.documentElement.lang) === 'en', 'lang não virou en');
  await p.getByRole('tab', { name: 'Settings' }).click(); await p.waitForTimeout(400);
  ok(await p.getByText('Email reminders').count() > 0, 'sem texto em inglês'); ok(await p.getByText('Lembretes por e-mail').count() === 0, 'sobrou português');
  await p.screenshot({ path: OUT + '/e6b-en.png' });
  await p.reload(); await p.waitForTimeout(2500); ok(await p.evaluate(() => document.documentElement.lang) === 'en', 'idioma não persistiu');
  await p.getByRole('tab', { name: 'Settings' }).click(); await p.getByRole('tab', { name: 'Español' }).click(); await p.waitForTimeout(3000);
  ok(await p.evaluate(() => document.documentElement.lang) === 'es', 'lang não virou es'); ok(await p.getByRole('tab', { name: 'Ajustes' }).count() > 0, 'sem aba Ajustes em es');
  await ctx.close(); return 'pt-BR → en → es, persistente';
});
await t('UI 6 · vidro: depois do aviso sumir, o botão voltar não guarda a imagem do aviso', async () => {
  const { ctx, p } = await ctxWith(base({ 'bussola.vista.v1': 'perfil', 'bussola.missoes.v1': trailSeed })); await lembretes(ctx);
  await p.goto(URL); await p.waitForTimeout(2500);
  const clip = { x: 0, y: 0, width: 130, height: 90 };
  const mean = async buf => p.evaluate(async b64 => { const im = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob()); const c = new OffscreenCanvas(im.width, im.height), g = c.getContext('2d'); g.drawImage(im, 0, 0); const d = g.getImageData(0, 0, im.width, im.height).data; let r = 0, gg = 0, bb = 0, n = 0; for (let i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; bb += d[i + 2]; n++; } return [r / n, gg / n, bb / n]; }, buf.toString('base64'));
  const before = await mean(await p.screenshot({ clip }));
  await p.locator('.tasks .row').click(); await p.waitForTimeout(500);
  await p.locator('.add').click(); await p.waitForTimeout(500); await p.getByLabel('Título').fill('x'); await p.getByRole('button', { name: /Salvar|Criar/ }).first().click().catch(() => {}); await p.waitForTimeout(500);
  const sawNotice = await p.locator('.notice').count();
  await p.waitForTimeout(7000);
  ok(await p.locator('.notice').count() === 0, 'aviso não sumiu');
  await p.screenshot({ path: OUT + '/e6-after.png', clip });
  const after = await mean(await p.screenshot({ clip }));
  const diff = Math.max(...after.map((v, i) => Math.abs(v - before[i])));
  await ctx.close(); ok(diff < 25, 'cor média do botão mudou ' + diff.toFixed(0)); return `aviso visto: ${sawNotice}; Δcor ${diff.toFixed(1)}`;
});
await t('UI 7 · "Criar missão" abre um painel com Diária e Trilha; Diária abre o formulário, Trilha abre a folha', async () => {
  const { ctx, p } = await ctxWith(base({})); await lembretes(ctx);
  await p.goto(URL); await p.waitForSelector('.pill', { timeout: 30000 }); await p.waitForTimeout(1500);
  ok(await p.locator('[role=menu]').count() === 0, 'painel já aberto');
  await p.locator('.pill').click(); await p.waitForTimeout(600);
  ok(await p.locator('[role=menu] [role=menuitem]').count() === 2, 'esperava 2 opções');
  await p.screenshot({ path: OUT + '/e7-kinds.png' });
  await p.locator('.scrim').click({ position: { x: 10, y: 10 } }); await p.waitForTimeout(500);
  ok(await p.locator('[role=menu]').count() === 0, 'toque fora não fechou');
  await p.locator('.pill').click(); await p.waitForTimeout(500);
  await p.getByRole('menuitem', { name: /Diária/ }).click(); await p.waitForTimeout(700);
  ok(await p.getByLabel('Título').count() > 0, 'Diária não abriu o formulário');
  await p.goto(URL); await p.waitForSelector('.pill', { timeout: 30000 }); await p.waitForTimeout(1500);
  await p.locator('.pill').click(); await p.waitForTimeout(500);
  await p.getByRole('menuitem', { name: /Trilha/ }).click(); await p.waitForTimeout(700);
  ok(await p.locator('.quick').count() > 0, 'Trilha não abriu a folha');
  await ctx.close();
});
await t('UI 8a · diálogo: Apagar missão pede confirmação (Esc cancela, confirmar apaga) e a roda de cores escolhe uma cor', async () => {
  const { ctx, p } = await ctxWith(base({ 'bussola.vista.v1': 'perfil', 'bussola.missoes.v1': trailSeed })); await lembretes(ctx);
  await p.goto(URL); await p.waitForTimeout(2000); await p.locator('.tasks .row').first().click(); await p.waitForTimeout(500);
  await p.getByRole('button', { name: /Comprar frutas/ }).first().click(); await p.waitForTimeout(700);
  await p.getByRole('button', { name: 'Apagar', exact: true }).click(); await p.waitForTimeout(800);
  ok(await p.locator('[role=alertdialog]').count() === 1, 'diálogo não abriu');
  ok(await p.locator('[role=alertdialog] [data-cancel]').evaluate(e => e === document.activeElement), 'foco não foi para Cancelar');
  await p.screenshot({ path: OUT + '/e8-dialog.png' });
  await p.keyboard.press('Escape'); await p.waitForTimeout(500);
  ok(await p.locator('[role=alertdialog]').count() === 0, 'Esc não fechou');
  await p.getByRole('button', { name: 'Apagar', exact: true }).click(); await p.waitForTimeout(700);
  await p.locator('[role=alertdialog] .main').click(); await p.waitForTimeout(900);
  ok(await p.locator('[role=alertdialog]').count() === 0, 'não fechou ao confirmar');
  ok(await p.getByText('Missão apagada').count() > 0 || await p.getByText('Comprar frutas').count() === 0, 'missão não foi apagada');
  await ctx.close();
  // roda de cores: lugar novo → Cor
  const { ctx: c2, p: q } = await ctxWith(base({ 'bussola.missoes.v1': trailSeed })); await lembretes(c2);
  await q.goto(URL); await q.waitForSelector('.places-btn', { timeout: 30000 }); await q.waitForTimeout(1500);
  await q.locator('.places-btn').click(); await q.waitForTimeout(600);
  await q.locator('button.add').click(); await q.waitForTimeout(600);
  await q.getByRole('button', { name: /^Cor/ }).click(); await q.waitForTimeout(600);
  const w = q.locator('[role=slider]'); ok(await w.count() === 1, 'sem roda de cores');
  const box = await w.boundingBox();
  await q.mouse.move(box.x + box.width * 0.95, box.y + box.height / 2); await q.mouse.down(); await q.mouse.up(); await q.waitForTimeout(500);
  await q.screenshot({ path: OUT + '/e8-wheel.png' });
  ok(await q.locator('[role=slider]').count() === 0, 'a roda não escolheu e voltou');
  await c2.close();
});
await t('UI 8b · destaque de vidro segue a linha tocada; acordeão abre/fecha com aria-expanded', async () => {
  const { ctx, p } = await ctxWith(base({ 'bussola.vista.v1': 'perfil', 'bussola.missoes.v1': trailSeed })); await lembretes(ctx);
  await p.goto(URL); await p.waitForTimeout(2000); await p.locator('.tasks .row').first().click(); await p.waitForTimeout(600);
  const rows = p.locator('.group .row'); ok(await rows.count() >= 2, 'poucas linhas');
  await rows.nth(1).hover(); await p.waitForTimeout(500);
  const hl = p.locator('.group .glass-hl.on').first(); ok(await hl.count() === 1, 'destaque não acendeu');
  const a = await hl.boundingBox(), r = await rows.nth(1).boundingBox();
  ok(Math.abs(a.y - r.y) < 3 && Math.abs(a.height - r.height) < 3, 'destaque fora da linha: ' + a.y + ' vs ' + r.y);
  await p.mouse.move(5, 5); await p.waitForTimeout(500);
  ok(await p.locator('.group .glass-hl.on').count() === 0, 'destaque não apagou');
  await p.locator('.tasks .add').click(); await p.waitForTimeout(700);
  await mo(p);
  const head = p.getByRole('button', { name: /^Condições/ });
  ok(await head.getAttribute('aria-expanded') === 'false', 'acordeão já aberto');
  await head.click(); await p.waitForTimeout(500); ok(await head.getAttribute('aria-expanded') === 'true', 'não abriu');
  ok(await p.getByRole('region', { name: 'Condições' }).count() === 1, 'sem painel');
  await head.click(); await p.waitForTimeout(500); ok(await head.getAttribute('aria-expanded') === 'false', 'não fechou');
  await ctx.close();
});
await t('UI 8c · slider de horas (teclado e arraste), contador chega ao valor, grupo de botões da trilha', async () => {
  const { ctx, p } = await ctxWith(base({ 'bussola.vista.v1': 'perfil', 'bussola.missoes.v1': trailSeed })); await lembretes(ctx);
  await p.goto(URL); await p.waitForTimeout(2500);
  const nums = await p.locator('.nums b').allInnerTexts(); ok(nums.every(n => /\d/.test(n)), 'contador sem número: ' + nums.join('|'));
  await p.locator('.tasks .row').first().click(); await p.waitForTimeout(500);
  await p.getByRole('button', { name: /Trilha de hoje/ }).click(); await p.waitForTimeout(600);
  ok(await p.getByRole('group', { name: 'Mover parada' }).count() >= 2, 'grupo de botões da trilha ausente');
  await p.screenshot({ path: OUT + '/e8c-trail.png' });
  await p.goto(URL); await p.waitForTimeout(2000); await p.locator('.tasks .row').first().click(); await p.waitForTimeout(500);
  await p.locator('.tasks .add').click(); await p.waitForTimeout(600);
  await mo(p);
  await p.getByRole('button', { name: /^Condições/ }).click(); await p.waitForTimeout(500);
  const lo = p.getByRole('slider', { name: 'Hora inicial' }), hi = p.getByRole('slider', { name: 'Hora final' });
  ok(await lo.isDisabled(), 'slider ativo sem a caixa marcada');
  await p.locator('input.cb').check(); await p.waitForTimeout(200);
  await lo.focus(); await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowRight');
  ok(await lo.getAttribute('aria-valuenow') === '10', 'seta não moveu: ' + await lo.getAttribute('aria-valuenow'));
  await hi.focus(); await p.keyboard.press('End');
  ok(await hi.getAttribute('aria-valuenow') === '24', 'End não foi ao fim');
  await lo.focus(); await p.keyboard.press('End');
  ok(Number(await lo.getAttribute('aria-valuenow')) === 23, 'pontas se cruzaram: ' + await lo.getAttribute('aria-valuenow'));
  const bx = await hi.boundingBox(), tr = await p.locator('.sl .track').boundingBox();
  await p.mouse.move(bx.x + bx.width / 2, bx.y + bx.height / 2); await p.mouse.down(); await p.mouse.move(tr.x + tr.width * 0.5, bx.y + bx.height / 2, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(300);
  const v = Number(await hi.getAttribute('aria-valuenow')); ok(v >= 23 && v <= 24, 'arrasto: ' + v);
  await p.screenshot({ path: OUT + '/e8c-slider.png' }); await ctx.close();
});

// ---------- 9. QA tema claro e cartão do mapa ----------
const lum = c => { const [r, g, b] = c.match(/[\d.]+/g).slice(0, 3).map(Number).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
const contrast = (a, c) => { const [x, y] = [lum(a), lum(c)].sort((m, n) => n - m); return (x + .05) / (y + .05); };
await t('UI 9a · tema claro: cartão do mapa só com Concluir/Desistir centralizados; controles e aviso legíveis', async () => {
  const seed = [mk('k', 'Regar as plantas', 'h', 4, 2, 'active'), ...done];
  const { ctx, p } = await ctxWith(base({ 'bussola.missoes.v1': seed }), { colorScheme: 'light' }); await lembretes(ctx);
  await p.goto(URL); await p.waitForSelector('.mapbtn', { timeout: 30000 }); await p.waitForTimeout(1500); await p.locator('.mapbtn').click(); await p.waitForTimeout(3500);
  const ic = await p.evaluate(() => ({ g: getComputedStyle(document.querySelector('.card .top .g')).color, n: getComputedStyle(document.querySelector('.card .north b')).color }));
  ok(lum(ic.g) > .7 && lum(ic.n) > .7, 'controles escuros sobre o mapa: ' + JSON.stringify(ic));
  await p.locator('.card .here .tag').click(); await p.waitForTimeout(700);
  ok(await p.getByRole('button', { name: 'Seguindo' }).count() === 0, 'botão "Seguindo" continua');
  ok(await p.locator('.panel .mt').count() === 0, 'título da missão repetido fora da trilha');
  const bs = await p.locator('.panel .acts .chip').evaluateAll(es => es.map(e => { const r = e.getBoundingClientRect(); return { t: e.textContent.trim(), x: r.x, w: r.width }; }));
  ok(bs.length === 2 && /^Concluir/.test(bs[0].t) && bs[1].t === 'Desistir', 'botões: ' + bs.map(x => x.t));
  const pr = await p.locator('.panel').boundingBox(), mid = (bs[0].x + bs[1].x + bs[1].w) / 2;
  ok(Math.abs(mid - (pr.x + pr.width / 2)) < 6, 'botões fora do centro: ' + mid + ' vs ' + (pr.x + pr.width / 2));
  await p.screenshot({ path: OUT + '/e9a-panel.png' });
  await p.getByRole('button', { name: /^Concluir/ }).first().click(); await p.waitForTimeout(900);
  const nc = await p.evaluate(() => { const n = document.querySelector('.notice'); const s = getComputedStyle(n); return { bg: s.backgroundColor, ink: getComputedStyle(n.querySelector('.top b')).color, body: getComputedStyle(n.querySelector('.body')).color }; });
  const bg = nc.bg.replace(/rgba?\(([^)]+)\)/, (_, v) => 'rgb(' + v.split(',').slice(0, 3).join(',') + ')');
  ok(lum(bg) > .6, 'aviso escuro no tema claro: ' + nc.bg);
  ok(contrast(bg, nc.ink) > 7 && contrast(bg, nc.body) > 5, 'texto do aviso sem contraste: ' + JSON.stringify(nc));
  await p.screenshot({ path: OUT + '/e9a-notice.png' }); await ctx.close();
});
await t('UI 9b · tema claro: dia da semana marcado tem texto legível; trilha mostra o título no cartão', async () => {
  const { ctx, p } = await ctxWith(base({ 'bussola.vista.v1': 'perfil', 'bussola.missoes.v1': [] }), { colorScheme: 'light' }); await lembretes(ctx);
  await p.goto(URL); await p.waitForTimeout(2000); await p.locator('.tasks .row').click(); await p.waitForTimeout(400);
  await p.locator('.add').click(); await p.waitForTimeout(600);
  await mo(p);
  await p.getByRole('button', { name: /^Condições/ }).click(); await p.waitForTimeout(300);
  await p.getByRole('button', { name: 'ter', exact: true }).click(); await p.waitForTimeout(200);
  const d = await p.getByRole('button', { name: 'ter', exact: true }).evaluate(e => { const s = getComputedStyle(e); return { c: s.color, bg: s.backgroundColor }; });
  ok(contrast(d.bg, d.c) > 7, 'dia marcado sem contraste: ' + JSON.stringify(d));
  await p.screenshot({ path: OUT + '/e9b-days.png' }); await ctx.close();
  const t2 = await ctxWith(base({ 'bussola.missoes.v1': trailSeed }), { colorScheme: 'light' }); await lembretes(t2.ctx);
  await t2.p.goto(URL); await t2.p.waitForSelector('.mapbtn', { timeout: 30000 }); await t2.p.waitForTimeout(1500); await t2.p.locator('.mapbtn').click(); await t2.p.waitForTimeout(3500);
  await t2.p.locator('.card .pin[aria-label^="Trabalho"]').click(); await t2.p.waitForTimeout(700);
  ok(await t2.p.locator('.panel .mt b').innerText() === 'Reunião com o time', 'título da trilha ausente');
  ok(await t2.p.getByRole('button', { name: 'Seguindo' }).count() === 0, '"Seguindo" na trilha');
  await t2.ctx.close();
});

// ---------- 10. QA etapa 2: lugar pelo formulário, texto das ruas, popover fixo, abas arrastáveis ----------
await t('UI 10a · "Adicionar lugar" no formulário abre o lugar novo e, ao voltar, o que foi digitado continua', async () => {
  const { ctx, p } = await ctxWith(base({ 'bussola.vista.v1': 'perfil', 'bussola.missoes.v1': [] })); await lembretes(ctx);
  await p.goto(URL); await p.waitForTimeout(2000); await p.locator('.tasks .row').click(); await p.waitForTimeout(400);
  await p.locator('.add').click(); await p.waitForTimeout(600);
  await p.getByLabel('Título').fill('Buscar encomenda');
  await p.getByRole('button', { name: /^Lugar:/ }).click(); await p.waitForTimeout(400);
  const last = p.locator('.list [role=option]').last(); ok(/Adicionar lugar/.test(await last.innerText()), 'sem a opção Adicionar lugar');
  await p.screenshot({ path: OUT + '/e10a-list.png' });
  await last.click({ timeout: 4000 }).catch(e => { throw new Error('clique na opção: ' + e.message.split('\n').slice(0, 6).join(' | ')); }); await p.waitForTimeout(800);
  ok(await p.getByRole('heading', { name: 'Novo lugar' }).count() + await p.getByText('Novo lugar', { exact: true }).count() > 0, 'folha de lugar novo não abriu');
  await p.screenshot({ path: OUT + '/e10a-new.png' });
  await p.locator('.sheet').getByRole('button', { name: 'Voltar', exact: true }).click({ timeout: 4000 }).catch(e => { throw new Error('clique em Voltar: ' + e.message.split('\n').slice(0, 6).join(' | ')); }); await p.waitForTimeout(700);
  ok(await p.getByLabel('Título').inputValue() === 'Buscar encomenda', 'título perdido ao voltar');
  const lugar = await p.getByRole('button', { name: /^Lugar:/ }).innerText(); ok(/Sem lugar/.test(lugar), 'lugar mudou sozinho: ' + lugar);
  await p.screenshot({ path: OUT + '/e10a-addplace.png' }); await ctx.close();
});
await t('UI 10e · lugar criado pelo formulário volta à missão já escolhido, com o título intacto', async () => {
  const { ctx, p } = await ctxWith(base({ 'bussola.vista.v1': 'perfil', 'bussola.missoes.v1': [] })); await lembretes(ctx);
  await p.goto(URL); await p.waitForTimeout(2000); await p.locator('.tasks .row').click(); await p.waitForTimeout(400);
  await p.locator('.add').click(); await p.waitForTimeout(600);
  await p.getByLabel('Título').fill('Aula de yoga');
  await p.getByRole('button', { name: /^Lugar:/ }).click(); await p.waitForTimeout(400);
  await p.locator('.list [role=option]').last().click(); await p.waitForTimeout(800);
  await p.getByPlaceholder('Nome do lugar').fill('Estúdio');
  await p.getByRole('button', { name: /Onde fica/ }).click(); await p.waitForTimeout(500);
  await p.getByRole('button', { name: /Onde estou agora/ }).click({ timeout: 5000 }); await p.waitForTimeout(600);
  ok(await p.locator('.sheet').getByRole('button', { name: 'Salvar e criar missão' }).count() === 0, '"Salvar e criar missão" redundante');
  await p.getByRole('button', { name: 'Salvar lugar' }).click(); await p.waitForTimeout(900);
  ok(await p.getByLabel('Título').inputValue() === 'Aula de yoga', 'título perdido');
  const lugar = await p.getByRole('button', { name: /^Lugar:/ }).innerText(); ok(lugar === 'Estúdio', 'lugar não escolhido: ' + lugar);
  await p.screenshot({ path: OUT + '/e10e-back.png' }); await ctx.close();
});
await t('UI 10b · folha de Lugares não mostra a contagem de prédios e ruas', async () => {
  const { ctx, p } = await ctxWith(base({})); await lembretes(ctx);
  await p.goto(URL); await p.waitForTimeout(3500); await p.locator('.places-btn').click(); await p.waitForTimeout(900);
  const txt = await p.locator('body').innerText(); ok(!/prédios|ruas e caminhos/i.test(txt), 'texto de prédios/ruas ainda aparece');
  await p.screenshot({ path: OUT + '/e10b-places.png' }); await ctx.close();
});
await t('UI 10c · popover de Criar missão fica no centro durante toque longo e movimento', async () => {
  const { ctx, p } = await ctxWith(base({})); await lembretes(ctx);
  await p.goto(URL); await p.waitForTimeout(3500); await p.locator('.pill').click(); await p.waitForTimeout(700);
  const pop = p.locator('.pop'); ok(await pop.count() === 1, 'popover não abriu');
  const mid = async () => { const r = await pop.boundingBox(); return r.x + r.width / 2; };
  const c0 = await mid(); ok(Math.abs(c0 - 195) < 3, 'popover fora do centro: ' + c0);
  const it = await p.locator('.pop .it').first().boundingBox();
  await p.mouse.move(it.x + 40, it.y + 20); await p.mouse.down(); await p.waitForTimeout(700); await p.mouse.move(it.x + 90, it.y + 26, { steps: 6 }); await p.waitForTimeout(300);
  const c1 = await mid(); await p.mouse.up(); await p.waitForTimeout(200);
  ok(Math.abs(c1 - 195) < 3, 'popover saiu do lugar no toque longo: ' + c1);
  await ctx.close();
});
await t('UI 10d · abas do Perfil: arrastar leva a lente até a aba, e o texto não é duplicado pelo vidro', async () => {
  const { ctx, p } = await ctxWith(base({ 'bussola.vista.v1': 'perfil', 'bussola.missoes.v1': [] })); await lembretes(ctx);
  await p.goto(URL); await p.waitForTimeout(2500);
  const tabs = p.locator('.tabs').first(); const bx = await tabs.boundingBox();
  await p.mouse.move(bx.x + 40, bx.y + bx.height / 2); await p.mouse.down(); await p.mouse.move(bx.x + bx.width - 30, bx.y + bx.height / 2, { steps: 12 }); await p.mouse.up(); await p.waitForTimeout(600);
  const sel = await tabs.locator('[aria-selected=true]').innerText(); ok(/Ajustes/i.test(sel), 'arrastar não chegou à última aba: ' + sel);
  const ex = await p.evaluate(() => document.querySelector('.tabs .lens')?.closest('.tabs') != null);
  ok(ex, 'lente ausente'); await p.screenshot({ path: OUT + '/e10d-tabs.png' }); await ctx.close();
});

// ---------- 11. QA etapa 3: vidro sem imagem presa e folhas com teclado ----------
await t('UI 11a · o "+XP" que voa até o avatar sai do DOM no fim (não fica preso no vidro)', async () => {
  const { ctx, p } = await ctxWith(base({ 'bussola.missoes.v1': trailSeed })); await lembretes(ctx);
  await p.goto(URL); await p.waitForSelector('.mapbtn', { timeout: 30000 }); await p.waitForTimeout(1500); await p.locator('.mapbtn').click(); await p.waitForTimeout(3500);
  await p.locator('.card .north').click(); await p.waitForTimeout(1200);   // o mapa abre virado para a rua; o teste mede com o norte em cima
  await p.locator('.card .pin[aria-label^="Trabalho"]').click(); await p.waitForTimeout(700);
  await p.getByRole('button', { name: /^Concluir/ }).first().click(); await p.waitForTimeout(300);
  ok(await p.locator('.xpfly').count() === 1, 'sem +XP voando');
  ok(await p.locator('.xpfly').getAttribute('data-glass-skip') !== null, '+XP sem data-glass-skip');
  await p.waitForTimeout(1500);
  ok(await p.locator('.xpfly').count() === 0, '+XP ficou preso no DOM');
  await ctx.close();
});
await t('UI 11b · teclado: a folha sobe acima dele e cabe no que sobra da tela', async () => {
  const { ctx, p } = await ctxWith(base({ 'bussola.vista.v1': 'perfil', 'bussola.missoes.v1': [] })); await lembretes(ctx);
  await ctx.addInitScript(() => { const f = new EventTarget(); f.height = innerHeight; f.offsetTop = 0; f.width = innerWidth; Object.defineProperty(window, 'visualViewport', { value: f, configurable: true }); window.__kb = h => { f.height = h; f.dispatchEvent(new Event('resize')); }; });
  await p.goto(URL); await p.waitForTimeout(2000); await p.locator('.tasks .row').click(); await p.waitForTimeout(400);
  await p.locator('.add').click(); await p.waitForTimeout(700);
  const full = await p.locator('.sheet').boundingBox();
  await p.evaluate(() => window.__kb(844 - 336)); await p.waitForTimeout(700);   // teclado de ~336 px
  const r = await p.locator('.sheet').boundingBox();
  ok(r.y + r.height <= 844 - 336 + 1, 'folha ainda sob o teclado: base ' + (r.y + r.height));
  ok(r.y >= 0, 'folha saiu pelo topo: ' + r.y);
  await p.screenshot({ path: OUT + '/e11b-keyboard.png' });
  await p.evaluate(() => window.__kb(844)); await p.waitForTimeout(700);
  const back = await p.locator('.sheet').boundingBox(); ok(Math.abs(back.y + back.height - (full.y + full.height)) < 3, 'folha não voltou: ' + (back.y + back.height) + ' vs ' + (full.y + full.height));
  await ctx.close();
});

// ---------- 12. Conclusão automática ao chegar ----------
const mailSeed = { 'bussola.email.v2': { email: 'teste@ex.co', proof: 'prova', proofEmail: 'teste@ex.co' } };
const capture = async ctx => { const calls = []; await ctx.route('**/api/lembretes', r => { try { calls.push(r.request().postDataJSON()); } catch {} r.fulfill({ json: { booked: {}, sent: true } }); }); return calls; };
await t('UI 12a · Perfil: "Concluir ao chegar" nasce desligado, liga/desliga, persiste e avisa por e-mail', async () => {
  const { ctx, p } = await ctxWith(base({ 'bussola.vista.v1': 'perfil', 'bussola.missoes.v1': [], ...mailSeed })); const calls = await capture(ctx);
  await p.goto(URL); await p.waitForTimeout(2500);
  await p.getByRole('tab', { name: 'Ajustes' }).click(); await p.waitForTimeout(500);
  const sw = p.getByRole('switch', { name: /Concluir missões ao chegar/ }); ok(!(await sw.isChecked()), 'ligado por padrão');
  await sw.check(); await p.waitForTimeout(600);
  ok(await p.evaluate(() => localStorage.getItem('bussola.autoconcluir.v1')) === 'true', 'não persistiu');
  ok(calls.some(c => c.action === 'event' && c.kind === 'auto_on'), 'sem e-mail de ligado: ' + JSON.stringify(calls.map(c => c.kind ?? c.action)));
  await sw.uncheck(); await p.waitForTimeout(600);
  ok(calls.some(c => c.action === 'event' && c.kind === 'auto_off'), 'sem e-mail de desligado');
  await p.screenshot({ path: OUT + '/e12a-auto.png' }); await ctx.close();
});
await t('UI 12b · ligado: ao chegar (parado alguns segundos) conclui sozinho, avisa "Concluída ao chegar" e manda e-mails de concluída e trilha pendente', async () => {
  const seed = [mk('a', 'Regar as plantas', 'h', 4, 2, 'active', { step: 1 }), mk('b', 'Treino de pernas', 'g', 6, 2, 'open', { step: 2 }), ...done, bonus];
  const { ctx, p } = await ctxWith(base({ 'bussola.missoes.v1': seed, 'bussola.autoconcluir.v1': true, ...mailSeed })); const calls = await capture(ctx);
  await p.goto(URL); await p.waitForTimeout(3000);
  ok(!/Concluída/.test(await p.locator('.notice').allInnerTexts().then(a => a.join(' '))), 'concluiu antes de ficar parado');
  await p.getByText('Concluída ao chegar').first().waitFor({ timeout: 20000 }); await p.waitForTimeout(500);
  const body = (await p.locator('.notice').allInnerTexts()).join(' '); ok(/Concluída ao chegar/.test(body) && /Regar as plantas/.test(body), 'aviso: ' + body.replace(/\n/g, ' '));
  const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('bussola.missoes.v1')).find(m => m.id === 'a').status); ok(saved === 'done', 'status: ' + saved);
  const ev = calls.filter(c => c.action === 'event');
  ok(ev.some(c => c.kind === 'done' && c.auto === true && c.ref === 'a' && c.title === 'Regar as plantas'), 'sem e-mail de concluída: ' + JSON.stringify(ev));
  ok(ev.some(c => c.kind === 'pending' && c.left === 1 && c.next === 'Treino de pernas'), 'sem e-mail de trilha pendente: ' + JSON.stringify(ev));
  await p.screenshot({ path: OUT + '/e12b-arrived.png' }); await ctx.close();
});
await t('UI 12c · desligado: chegar não conclui nada e nenhum e-mail de fato é enviado', async () => {
  const seed = [mk('k', 'Regar as plantas', 'h', 4, 2, 'open'), ...done];
  const { ctx, p } = await ctxWith(base({ 'bussola.missoes.v1': seed, ...mailSeed })); const calls = await capture(ctx);
  await p.goto(URL); await p.waitForTimeout(13000);
  ok(await p.locator('.notice').count() === 0, 'concluiu sozinho com a opção desligada');
  ok(!calls.some(c => c.action === 'event'), 'e-mail de fato com a opção desligada');
  await ctx.close();
});
await t('UI 13a · missão sem lugar não tem "Seguir"; com lugar tem', async () => {
  const seed = [mk('n', 'Sem lugar', null, 5, 2, 'open'), mk('o', 'Com lugar', 'h', 4, 2, 'open'), ...done, bonus];
  const { ctx, p } = await ctxWith(base({ 'bussola.vista.v1': 'perfil', 'bussola.missoes.v1': seed })); await lembretes(ctx);
  await p.goto(URL); await p.waitForTimeout(2500); await p.locator('.tasks .row').first().click(); await p.waitForTimeout(600);
  const rows = await p.locator('.tasks .item').evaluateAll(els => els.map(e => ({ t: e.innerText, go: !!e.querySelector('.go') })));
  const sem = rows.find(r => /Sem lugar/.test(r.t)), com = rows.find(r => /Com lugar/.test(r.t));
  ok(sem && !sem.go, 'missão sem lugar ainda tem Seguir'); ok(com && com.go, 'missão com lugar perdeu o Seguir'); await ctx.close();
});
await t('UI 13b · barras do sistema (theme-color e fundo da página) acompanham o tema claro e o escuro', async () => {
  const get = p => p.evaluate(() => ({ meta: document.querySelector('meta[name="theme-color"]').content, bg: document.documentElement.style.backgroundColor }));
  const lt = await ctxWith(base(), { colorScheme: 'light' }); await lt.p.goto(URL); await lt.p.waitForTimeout(2500);
  const a = await get(lt.p); await lt.ctx.close();
  const dk = await ctxWith(base(), { colorScheme: 'dark' }); await dk.p.goto(URL); await dk.p.waitForTimeout(2500);
  const c = await get(dk.p); await dk.ctx.close();
  ok(a.meta === '#f3f3f1', 'claro: ' + a.meta); ok(c.meta === '#0c0c0c', 'escuro: ' + c.meta);
  ok(/243, 243, 241/.test(a.bg), 'fundo claro: ' + a.bg); ok(/12, 12, 12/.test(c.bg), 'fundo escuro: ' + c.bg);
});
await t('UI 13c · tema claro: vidros nascem claros após recarregar e ao voltar do perfil; a meta é trocada e nunca fica escura', async () => {
  const tones = p => p.evaluate(() => [...document.querySelectorAll('[data-glass-host]')].filter(h => h.offsetWidth).map(h => h.dataset.glassTone));
  const { ctx, p } = await ctxWith(base(), { colorScheme: 'light' }); await lembretes(ctx);
  await p.goto(URL); await p.waitForTimeout(3500);
  let a = await tones(p); ok(a.length >= 2 && a.every(x => x === 'light'), 'após carregar: ' + a);
  await p.reload(); await p.waitForTimeout(3500);
  a = await tones(p); ok(a.length >= 2 && a.every(x => x === 'light'), 'após recarregar: ' + a);
  await p.locator('.me-btn').click(); await p.waitForTimeout(1200);
  await p.locator('.profile .back').click(); await p.waitForTimeout(2000);
  a = await tones(p); ok(a.length >= 2 && a.every(x => x === 'light'), 'ao voltar: ' + a);
  const m = await p.evaluate(() => document.querySelector('meta[name="theme-color"]').content); ok(m === '#f3f3f1', 'meta: ' + m);
  await p.screenshot({ path: OUT + '/e13c-light-back.png' }); await ctx.close();
});
await t('UI 14 · avisos de percurso: offline, GPS fraco, destino longe e chuva (clima simulado, nada sai para a rede)', async () => {
  const farDef = { id: 'f', name: 'Niterói', iconName: 'house', icon: 'M2 2h20v20H2z', color: '#9b8cff' };
  const seed = base({ 'bussola.lugares-defs.v1': [...defs, farDef], 'bussola.lugares.v1': { ...pos, f: { lat: me.latitude + 0.09, lon: me.longitude } },
    'bussola.missoes.v1': [mk('a', 'Treino', 'g', 3, 2, 'active')] });
  const { ctx, p } = await ctxWith(seed); await lembretes(ctx);
  let rainMm = 0; await ctx.route('**/api.open-meteo.com/**', r => r.fulfill({ json: { current: { precipitation: rainMm } } }));
  const adv = async () => (await p.locator('.advice').count()) ? await p.locator('.advice').getAttribute('data-advice') : '';
  await p.goto(URL); await p.waitForTimeout(4000);
  ok((await adv()) === '', 'aviso sem motivo: ' + await adv());
  await ctx.setOffline(true); await p.evaluate(() => dispatchEvent(new Event('offline'))); await p.waitForTimeout(800);
  ok((await adv()) === 'offline', 'offline: ' + await adv());
  await p.screenshot({ path: OUT + '/e14-offline.png' });
  await ctx.setOffline(false); await p.evaluate(() => dispatchEvent(new Event('online'))); await p.waitForTimeout(800);
  await ctx.setGeolocation({ ...me, accuracy: 250 }); await p.waitForTimeout(3000);
  ok((await adv()) === 'gps_weak', 'gps fraco: ' + await adv());
  await ctx.setGeolocation({ ...me, accuracy: 8 }); await p.waitForTimeout(3000);
  ok((await adv()) === '', 'GPS normal ainda avisa: ' + await adv());
  await ctx.close();
  const b2 = await ctxWith({ ...seed, 'bussola.missoes.v1': [mk('b', 'Ir a Niterói', 'f', 3, 2, 'active')] }); await lembretes(b2.ctx);
  rainMm = 1.6; await b2.ctx.route('**/api.open-meteo.com/**', r => r.fulfill({ json: { current: { precipitation: rainMm } } }));
  await b2.p.goto(URL); await b2.p.waitForTimeout(4500);
  const a2 = await b2.p.locator('.advice').getAttribute('data-advice'); ok(a2 === 'far', 'destino longe: ' + a2);
  await b2.p.screenshot({ path: OUT + '/e14-far.png' }); await b2.ctx.close();
  const b3 = await ctxWith(seed); await lembretes(b3.ctx);
  await b3.ctx.route('**/api.open-meteo.com/**', r => r.fulfill({ json: { current: { precipitation: 2.4 } } }));
  await b3.p.goto(URL); await b3.p.waitForTimeout(4500);
  const a3 = await b3.p.locator('.advice').getAttribute('data-advice'); ok(a3 === 'rain', 'chuva: ' + a3);
  const txt = await b3.p.locator('.advice').innerText(); ok(/chovendo/.test(txt), 'texto: ' + txt);
  await b3.p.screenshot({ path: OUT + '/e14-rain.png' }); await b3.ctx.close();
});
await t('UI 14a · GPS esperando (ponto piscando na folha de Lugares): parado, o vidro não refaz a foto (0 avisos em 2 s)', async () => {
  const { ctx, p } = await ctxWith(base()); await lembretes(ctx);
  await ctx.addInitScript(() => {
    navigator.geolocation.watchPosition = () => 1; navigator.geolocation.getCurrentPosition = () => {};   // GPS que nunca responde
    window.__soiled = []; addEventListener('glass-dirty', e => window.__soiled.push(...e.detail.map(el => el.tagName.toLowerCase() + '.' + [...el.classList].join('.'))));
  });
  await p.goto(URL); await p.waitForTimeout(4000);
  await p.locator('.places-btn').click(); await p.waitForTimeout(1500);   // a folha de Lugares mostra o estado do GPS com o ponto piscando
  ok(await p.locator('i.d.wait').count(), 'sem o ponto de espera do GPS');
  await p.evaluate(() => { window.__soiled = []; }); await p.waitForTimeout(2000);
  const got = await p.evaluate(() => window.__soiled); await ctx.close();
  ok(got.length === 0, `${got.length} avisos: ${[...new Set(got)].join(', ')}`);
});
await t('UI 15a · missão programada: em espera com a hora, e libera sozinha quando chega', async () => {
  const { ctx, p } = await ctxWith(base({ 'bussola.vista.v1': 'perfil', 'bussola.missoes.v1': [mk('s', 'Treinar', 'g', 5, 2, 'open', { startAt: Date.now() + 16000 })] })); await lembretes(ctx);
  await p.goto(URL); await p.waitForTimeout(2500);
  await p.locator('.tasks .row').first().click(); await p.waitForTimeout(700);
  const why = await p.locator('.why').first().innerText(); ok(/come[çc]a/i.test(why) && /\d{1,2}:\d{2}/.test(why), 'sem a hora de começar: ' + why);
  ok(await p.locator('.row i.off').count() === 1, 'missão agendada deveria estar em espera (cadeado)');
  await p.waitForTimeout(17000);
  ok(await p.locator('.why').count() === 0, 'continuou em espera depois da hora: ' + await p.locator('.why').allInnerTexts());
  // O aviso "Hora de começar" aparece (6 s) quando startAt chega com o app aberto.
  const avisos = await p.locator('.notice').allInnerTexts();
  ok(avisos.some(x => /Hora de começar|Perto de/.test(x)), 'faltou o aviso na hora marcada; vi: ' + JSON.stringify(avisos));
  await ctx.close();
});
const ruaFalsa = { lat: String(me.latitude), lon: String(me.longitude), name: 'Avenida das Lagoas', address: { road: 'Avenida das Lagoas', neighbourhood: 'Vila Nova Esperança', suburb: 'Gardênia Azul', city: 'Rio de Janeiro', state: 'Rio de Janeiro', postcode: '22765-000' } };
// ---------- 20. computador: barra de busca do mapa ----------
await t('UI 20a · computador: a busca do mapa fica no topo, no centro, em vidro, e o N desce', async () => {
  const { ctx, p } = await ctxWith(base({ 'bussola.missoes.v1': trailSeed }), { viewport: { width: 1280, height: 800 }, hasTouch: false, isMobile: false }); await lembretes(ctx);
  await ctx.route('**/nominatim.openstreetmap.org/**', r => r.fulfill({ json: [ruaFalsa] }));
  await p.goto(URL); await p.waitForSelector('.mapbtn', { timeout: 30000 }); await p.waitForTimeout(1500); await p.locator('.mapbtn').click(); await p.waitForTimeout(3500);
  const box = s => p.locator(s).first().boundingBox();
  const card = await box('[role=dialog]'), field = await box('.seek .field'), back = await box('.card .top .round'), north = await box('.card .north');
  const off = Math.abs((field.x + field.width / 2) - (card.x + card.width / 2)); ok(off <= 2, 'barra fora do centro: ' + off.toFixed(0) + ' px');
  const dy = Math.abs((field.y + field.height / 2) - (back.y + back.height / 2)); ok(dy <= 2, 'barra fora da linha do voltar: ' + dy.toFixed(0) + ' px');
  ok(north.y >= field.y + field.height, 'N sobre a barra');
  ok(await p.locator('.seek [data-glass-host] .field').count() === 1, 'barra sem vidro');
  await p.locator('.seek .field').fill('avenida das lagoas, 135'); await p.locator('.seek .field').press('Enter'); await p.locator('.seek .row').first().waitFor({ timeout: 5000 });
  const hits = await box('.seek .group'); ok(hits.y >= field.y + field.height && hits.y + 1 >= north.y + north.height, 'sugestões sobre a barra ou o N');
  await p.screenshot({ path: OUT + '/e20a-search.png' }); await ctx.close();
});
await t('UI 20b · celular: busca só ao tocar em Buscar; resultado com endereço completo, sem cortar', async () => {
  const { ctx, p } = await ctxWith(base({ 'bussola.vista.v1': 'perfil', 'bussola.missoes.v1': [] })); await lembretes(ctx);
  let pedidos = 0;
  await ctx.route('**/nominatim.openstreetmap.org/**', r => { pedidos++; return r.fulfill({ json: [ruaFalsa] }); });
  await p.goto(URL); await p.waitForTimeout(2000); await p.locator('.tasks .row').click(); await p.waitForTimeout(400);
  await p.locator('.add').click(); await p.waitForTimeout(600); await p.getByRole('button', { name: /^Lugar:/ }).click(); await p.waitForTimeout(400);
  await p.locator('.list [role=option]').last().click(); await p.waitForTimeout(800);
  await p.getByRole('button', { name: /Onde fica/ }).click(); await p.waitForTimeout(600);
  await p.getByLabel('Endereço', { exact: true }).pressSequentially('avenida das lagoas, 135', { delay: 30 }); await p.waitForTimeout(900);
  ok(pedidos === 0, 'pediu enquanto digitava: ' + pedidos);
  await p.getByRole('button', { name: 'Buscar', exact: true }).click();
  const row = p.locator('.hits .row').first(); await row.waitFor({ timeout: 5000 });
  const text = await row.innerText(); for (const x of ['Avenida das Lagoas 135', 'Gardênia Azul', 'Rio de Janeiro', '22765-000']) ok(text.includes(x), 'faltou ' + x + ': ' + text);
  ok(await row.locator('small').evaluate(e => e.scrollWidth <= e.clientWidth + 1), 'endereço cortado');
  ok(/ponto marcado é o da rua/.test(await p.locator('.approx').innerText()), 'sem aviso de ponto aproximado');
  await p.screenshot({ path: OUT + '/e20b-address.png' }); await ctx.close();
});
await t('UI 20c · CEP colado com número: endereço do CEP, sem lugar aleatório', async () => {
  const { ctx, p } = await ctxWith(base({ 'bussola.vista.v1': 'perfil', 'bussola.missoes.v1': [] })); await lembretes(ctx);
  let cep = { cep: '22765-455', logradouro: 'Avenida das Lagoas', bairro: 'Gardênia Azul', localidade: 'Rio de Janeiro', uf: 'RJ' };
  await ctx.route('**/viacep.com.br/**', r => r.fulfill({ json: cep }));
  await ctx.route('**/nominatim.openstreetmap.org/**', r => r.fulfill({ json: [ruaFalsa] }));
  await p.goto(URL); await p.waitForTimeout(2000); await p.locator('.tasks .row').click(); await p.waitForTimeout(400);
  await p.locator('.add').click(); await p.waitForTimeout(600); await p.getByRole('button', { name: /^Lugar:/ }).click(); await p.waitForTimeout(400);
  await p.locator('.list [role=option]').last().click(); await p.waitForTimeout(800);
  await p.getByRole('button', { name: /Onde fica/ }).click(); await p.waitForTimeout(600);
  const field = p.getByLabel('Endereço', { exact: true });
  await field.fill('22765455 135'); await field.press('Enter');
  const row = p.locator('.hits .row').first(); await row.waitFor({ timeout: 5000 });
  const text = await row.innerText(); ok(text.includes('Avenida das Lagoas 135') && text.includes('22765-455'), 'resultado: ' + text);
  cep = { erro: true }; await field.fill('22765000'); await field.press('Enter');
  await p.getByText('CEP não encontrado').waitFor({ timeout: 5000 }); await ctx.close();
});
await b.close();
for (const [s, n, x] of results) console.log(s.padEnd(4), n, x ? '— ' + x : '');
console.log(`\n${results.filter(r => r[0] === 'PASS').length}/${results.length} PASS`);
process.exit(results.some(r => r[0] === 'FAIL') ? 1 : 0);
