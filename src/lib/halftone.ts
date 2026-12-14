// Meio-tom (halftone): a imagem vira pontos de uma tinta só, numa grade girada a 45°, e o brilho decide o tamanho do ponto
// (como jornal impresso). É a mesma linguagem de pontos da bússola e do mapa. Tudo é desenhado uma vez por mudança
// (cor, imagem, tamanho), não por quadro.

export type Rgb = [number, number, number];
export const rgb = (hex: string): Rgb => {
  const h = hex.replace('#', '');
  const f = h.length === 3 ? h.replace(/./g, c => c + c) : h;
  return [parseInt(f.slice(0, 2), 16), parseInt(f.slice(2, 4), 16), parseInt(f.slice(4, 6), 16)];
};

// Ruído de valor com semente fixa: o relevo do cover é sempre o mesmo para a mesma cor/semente.
const hash = (x: number, y: number, s: number) => {
  let h = (x * 374761393 + y * 668265263 + s * 1274126177) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};
const smooth = (t: number) => t * t * (3 - 2 * t);
const vnoise = (x: number, y: number, s: number) => {
  const xi = Math.floor(x), yi = Math.floor(y), xf = smooth(x - xi), yf = smooth(y - yi);
  const a = hash(xi, yi, s), b = hash(xi + 1, yi, s), c = hash(xi, yi + 1, s), d = hash(xi + 1, yi + 1, s);
  return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf;
};
const fbm = (x: number, y: number, s: number) => vnoise(x, y, s) * 0.55 + vnoise(x * 2.1, y * 2.1, s + 1) * 0.3 + vnoise(x * 4.3, y * 4.3, s + 2) * 0.15;

type Ctx = { cv: HTMLCanvasElement; w: number; h: number; img: ImageData };
const open = (cv: HTMLCanvasElement, w: number, h: number): Ctx | null => {
  cv.width = w; cv.height = h;
  const c = cv.getContext('2d');
  return c ? { cv, w, h, img: c.createImageData(w, h) } : null;
};
const put = (k: Ctx, x: number, y: number, c: Rgb, a: number) => { const i = (y * k.w + x) * 4; k.img.data[i] = c[0]; k.img.data[i + 1] = c[1]; k.img.data[i + 2] = c[2]; k.img.data[i + 3] = a; };
const flush = (k: Ctx) => k.cv.getContext('2d')!.putImageData(k.img, 0, 0);

/**
 * Tela de meio-tom: `lum` (0 = sem ponto, 1 = ponto cheio) vira cobertura 0–255 numa grade girada em `angle`.
 * O ponto de cada célula é um círculo cujo raio cresce com a raiz do brilho (a área do ponto acompanha o brilho);
 * raio 0,707·passo cobre a célula inteira. A borda tem 1 px de suavização para o ponto não serrilhar.
 */
export function halftone(lum: Float32Array, w: number, h: number, pitch = 4, angle = Math.PI / 4): Uint8Array {
  const out = new Uint8Array(w * h), ca = Math.cos(angle), sa = Math.sin(angle);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = x * ca + y * sa, v = -x * sa + y * ca;
    const cu = (Math.floor(u / pitch) + 0.5) * pitch, cv = (Math.floor(v / pitch) + 0.5) * pitch;
    const sx = Math.min(w - 1, Math.max(0, Math.round(cu * ca - cv * sa))), sy = Math.min(h - 1, Math.max(0, Math.round(cu * sa + cv * ca)));
    const l = Math.min(1, Math.max(0, lum[sy * w + sx]));
    // raio que dá a área certa: círculo inscrito até 78,5% de brilho; daí até 100% o ponto cresce até os cantos da célula
    const r = (l < Math.PI / 4 ? pitch * Math.sqrt(l / Math.PI) : pitch * (0.5 + (l - Math.PI / 4) / (1 - Math.PI / 4) * 0.2071) + (l >= 1 ? 0.5 : 0)), d = Math.hypot(u - cu, v - cv);
    out[y * w + x] = Math.round(Math.min(1, Math.max(0, r - d + 0.5)) * (l > 0 ? 255 : 0));
  }
  return out;
}

/**
 * Globo-bússola em meio-tom: esfera sombreada (Lambert → tamanho do ponto), continentes em ruído, meridianos e paralelos como
 * linhas finas, marcas de rosa-dos-ventos em volta e uma grade de pontos esparsa ao fundo. Centro em (cx, cy), fração da área.
 */
export function paintField(cv: HTMLCanvasElement, w: number, h: number, ink: string, o: { seed?: number; cx?: number; cy?: number } = {}) {
  const k = open(cv, w, h); if (!k) return;
  const c = rgb(ink), seed = o.seed ?? 7;
  const R = h * 0.4, gx = (o.cx ?? 0.72) * w, gy = (o.cy ?? 0.5) * h;
  const L = (() => { const v = [-0.5, -0.6, 0.62], n = Math.hypot(v[0], v[1], v[2]); return v.map(t => t / n); })();
  const tilt = 0.4;                                       // eixo inclinado, como o disco do app
  const ct = Math.cos(tilt), st = Math.sin(tilt);
  const lum = new Float32Array(w * h), solid = new Uint8Array(w * h);   // solid: traço fino (alfa); lum: pontos do meio-tom
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, dx = (x - gx) / R, dy = (y - gy) / R, r2 = dx * dx + dy * dy;
    const down = 1 - y / h;
    if (r2 <= 1) {
      const dz = Math.sqrt(1 - r2);
      const lam = Math.max(0, dx * L[0] + dy * L[1] + dz * L[2]);
      const rx = dx * ct - dy * st, ry = dx * st + dy * ct;
      const lon = Math.atan2(rx, dz), lat = Math.asin(Math.max(-1, Math.min(1, ry)));
      const land = fbm(lon * 1.6 + 3, lat * 2.2 + 2, seed) > 0.5;
      const mer = Math.abs(((lon * 6 / Math.PI) + 1000.5) % 1 - 0.5) < 0.5 * (1.4 / (R * Math.max(dz, 0.25)) * 3);
      const par = Math.abs(((lat * 6 / Math.PI) + 1000.5) % 1 - 0.5) < 0.5 * (1.4 / R * 3);
      if (r2 > 0.955) { solid[i] = 255; continue; }                 // contorno do globo
      if ((mer || par) && lam > 0.04) { solid[i] = 255; continue; }
      lum[i] = 0.08 + lam * (land ? 0.95 : 0.42);
      continue;
    }
    // fora do globo: marcas de bússola em anel (a cada 15°, mais longas a cada 90°) e grade de pontos que some embaixo
    const d = Math.sqrt(r2), ang = Math.atan2(dy, dx);
    if (d > 1.14 && d < 1.34) {
      const deg = (ang * 180 / Math.PI + 360) % 15, m90 = (ang * 180 / Math.PI + 360) % 90;
      const major = m90 < 1.6 || m90 > 88.4;
      if (deg < 1.1 && (major || d < 1.22)) { solid[i] = major ? 255 : 190; continue; }
    }
    if (x % 6 === 0 && y % 6 === 0 && down > 0.12 && (1 - Math.min(1, (d - 1.4) / 2)) > hash(x >> 1, y >> 1, seed) * 1.1) solid[i] = 120;
  }
  const cov = halftone(lum, w, h, 3);
  for (let i = 0; i < w * h; i++) {
    const a = Math.max(cov[i], solid[i]);
    if (a) put(k, i % w, (i / w) | 0, c, a);
  }
  flush(k);
}

/** Estica os níveis: o 2º e o 98º percentil viram preto e branco (um pixel estourado não achata a foto). */
export function levels(lum: Float32Array, lo = 0.02, hi = 0.98) {
  const hist = new Uint32Array(256);
  for (const l of lum) hist[Math.min(255, Math.max(0, Math.round(l * 255)))]++;
  const at = (q: number) => { let n = 0; const goal = q * lum.length; for (let i = 0; i < 256; i++) { n += hist[i]; if (n >= goal) return i / 255; } return 1; };
  const a = at(lo), b = Math.max(a + 0.2, at(hi));
  for (let i = 0; i < lum.length; i++) lum[i] = Math.min(1, Math.max(0, (lum[i] - a) / (b - a)));
}

/** Curva em S suave (meio-tom mais aberto, extremos preservados): o rosto separa de sombras e luzes. */
export const curve = (v: number, k = 0.55) => { const s = v * v * (3 - 2 * v); return v + (s - v) * k; };

/** Nitidez (máscara de desfoque): realça os contornos antes do tramado, que sem isso os engole. */
export function sharpen(lum: Float32Array, w: number, h: number, amount = 0.9) {
  const src = Float32Array.from(lum);
  const at = (x: number, y: number) => src[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let sum = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) sum += at(x + i, y + j);
    const blur = sum / 9;
    lum[y * w + x] = Math.min(1, Math.max(0, src[y * w + x] + (src[y * w + x] - blur) * amount));
  }
}

/** Luminância da foto, na área w×h, já com níveis, curva e nitidez (tudo antes do tramado). */
export function prepare(lum: Float32Array, w: number, h: number, gain = 1) {
  levels(lum);
  for (let i = 0; i < lum.length; i++) lum[i] = Math.min(1, curve(lum[i]) * gain);
  sharpen(lum, w, h);
}

/**
 * Foto em meio-tom. `light` é a tinta dos pontos; `dark` (opcional) é o papel por baixo (null deixa transparente).
 * `invert` troca claro por escuro: em papel claro a tinta é escura, então as sombras é que ganham ponto grande.
 */
export function paintPhoto(cv: HTMLCanvasElement, w: number, h: number, img: CanvasImageSource & { width?: number; height?: number; naturalWidth?: number; naturalHeight?: number },
  o: { light: string; dark?: string | null; gain?: number; pitch?: number; invert?: boolean }) {
  const k = open(cv, w, h); if (!k) return;
  const iw = img.naturalWidth ?? img.width ?? w, ih = img.naturalHeight ?? img.height ?? h;
  const t = document.createElement('canvas'); t.width = w; t.height = h;
  const g = t.getContext('2d', { willReadFrequently: true })!;
  g.imageSmoothingQuality = 'high';
  const s = Math.max(w / iw, h / ih), dw = iw * s, dh = ih * s;   // cobre a área, centrada (um pouco acima, onde fica o rosto)
  g.drawImage(img, (w - dw) / 2, (h - dh) * 0.3, dw, dh);
  const px = g.getImageData(0, 0, w, h).data;
  const lum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) lum[i] = (0.2126 * px[i * 4] + 0.7152 * px[i * 4 + 1] + 0.0722 * px[i * 4 + 2]) / 255;
  prepare(lum, w, h, o.gain ?? 1);
  if (o.invert) for (let i = 0; i < lum.length; i++) lum[i] = 1 - lum[i];
  const cov = halftone(lum, w, h, o.pitch ?? 3), light = rgb(o.light), dark = o.dark ? rgb(o.dark) : null;
  for (let i = 0; i < w * h; i++) {
    const x = i % w, y = (i - x) / w;
    if (dark) put(k, x, y, dark, 255);
    if (cov[i]) put(k, x, y, light, dark ? 255 : cov[i]);
    // com papel, a borda do ponto mistura as duas tintas
    if (dark && cov[i] && cov[i] < 255) { const f = cov[i] / 255; put(k, x, y, [0, 1, 2].map(j => Math.round(light[j] * f + dark[j] * (1 - f))) as Rgb, 255); }
  }
  flush(k);
}
