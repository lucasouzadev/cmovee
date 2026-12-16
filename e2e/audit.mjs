// Verificador de interface: olha a tela como ela foi pintada, não o que o código diz que deveria estar lá.
// Os testes de fluxo (ui.mjs, jornada.mjs) clicam e conferem textos; este confere geometria e cor:
//   cobertura   — algo pintado por cima de um botão, campo ou texto que não faz parte dele (mesmo com pointer-events: none,
//                 que deixa o toque passar mas continua escondendo o conteúdo: foi assim o aviso do mapa sobre a folha)
//   fora        — controle ou texto que passa da borda da tela sem poder rolar até ele
//   cortado     — texto que o contêiner esconde sem reticências
//   scroll-x    — a página inteira rola de lado
//   contraste   — texto e ícones contra o que realmente aparece atrás deles (medido nos pixels da captura)
//   alvo        — área de toque pequena demais
//   tema        — superfície escura no tema claro ou o contrário
// `erro` reprova o teste; `aviso` só aparece no relatório.
import { Buffer } from 'node:buffer';

/** Limites. WCAG 2.x AA: 4,5:1 para texto comum, 3:1 para texto grande e ícones. */
/** Fora da auditoria, nem como alvo nem como o que cobre:
 *  .sr/.sr-only: texto só para leitor de tela (1×1 px de propósito); .layer: camadas desenhadas da bússola (arte, não caixa);
 *  .ring: anel de progresso do avatar, o trilho fraco é de propósito; svg.over: véu escuro do mapa; .ring svg: trilho e arco de progresso (o trilho é fraco de propósito); .quiet: lugar sem missão, apagado de propósito; .sticker: adesivos são arte (várias cores, o ganho e o apagado), não ícone de interface. */
export const IGNORE = '[data-audit-ignore], .sr, .sr-only, .layer, svg.ring, .ring svg, .sticker, svg.over, .quiet';
/** Cortinas que ficam atrás de folhas e menus: cobertas por eles de propósito, não são alvo (mas continuam sendo coberturas válidas). */
export const DECOR = '.scrim, .dim, .veil, .shade';
/** touchErr: WCAG 2.2 AA (2.5.8) pede 24×24 px; touchWarn: 44 pt é o que a Apple recomenda. */
/** Camadas que aparecem por pouco tempo e somem sozinhas. */
export const TRANSIENT = '.notice, .xpfly';
export const LIMITS = { textErr: 3, textWarn: 4.5, iconErr: 3, iconHard: 1.6, touchErr: 24, touchWarn: 44, areaMin: 0.12 };

/** Roda dentro da página. Devolve { issues, samples }: os problemas geométricos já resolvidos e os trechos a medir em pixels. */
function collect({ scope, ignore, decor, transient, limits }) {
  const vw = innerWidth, vh = innerHeight;
  const issues = [];
  const samples = [];
  const cs = el => getComputedStyle(el);
  const roots = scope.flatMap(s => [...document.querySelectorAll(s)]);
  let ids = 0;
  const tag = el => { if (!el.dataset.audit) el.dataset.audit = String(++ids); return el.dataset.audit; };
  const desc = el => {
    if (el instanceof SVGElement && el.closest('button, a, [role=button]')) return `ícone de ${desc(el.closest('button, a, [role=button]'))}`;
    const t = (el.getAttribute('aria-label') || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 32);
    const c = [...el.classList].filter(x => !/^svelte-/.test(x)).slice(0, 2).join('.');
    return `${el.tagName.toLowerCase()}${c ? '.' + c : ''}${t ? ` "${t}"` : ''}`;
  };
  const opacityOf = el => { let o = 1; for (let e = el; e && e.nodeType === 1; e = e.parentElement) o *= +cs(e).opacity; return o; };
  const hidden = el => { const s = cs(el); return s.display === 'none' || s.visibility === 'hidden' || opacityOf(el) < .05; };
  const parse = c => { const m = /rgba?\(([^)]+)\)/.exec(c); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p[3] ?? 1 }; };
  const inside = el => roots.some(r => r.contains(el));
  const scrolls = (el, axis) => {
    for (let a = el.parentElement; a; a = a.parentElement) {
      const s = cs(a), o = axis === 'x' ? s.overflowX : s.overflowY;
      if ((o === 'auto' || o === 'scroll') && (axis === 'x' ? a.scrollWidth > a.clientWidth + 1 : a.scrollHeight > a.clientHeight + 1)) return true;
    }
    return false;
  };
  /** Parte do retângulo que de fato aparece: dentro da tela e dos contêineres que cortam. */
  const visible = (el, rect = el.getBoundingClientRect()) => {
    let L = Math.max(rect.left, 0), T = Math.max(rect.top, 0), R = Math.min(rect.right, vw), B = Math.min(rect.bottom, vh);
    for (let a = el.parentElement; a && a !== document.documentElement; a = a.parentElement) {
      const s = cs(a);
      if (s.overflowX !== 'visible' || s.overflowY !== 'visible') {
        const r = a.getBoundingClientRect();
        if (s.overflowX !== 'visible') { L = Math.max(L, r.left); R = Math.min(R, r.right); }
        if (s.overflowY !== 'visible') { T = Math.max(T, r.top); B = Math.min(B, r.bottom); }
      }
      if (s.position === 'fixed') break;
    }
    return R - L > 0.5 && B - T > 0.5 ? { L, T, R, B } : null;
  };
  const related = (u, t) => u === t || t.contains(u) || u.contains(t);
  /** O elemento deixa algo na tela? Texto próprio, fundo, imagem, sombra de vidro. */
  const painted = u => {
    if (u.closest(ignore) || hidden(u)) return false;
    // Canvas é a camada de vidro e o mapa (desenho, não caixa); o <svg> raiz só tem caixa, quem pinta são as formas dentro dele.
    if (/^(CANVAS)$/i.test(u.tagName) || u instanceof SVGSVGElement) return false;
    if (/^(IMG|VIDEO)$/i.test(u.tagName)) return true;
    if (u instanceof SVGElement) { const s = cs(u), f = parse(s.fill), k = parse(s.stroke); return !!((s.fill !== 'none' && f && f.a >= .05) || (s.stroke !== 'none' && k && k.a >= .05)) && /^(path|circle|rect|line|polyline|polygon|ellipse|text)$/i.test(u.tagName); }
    const s = cs(u), bg = parse(s.backgroundColor);
    if ((bg && bg.a >= .05) || s.backgroundImage !== 'none') return true;
    if (s.backdropFilter && s.backdropFilter !== 'none') return true;
    for (const n of u.childNodes) if (n.nodeType === 3 && n.textContent.trim()) return true;
    return false;
  };
  const coverer = (t, x, y) => {
    for (const u of document.elementsFromPoint(x, y)) { if (related(u, t)) return null; if (painted(u)) return u; }
    return null;
  };
  const points = v => {
    const w = v.R - v.L, h = v.B - v.T, xs = w > 24 ? [.2, .5, .8] : [.5], ys = h > 24 ? [.25, .75] : [.5];
    return ys.flatMap(fy => xs.map(fx => [v.L + w * fx, v.T + h * fy]));
  };
  const seen = new Set();
  const covered = (t, v, label) => {
    const pts = points(v); const hits = new Map();
    for (const [x, y] of pts) { const u = coverer(t, x, y); if (u) hits.set(u, (hits.get(u) ?? 0) + 1); }
    if (!hits.size) return;
    const [[u, n]] = [...hits].sort((a, b) => b[1] - a[1]);
    // Um ponto só em cantos arredondados não vale; pelo menos uma fração das amostras tem de estar escondida.
    if (n / pts.length < limits.areaMin) return;
    const key = tag(t) + '>' + tag(u); if (seen.has(key)) return; seen.add(key);
    // Aviso passageiro (toast, +XP voando) cobre o que está embaixo por alguns segundos e sai sozinho: vira aviso, não erro.
    issues.push({ kind: 'cobertura', level: u.closest(transient) ? 'aviso' : 'erro', what: `${label} ${desc(t)} está coberto por ${desc(u)} (${n}/${pts.length} pontos)`, ids: [tag(t), tag(u)] });
  };

  // ---- controles ----
  const CTRL = 'button, a[href], input, select, textarea, [role=button], [role=menuitem], [role=option], [role=switch], [role=tab], [role=slider], [role=spinbutton], [role=checkbox], [role=radio], summary';
  const ctrls = roots.flatMap(r => [...r.querySelectorAll(CTRL), ...(r.matches(CTRL) ? [r] : [])]).filter(e => !e.closest(ignore) && !e.matches(decor) && !e.closest('[aria-hidden=true]') && !hidden(e) && !e.disabled);   // aria-hidden: não é controle de verdade (item da roda, que se usa pela própria roda)
  for (const el of new Set(ctrls)) {
    const rect = el.getBoundingClientRect(); if (rect.width < 1 || rect.height < 1) continue;
    const v = visible(el); if (!v) continue;
    covered(el, v, 'controle');
    if (!el.matches('input[type=checkbox], input[type=radio], input[type=range]') || true) {
      // checkbox e rádio pequenos valem pelo rótulo clicável que os envolve
      const lab = el.closest('label') ?? (el.id ? document.querySelector(`label[for="${CSS.escape(el.id)}"]`) : null);
      const lr = lab ? lab.getBoundingClientRect() : rect;
      const w = Math.max(rect.width, lr.width), h = Math.max(rect.height, lr.height), m = Math.min(w, h);
      if (!el.closest('[data-audit-skip-size]') && !(el.tagName === 'INPUT' && el.type === 'hidden')) {
        if (m < limits.touchErr) issues.push({ kind: 'alvo', level: 'erro', what: `controle ${desc(el)} tem ${Math.round(w)}×${Math.round(h)} px (mínimo ${limits.touchErr})`, ids: [tag(el)] });
        else if (m < limits.touchWarn) issues.push({ kind: 'alvo', level: 'aviso', what: `controle ${desc(el)} tem ${Math.round(w)}×${Math.round(h)} px (ideal ${limits.touchWarn})`, ids: [tag(el)] });
      }
    }
    const over = (rect.left < -2 && !scrolls(el, 'x')) || (rect.right > vw + 2 && !scrolls(el, 'x')) || (rect.top < -2 && !scrolls(el, 'y')) || (rect.bottom > vh + 2 && !scrolls(el, 'y'));
    if (over) issues.push({ kind: 'fora', level: 'erro', what: `controle ${desc(el)} passa da borda da tela (${Math.round(rect.left)},${Math.round(rect.top)} → ${Math.round(rect.right)},${Math.round(rect.bottom)} em ${vw}×${vh})`, ids: [tag(el)] });
  }

  // ---- textos ----
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  const textEls = new Map();
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const el = n.parentElement; if (!el || !n.textContent.trim() || !inside(el)) continue;
    if (el.closest('script, style, noscript, [aria-hidden=true], [disabled], [aria-disabled=true]') || el.closest(ignore) || hidden(el)) continue;
    range.selectNodeContents(n);
    const list = textEls.get(el) ?? []; for (const r of range.getClientRects()) if (r.width > 1 && r.height > 1) list.push(r); textEls.set(el, list);
  }
  for (const [el, rects] of textEls) {
    const v = visible(el); if (!v) continue;
    const s = cs(el), fg = parse(s.color); if (!fg) continue;
    const text = el.textContent.replace(/\s+/g, ' ').trim().slice(0, 40);
    const size = parseFloat(s.fontSize), bold = parseInt(s.fontWeight, 10) >= 700;
    for (const r of rects) {
      const rv = { L: Math.max(r.left, v.L), T: Math.max(r.top, v.T), R: Math.min(r.right, v.R), B: Math.min(r.bottom, v.B) };
      if (rv.R - rv.L < 1 || rv.B - rv.T < 1) continue;
      covered(el, rv, 'texto');
      samples.push({ id: tag(el), kind: 'texto', text, rect: [rv.L, rv.T, rv.R, rv.B], fg, opacity: opacityOf(el), large: size >= 24 || (size >= 18.66 && bold), size });
    }
    if (rects.some(r => (r.left < -2 || r.right > vw + 2) ) && !scrolls(el, 'x')) issues.push({ kind: 'fora', level: 'erro', what: `texto ${desc(el)} passa da borda lateral da tela`, ids: [tag(el)] });
    // texto cortado pelo próprio contêiner, sem reticências
    const clipX = s.overflowX !== 'visible' && el.scrollWidth > el.clientWidth + 1 && s.textOverflow !== 'ellipsis' && !(s.overflowX === 'auto' || s.overflowX === 'scroll');
    const clipY = s.overflowY !== 'visible' && el.scrollHeight > el.clientHeight + 2 && !(s.overflowY === 'auto' || s.overflowY === 'scroll') && !s.webkitLineClamp?.match(/\d/) && s.display !== 'contents';
    if (clipX || clipY) issues.push({ kind: 'cortado', level: 'erro', what: `texto ${desc(el)} é cortado pelo contêiner (${el.scrollWidth}×${el.scrollHeight} em ${el.clientWidth}×${el.clientHeight})`, ids: [tag(el)] });
  }
  // campos de texto: o valor e o placeholder também são lidos
  for (const el of new Set(ctrls.filter(e => /^(INPUT|TEXTAREA)$/.test(e.tagName) && !/^(checkbox|radio|range|hidden|submit|button|file)$/.test(e.type)))) {
    const v = visible(el); if (!v) continue;
    const empty = !el.value;
    const c = parse(empty ? cs(el, '::placeholder').color : cs(el).color); if (!c) continue;
    samples.push({ id: tag(el), kind: 'campo', text: (empty ? el.placeholder : el.value) || '(vazio)', rect: [v.L, v.T, v.R, v.B], fg: c, opacity: opacityOf(el), large: false, size: parseFloat(cs(el).fontSize), placeholder: empty });
  }
  // ícones: 3:1, medido na forma que de fato é desenhada (o `fill` do <svg> raiz é só o padrão preto herdado)
  for (const el of roots.flatMap(r => [...r.querySelectorAll('svg')])) {
    if (hidden(el) || el.closest(ignore)) continue;
    const v = visible(el); if (!v || v.R - v.L < 8) continue;
    let best = null;
    for (const sh of el.querySelectorAll('path, circle, rect, line, polyline, polygon, ellipse')) {
      const s = cs(sh), f = s.fill !== 'none' && parse(s.fill), st = s.stroke !== 'none' && parse(s.stroke);
      const c = f && f.a > .05 ? f : st && st.a > .05 ? st : null; if (!c) continue;
      const bb = sh.getBoundingClientRect(), area = bb.width * bb.height;
      if (!best || area > best.area) best = { c, area, op: opacityOf(sh) };
    }
    if (!best) continue;
    samples.push({ id: tag(el), kind: 'icone', text: desc(el), rect: [v.L, v.T, v.R, v.B], fg: best.c, opacity: best.op, large: true, size: 24 });
  }
  // a página não pode rolar de lado
  const de = document.documentElement;
  if (de.scrollWidth > vw + 1) issues.push({ kind: 'scroll-x', level: 'erro', what: `a página rola de lado (${de.scrollWidth} px em ${vw} px)`, ids: [] });
  // superfícies das folhas e telas: precisam combinar com o tema (medidas nos pixels, depois)
  const surfaces = roots.filter(r => /sheet|tasks|profile|panel/i.test(r.className?.toString() ?? '')).map(r => { const v = visible(r); return v ? { id: tag(r), text: desc(r), rect: [v.L, v.T, v.R, v.B] } : null; }).filter(Boolean);
  return { issues, samples, surfaces };
}

const lum = ({ r, g, b }) => { const f = c => { c /= 255; return c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b); };

/** Roda dentro da página: com a captura em mãos, mede o contraste de cada trecho contra o fundo que foi pintado. */
async function measure({ png, samples, surfaces, limits, theme }) {
  const bmp = await createImageBitmap(await (await fetch('data:image/png;base64,' + png)).blob());
  const cv = new OffscreenCanvas(bmp.width, bmp.height), g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(bmp, 0, 0);
  const k = bmp.width / innerWidth;
  const L = ({ r, g, b }) => { const f = c => { c /= 255; return c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b); };
  const pixels = (rect, pad = 0) => {
    const x0 = Math.max(0, Math.floor((rect[0] - pad) * k)), y0 = Math.max(0, Math.floor((rect[1] - pad) * k));
    const x1 = Math.min(bmp.width, Math.ceil((rect[2] + pad) * k)), y1 = Math.min(bmp.height, Math.ceil((rect[3] + pad) * k));
    if (x1 <= x0 || y1 <= y0) return [];
    const d = g.getImageData(x0, y0, x1 - x0, y1 - y0).data, out = [], step = Math.max(1, Math.floor((d.length / 4) / 1500));
    for (let i = 0; i < d.length; i += 4 * step) out.push({ r: d[i], g: d[i + 1], b: d[i + 2] });
    return out;
  };
  const med = a => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
  const out = [];
  // anel de 2 a 5 px em volta do retângulo: o que aparece logo atrás de um ícone (um ícone ocupa metade da própria caixa, o anel não)
  const ring = rect => {
    const out = [], x0 = rect[0] - 5, y0 = rect[1] - 5, x1 = rect[2] + 5, y1 = rect[3] + 5;
    const strip = (a, b, c, d) => out.push(...pixels([a, b, c, d]));
    strip(x0, y0, x1, rect[1] - 2); strip(x0, rect[3] + 2, x1, y1); strip(x0, rect[1], rect[0] - 2, rect[3]); strip(rect[2] + 2, rect[1], x1, rect[3]);
    return out;
  };
  for (const s of samples) {
    const px = pixels(s.rect); if (px.length < 4) continue;
    let bg;
    if (s.kind === 'icone') {
      const rp = ring(s.rect); if (rp.length < 4) continue;
      bg = { r: med(rp.map(p => p.r)), g: med(rp.map(p => p.g)), b: med(rp.map(p => p.b)) };
    } else {
      // fundo = a metade dos pixels mais distante da cor do texto (o texto em si é minoria na caixa)
      const dist = p => Math.abs(p.r - s.fg.r) + Math.abs(p.g - s.fg.g) + Math.abs(p.b - s.fg.b);
      const far = [...px].sort((a, b) => dist(b) - dist(a)).slice(0, Math.max(2, px.length >> 1));
      bg = { r: med(far.map(p => p.r)), g: med(far.map(p => p.g)), b: med(far.map(p => p.b)) };
    }
    const a = Math.min(1, s.fg.a * s.opacity);
    const fg = { r: s.fg.r * a + bg.r * (1 - a), g: s.fg.g * a + bg.g * (1 - a), b: s.fg.b * a + bg.b * (1 - a) };
    const l1 = L(fg), l2 = L(bg), ratio = (Math.max(l1, l2) + .05) / (Math.min(l1, l2) + .05);
    const hex = c => '#' + [c.r, c.g, c.b].map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
    out.push({ id: s.id, kind: s.kind, text: s.text, ratio, large: s.large, placeholder: s.placeholder, cores: `${hex(fg)} sobre ${hex(bg)}` });
  }
  const tone = [];
  for (const f of surfaces) {
    const px = pixels(f.rect); if (px.length < 8) continue;
    const l = med(px.map(L));
    tone.push({ id: f.id, text: f.text, l });
  }
  return { out, tone };
}

/** Audita a tela que está aberta. `scope`: seletores do que deve estar inteiro e livre (a folha aberta, a tela, o cartão...). */
export async function audit(page, { scope = ['body'], ignore = IGNORE, decor = DECOR, transient = TRANSIENT, theme = 'dark', skip = [] } = {}) {
  await page.evaluate(() => document.fonts?.ready);
  // pointer-events: auto em tudo faz elementsFromPoint listar também o que deixa o toque passar; animações paradas no fim
  // (a captura e a medição veem o mesmo quadro). O estilo só sai depois da captura, senão as animações recomeçam.
  await page.addStyleTag({ content: '*{pointer-events:auto!important;animation:none!important;transition:none!important}' }).then(h => h.evaluate(e => e.id = '__audit'));
  await page.waitForTimeout(120);
  const snap = await page.evaluate(collect, { scope, ignore, decor, transient, limits: LIMITS });
  // a captura precisa mostrar o que o usuário vê; o estilo de auditoria já foi removido (só mudava eventos e animações)
  const png = (await page.screenshot({ type: 'png' })).toString('base64');
  const { out, tone } = await page.evaluate(measure, { png, samples: snap.samples, surfaces: snap.surfaces, limits: LIMITS, theme });
  await page.evaluate(() => document.getElementById('__audit')?.remove());
  const issues = [...snap.issues];
  for (const o of out) {
    // Ícone: o fundo vem de um anel em volta dele e a cor costuma ser a do lugar, escolhida pela pessoa. Só reprova o que some
    // (< iconHard); entre isso e 3:1 vira aviso.
    const lim = o.kind === 'icone' ? LIMITS.iconHard : o.large ? LIMITS.iconErr : LIMITS.textErr;
    const ok = o.large || o.kind === 'icone' ? LIMITS.iconErr : LIMITS.textWarn;
    // Marcador sobre o mapa/vidro: o fundo é imagem ao vivo e a cor é a que a pessoa escolheu para o lugar; só avisa.
    const marker = o.kind === 'icone' && /button\.(pin|spot)/.test(o.text);
    if (o.ratio < lim && marker) issues.push({ kind: 'contraste', level: 'aviso', what: `${o.kind} "${o.text}" (marcador sobre mapa) tem contraste ${o.ratio.toFixed(2)}:1 (${o.cores})`, ids: [o.id] });
    else if (o.ratio < lim) issues.push({ kind: 'contraste', level: 'erro', what: `${o.kind} "${o.text}" tem contraste ${o.ratio.toFixed(2)}:1 (mínimo ${lim}:1; ${o.cores})`, ids: [o.id] });
    else if (o.ratio < ok) issues.push({ kind: 'contraste', level: 'aviso', what: `${o.kind} "${o.text}" tem contraste ${o.ratio.toFixed(2)}:1 (ideal ${ok}:1; ${o.cores})`, ids: [o.id] });
  }
  for (const t of tone) {
    if (theme === 'light' && t.l < .35) issues.push({ kind: 'tema', level: 'erro', what: `${t.text} está escuro no tema claro (luminância ${t.l.toFixed(2)})`, ids: [t.id] });
    if (theme === 'dark' && t.l > .35) issues.push({ kind: 'tema', level: 'erro', what: `${t.text} está claro no tema escuro (luminância ${t.l.toFixed(2)})`, ids: [t.id] });
  }
  return issues.filter(i => !skip.some(s => s.kind === i.kind && new RegExp(s.match).test(i.what)));
}

/** Contorna em vermelho o que falhou e guarda a captura, para quem for olhar o relatório. */
export async function annotate(page, issues, path) {
  const ids = [...new Set(issues.filter(i => i.level === 'erro').flatMap(i => i.ids))];
  await page.evaluate(ids => { for (const id of ids) { const el = document.querySelector(`[data-audit="${id}"]`); if (el) el.style.setProperty('outline', '2px solid #f0f', 'important'); } }, ids);
  await page.screenshot({ path }).catch(() => {});
}
