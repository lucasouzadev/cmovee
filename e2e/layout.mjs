// E2E de layout e cor: abre cada tela, folha e cartão do app, em claro e escuro e em três tamanhos de tela, e confere
// sobreposição, corte, contraste e tema (ver e2e/audit.mjs). Os testes de fluxo não pegam isso: eles clicam e leem texto,
// não olham o que ficou por cima de quê.
// Uso: node e2e/layout.mjs <url> <pasta-de-capturas>. Filtros: ONLY='regex do nome', THEMES=dark,light, SIZES=phone,small,wide.
// A API de lembretes e o clima são simulados: nada sai para a rede. Código de saída ≠ 0 se houver `erro`.
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync } from 'node:fs';
import { audit, annotate } from './audit.mjs';
const { chromium } = (() => { const r = createRequire(import.meta.url); try { return r('playwright'); } catch { return createRequire('/opt/node22/lib/node_modules/')('playwright'); } })();
const URL = process.argv[2], OUT = process.argv[3]; mkdirSync(OUT, { recursive: true });
const ONLY = process.env.ONLY ? new RegExp(process.env.ONLY) : null;
const THEMES = (process.env.THEMES ?? 'dark,light').split(',');
const SIZES = { phone: { width: 390, height: 844 }, short: { width: 390, height: 700 }, small: { width: 320, height: 568 }, wide: { width: 820, height: 1180 } };
const SIZE_LIST = (process.env.SIZES ?? 'phone,small').split(',');

const me = { latitude: -23.5614, longitude: -46.6559 };
const D = 864e5;
// Os desenhos de verdade (Phosphor, os mesmos do app): um quadrado cheio como ícone distorceria a medida de contraste.
const phos = n => /\sd="([^"]+)"/.exec(readFileSync(`${import.meta.dirname}/../node_modules/@phosphor-icons/core/assets/fill/${n}-fill.svg`, 'utf8'))[1];
const defs = [
  { id: 'w', name: 'Trabalho', iconName: 'briefcase', icon: '@', color: '#4aa8ff' }, { id: 'h', name: 'Casa', iconName: 'house', icon: '@', color: '#ffd00d' },
  { id: 'g', name: 'Academia', iconName: 'barbell', icon: '@', color: '#ff3c82' }, { id: 'm', name: 'Mercado', iconName: 'basket', icon: '@', color: '#ff9f2e' },
  { id: 'f', name: 'Niterói', iconName: 'house', icon: '@', color: '#9b8cff' }].map(d => ({ ...d, icon: phos(d.iconName) }));
const pos = { w: { lat: me.latitude - 0.002, lon: me.longitude }, h: { lat: me.latitude + 0.0006, lon: me.longitude }, g: { lat: me.latitude + 0.002, lon: me.longitude + 0.001 }, m: { lat: me.latitude, lon: me.longitude + 0.004 }, f: { lat: me.latitude + 0.09, lon: me.longitude } };
const mk = (id, title, placeId, hours, priority, status, extra = {}) => ({ id, title, notes: '', placeId, due: Date.now() + hours * 36e5, conditions: [], status, priority, ...extra });
const NE = [0.040, 0.044, 0.048, 0.052, 0.056, 0.060, 0.064];   // longitudes ao nordeste (lat +0,1): ângulos variados até a quina
const base = (extra = {}) => ({ 'bussola.vista.v1': 'bussola', 'bussola.intro.v1': true, 'bussola.nome.v1': 'Mira Kim', 'bussola.lugares-defs.v1': defs, 'bussola.lugares.v1': pos, ...extra });
const done = Array.from({ length: 6 }, (_, i) => mk('x' + i, 'Feita ' + i, ['w', 'h', 'g'][i % 3], 0, 2, 'done', { doneAt: Date.now() - i * D - 36e5, xp: 25, due: Date.now() - i * D }));
const many = [mk('a', 'Reunião com o time', 'w', 3, 3, 'open', { notes: 'Levar o relatório e a planilha de custos.', conditions: [{ kind: 'weekdays', days: [1, 2, 3, 4, 5] }] }), mk('b', 'Treino de pernas', 'g', 5, 2, 'open', { step: 1 }), mk('c', 'Comprar frutas', 'm', 8, 1, 'open', { step: 2 }), mk('d', 'Pagar a conta de luz', 'h', -2, 2, 'open'), ...done];
const far = [mk('a', 'Ir a Niterói', 'f', 3, 2, 'active'), mk('b', 'Pagar a conta de luz', 'h', 2, 2, 'open')];   // com missão em Casa: a folha do lugar fica alta, como no aparelho

const tick = (p, ms = 500) => p.waitForTimeout(ms);
const click = async (p, loc, ms = 500) => { await loc.first().click(); await tick(p, ms); };
const SHEET = ['.sheet'];

/** Cada cenário: nome, o que está salvo no aparelho, como chegar à tela e o que deve estar inteiro e livre nela.
 *  `scope` é a superfície em primeiro plano: tudo dentro dela tem de aparecer inteiro, sem nada de fora pintado por cima. */
const place = async (p, name) => { await click(p, p.locator('.places-btn'), 900); await click(p, p.locator('.sheet .row', { hasText: name }), 900); };
// Com uma missão só a lista já abre com ela expandida; clicar de novo a fecharia.
const expand = async p => { if (!await p.locator('.mission.isOpen').count()) await click(p, p.locator('.mission .row'), 600); };
const openMenu = async p => click(p, p.locator('.pill'), 700);
const form = async p => { await place(p, 'Casa'); await click(p, p.getByRole('button', { name: /Criar missão aqui/ }), 800); };
const more = async p => { const h = p.getByRole('button', { name: /^Mais opções/ }); if (await h.count() && (await h.getAttribute('aria-expanded')) === 'false') await click(p, h, 500); };
const profile = { ...base({ 'bussola.vista.v1': 'perfil', 'bussola.missoes.v1': many }) };
const tasksOpen = async p => click(p, p.locator('.profile .row').first(), 700);
const mapOpen = async p => { await p.waitForSelector('.mapbtn', { timeout: 30000 }); await tick(p, 1200); await click(p, p.locator('.mapbtn'), 4500); };
const CARD = ['.card[role=dialog]'];
const scenarios = [
  // --- bússola ---
  { name: 'bússola: com missões', seed: base({ 'bussola.missoes.v1': many }), scope: ['body'] },
  { name: 'bússola: seguindo missão longe (aviso "destino longe")', seed: base({ 'bussola.missoes.v1': far }), scope: ['body'] },
  { name: 'bússola: sem missões (pílula Criar missão)', seed: base(), scope: ['body'] },
  { name: 'bússola: GPS bloqueado (convite)', seed: base(), scope: ['body'], ctx: { permissions: [] } },
  { name: 'Criar missão: menu Diária/Trilha', seed: base(), scope: ['[role=menu]'], go: openMenu },
  { name: 'onboarding: primeiro passo', seed: {}, scope: ['.shade'] },
  { name: 'onboarding: último passo', seed: {}, scope: ['.shade'], go: async p => { for (let i = 0; i < 6 && await p.locator('.go').innerText() !== 'Começar'; i++) await click(p, p.locator('.go'), 600); } },
  // --- folhas ---
  { name: 'folha: Lugares', seed: base({ 'bussola.missoes.v1': many }), scope: SHEET, go: async p => click(p, p.locator('.places-btn'), 900) },
  { name: 'folha: Lugares vazia', seed: base({ 'bussola.lugares-defs.v1': [], 'bussola.lugares.v1': {} }), scope: SHEET, go: async p => click(p, p.locator('.places-btn'), 900) },
  { name: 'folha: um lugar (Casa) com aviso "destino longe" ativo', seed: base({ 'bussola.missoes.v1': far }), scope: SHEET, go: p => place(p, 'Casa') },
  { name: 'folha: um lugar (Niterói, longe)', seed: base({ 'bussola.missoes.v1': far }), scope: SHEET, go: p => place(p, 'Niterói') },
  { name: 'folha: missões do lugar, uma aberta', seed: base({ 'bussola.missoes.v1': many }), scope: SHEET, go: async p => { await place(p, 'Trabalho'); await click(p, p.getByRole('button', { name: /Missões aqui/ }), 800); await expand(p); } },
  { name: 'folha: nome do lugar', seed: base({ 'bussola.missoes.v1': many }), scope: SHEET, go: async p => { await place(p, 'Casa'); await click(p, p.getByRole('button', { name: /^Nome/ }), 700); } },
  { name: 'folha: ícone do lugar', seed: base({ 'bussola.missoes.v1': many }), scope: SHEET, go: async p => { await place(p, 'Casa'); await click(p, p.getByRole('button', { name: /^Ícone/ }), 900); } },
  { name: 'folha: cor do lugar', seed: base({ 'bussola.missoes.v1': many }), scope: SHEET, go: async p => { await place(p, 'Casa'); await click(p, p.getByRole('button', { name: /^Cor/ }), 900); } },
  { name: 'folha: onde fica o lugar', seed: base({ 'bussola.missoes.v1': many }), scope: SHEET, go: async p => { await place(p, 'Casa'); await click(p, p.getByRole('button', { name: /^Onde fica/ }), 900); } },
  { name: 'folha: lugar novo', seed: base(), scope: SHEET, go: async p => { await click(p, p.locator('.places-btn'), 900); await click(p, p.locator('.sheet .add'), 900); } },
  { name: 'folha: trilha', seed: base(), scope: SHEET, go: async p => { await openMenu(p); await click(p, p.getByRole('menuitem', { name: /Trilha/ }), 900); } },
  // --- formulário ---
  { name: 'formulário: missão nova', seed: base({ 'bussola.missoes.v1': many }), scope: SHEET, go: form },
  { name: 'formulário: missão nova, "Mais opções" aberto', seed: base({ 'bussola.missoes.v1': many }), scope: SHEET, go: async p => { await form(p); await more(p); } },
  { name: 'formulário: prazo em rolo aberto', seed: base({ 'bussola.missoes.v1': many }), scope: SHEET, go: async p => { await form(p); await more(p); await click(p, p.getByRole('button', { name: /^Prazo:/ }), 700); } },
  { name: 'formulário: missão programada (início ligado)', seed: base({ 'bussola.missoes.v1': many }), scope: SHEET, go: async p => { await form(p); await click(p, p.getByRole('button', { name: /Mais opções/ })); await click(p, p.getByRole('switch', { name: /Programar início/ }), 700); } },
  { name: 'tarefas: com missão agendada', seed: { ...profile, 'bussola.missoes.v1': [mk('s', 'Treinar', 'g', 5, 2, 'open', { startAt: Date.now() + 3 * 36e5 }), ...many] }, scope: ['.tasks:not(.group)'], go: tasksOpen },
  { name: 'formulário: condições abertas', seed: base({ 'bussola.missoes.v1': many }), scope: SHEET, go: async p => { await form(p); await more(p); await click(p, p.getByRole('button', { name: /^Condições/ }), 600); } },
  { name: 'formulário: lista de lugares aberta', seed: base({ 'bussola.missoes.v1': many }), scope: SHEET, go: async p => { await form(p); await click(p, p.getByRole('button', { name: /^Lugar:/ }), 600); } },
  { name: 'formulário: editar missão com condições e notas', seed: base({ 'bussola.missoes.v1': many }), scope: SHEET, go: async p => { await place(p, 'Trabalho'); await click(p, p.getByRole('button', { name: /Missões aqui/ }), 800); await expand(p); await click(p, p.getByRole('button', { name: /^Editar/ }).first(), 800); } },
  { name: 'diálogo: apagar missão', seed: base({ 'bussola.missoes.v1': many }), scope: ['[role=alertdialog]'], go: async p => { await place(p, 'Trabalho'); await click(p, p.getByRole('button', { name: /Missões aqui/ }), 800); await expand(p); await click(p, p.getByRole('button', { name: /^Editar/ }).first(), 800); await click(p, p.getByRole('button', { name: 'Apagar', exact: true }), 800); } },
  // --- telas ---
  { name: 'perfil: diário', seed: profile, scope: ['.profile'] },
  { name: 'perfil: semana', seed: profile, scope: ['.profile'], go: async p => click(p, p.getByRole('tab', { name: /Semana/ }), 700) },
  { name: 'perfil: ajustes', seed: profile, scope: ['.profile'], go: async p => click(p, p.getByRole('tab', { name: /Ajustes/ }), 700) },
  { name: 'perfil: menu do avatar', seed: profile, scope: ['[role=menu]'], go: async p => click(p, p.locator('.avatar'), 700) },
  { name: 'tarefas', seed: profile, scope: ['.tasks:not(.group)'], go: tasksOpen },
  { name: 'tarefas: vazia', seed: { ...profile, 'bussola.missoes.v1': [] }, scope: ['.tasks:not(.group)'], go: tasksOpen },
  // --- mapa ---
  { name: 'mapa: aberto', seed: base({ 'bussola.missoes.v1': many }), scope: CARD, go: mapOpen },
  { name: 'mapa: seguindo missão longe', seed: base({ 'bussola.missoes.v1': far }), scope: CARD, go: mapOpen },
  // O indicador de borda dá a volta inteira: lugares longe ao norte, leste, sul e oeste caem cada um na sua borda (o de baixo nunca aparecia).
  { name: 'mapa: pinos longe nos quatro lados', seed: base({ 'bussola.lugares.v1': { ...pos, n: { lat: me.latitude + 0.05, lon: me.longitude }, e: { lat: me.latitude, lon: me.longitude + 0.05 }, s: { lat: me.latitude - 0.05, lon: me.longitude }, o: { lat: me.latitude, lon: me.longitude - 0.05 } },
      'bussola.lugares-defs.v1': [...defs, ...['n', 'e', 's', 'o'].map(id => ({ ...defs[0], id, name: 'Longe ' + id.toUpperCase() }))],
      'bussola.missoes.v1': [...['n', 'e', 's', 'o'].map(id => mk('f' + id, 'Longe ' + id, id, 6, 2, 'open'))] }), scope: CARD, go: mapOpen,
    after: async p => {
      const box = await p.locator('.card canvas').first().boundingBox(); if (!box) return ['o mapa não apareceu'];
      const chips = await p.locator('.card .pin.chip').evaluateAll(els => els.map(e => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, t: e.getAttribute('aria-label') }; }));
      const at = (f) => chips.filter(c => f({ x: (c.x - box.x) / box.width, y: (c.y - box.y) / box.height })).length;
      const out = [];
      if (!at(c => c.y > 0.7)) out.push('nenhum indicador na metade de baixo: o de um lugar ao sul deveria ficar na borda de baixo');
      if (!at(c => c.y < 0.3)) out.push('nenhum indicador na faixa de cima');
      if (!at(c => c.x < 0.2)) out.push('nenhum indicador na borda esquerda');
      if (!at(c => c.x > 0.8)) out.push('nenhum indicador na borda direita');
      return out;
    } },
  // O traço de borda anda pelo contorno arredondado: lugares ao nordeste em ângulos variados; um deles cai na quina e o traço curva (caixa com largura E altura),
  // e nenhum sai do cartão.
  { name: 'mapa: arco de proximidade no canto curvo', seed: base({ 'bussola.lugares.v1': { ...pos, ...Object.fromEntries(NE.map((lon, i) => ['ne' + i, { lat: me.latitude + 0.1, lon: me.longitude + lon }])) },
      'bussola.lugares-defs.v1': [...defs, ...NE.map((_, i) => ({ ...defs[0], id: 'ne' + i, name: 'Longe NE' + i }))],
      'bussola.missoes.v1': NE.map((_, i) => mk('fne' + i, 'Longe NE' + i, 'ne' + i, 6, 1, 'open', { due: Date.now() + 3600e3 })) }), scope: CARD, go: mapOpen,
    after: async p => {
      const rs = await p.locator('.card svg.over path.rim').evaluateAll(els => els.map(e => { const b = e.getBBox(), c = e.ownerSVGElement.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height, cw: c.width, ch: c.height }; }));
      if (!rs.length) return ['não apareceu nenhum traço de borda para lugares fora da vista'];
      const out = [];
      if (rs.some(r => r.x < 0 || r.y < 0 || r.x + r.w > r.cw || r.y + r.h > r.ch)) out.push('um traço sai do cartão');
      if (!rs.some(r => r.w > 14 && r.h > 14)) out.push('nenhum traço curva no canto: ' + rs.map(r => `${r.w.toFixed(0)}×${r.h.toFixed(0)}`).join(', '));
      return out;
    } },
  { name: 'mapa: pino aberto (painel do lugar)', seed: base({ 'bussola.missoes.v1': many }), scope: CARD, go: async p => { await mapOpen(p); await click(p, p.locator('.card .pin').first(), 900); } },
  // --- momentos ---
  { name: 'subir de nível: cartão', seed: base({ 'bussola.missoes.v1': [mk('a', 'Pão', 'm', 5, 1, 'open'), mk('xb', 'Bônus', 'w', 0, 2, 'done', { doneAt: Date.now() - D, xp: 99, due: Date.now() - D })] }), scope: ['.card:not([role=dialog])'], go: async p => { await openMenu(p); await expand(p); await click(p, p.locator('.mission.isOpen .btn-done'), 600); await p.waitForSelector('text=Continuar'); await tick(p, 1500); } },
  { name: 'depois de concluir: aviso "Missão concluída" na tela', seed: base({ 'bussola.missoes.v1': [mk('a', 'Pão', 'm', 5, 1, 'open'), mk('xb', 'Bônus', 'w', 0, 2, 'done', { doneAt: Date.now() - D, xp: 10, due: Date.now() - D })] }), scope: ['body'], go: async p => { await openMenu(p); await expand(p); await click(p, p.locator('.mission.isOpen .btn-done'), 1000); },
    // O aviso passa por cima do selo do avatar ("1") de propósito e por poucos segundos: o texto medido ali é o do selo escurecido, não um defeito.
    skip: [{ kind: 'contraste', match: '^texto "1"' }] },
];

const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const results = [];
const jobs = [];
for (const sc of scenarios) for (const size of SIZE_LIST) for (const theme of THEMES) {
  const name = `${sc.name} · ${theme === 'light' ? 'claro' : 'escuro'} · ${size}`;
  if (!ONLY || ONLY.test(name)) jobs.push({ sc, size, theme, name });
}
async function run({ sc, size, theme, name }) {
  const ctx = await b.newContext({ viewport: SIZES[size], deviceScaleFactor: 1, hasTouch: true, isMobile: size !== 'wide', geolocation: me, permissions: ['geolocation'], colorScheme: theme, locale: 'pt-BR', ...(sc.ctx ?? {}) });
  await ctx.addInitScript(seed => { for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, JSON.stringify(v)); }, sc.seed);
  await ctx.route('**/api/lembretes', r => r.fulfill({ json: { booked: {} } }));
  await ctx.route('**/api.open-meteo.com/**', r => r.fulfill({ json: { current: { precipitation: 0 } } }));
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  try {
    await p.goto(URL); await tick(p, 4000);
    await sc.go?.(p, ctx);
    const issues = await audit(p, { scope: sc.scope, theme, skip: sc.skip });
    for (const what of (await sc.after?.(p)) ?? []) issues.push({ kind: 'regra', level: 'erro', what, ids: [] });
    if (errs.length) issues.push({ kind: 'js', level: 'erro', what: 'erro de JavaScript: ' + errs[0], ids: [] });
    if (issues.length) await annotate(p, issues, `${OUT}/${name.replace(/[^\w]+/g, '-')}.png`);
    results.push({ name, issues, ok: !issues.some(i => i.level === 'erro') });
  } catch (e) { results.push({ name, issues: [{ kind: 'js', level: 'erro', what: 'o cenário não rodou: ' + String(e.message).split('\n').slice(0, 3).join(' ').replace(/\s+/g, ' '), ids: [] }], ok: false }); }
  await ctx.close();
}
// Em paralelo (JOBS contextos por vez): cada tela é independente e o Chromium sem GPU é o que mais pesa.
const queue = [...jobs];
await Promise.all(Array.from({ length: Number(process.env.JOBS ?? 3) }, async () => { for (let j = queue.shift(); j; j = queue.shift()) await run(j); }));
await b.close();
results.sort((x, y) => x.name.localeCompare(y.name, 'pt'));
for (const r of results) {
  console.log(`${r.ok ? 'PASS' : 'FAIL'} ${r.name}`);
  for (const i of r.issues) console.log(`   ${i.level === 'erro' ? '✗' : '·'} [${i.kind}] ${i.what}`);
}
const fails = results.filter(r => !r.ok).length;
console.log(`\n${results.length - fails}/${results.length} telas sem erro de layout; ${results.reduce((n, r) => n + r.issues.filter(i => i.level === 'aviso').length, 0)} avisos`);
process.exit(fails ? 1 : 0);
