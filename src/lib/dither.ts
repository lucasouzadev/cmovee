// Dithering (tramado de pontos): duas tintas, sem meio-tom. É a mesma linguagem dos pontos da bússola e do mapa.
// A matriz de Bayer 4×4 decide, pixel a pixel, se ele é tinta ou fundo; pontos de 2–3 px (a tela é ampliada sem suavizar).
// Tudo é desenhado uma vez por mudança (cor, imagem, tamanho), não por quadro.

const B4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
export const bayer = (x: number, y: number) => (B4[(y & 3) * 4 + (x & 3)] + 0.5) / 16;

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
 * Globo-bússola tramado: esfera sombreada (Lambert contra Bayer), continentes em ruído, meridianos e paralelos como linhas finas,
 * marcas de rosa-dos-ventos em volta e uma grade de pontos esparsa ao fundo. Centro em (cx, cy), fração da área.
 * Células de 2 px: o ponto é fino e a forma lê de longe.
 */
export function paintField(cv: HTMLCanvasElement, w: number, h: number, ink: string, o: { seed?: number; cx?: number; cy?: number } = {}) {
  const k = open(cv, w, h); if (!k) return;
  const c = rgb(ink), seed = o.seed ?? 7;
  const R = h * 0.4, gx = (o.cx ?? 0.72) * w, gy = (o.cy ?? 0.5) * h;
  const L = (() => { const v = [-0.5, -0.6, 0.62], n = Math.hypot(v[0], v[1], v[2]); return v.map(t => t / n); })();
  const tilt = 0.4;                                       // eixo inclinado, como o disco do app
  const ct = Math.cos(tilt), st = Math.sin(tilt);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (x - gx) / R, dy = (y - gy) / R, r2 = dx * dx + dy * dy;
    const down = 1 - y / h;
    if (r2 <= 1) {
      const dz = Math.sqrt(1 - r2);
      const lam = Math.max(0, dx * L[0] + dy * L[1] + dz * L[2]);
      // coordenadas na esfera (inclinada) para continente e grade
      const rx = dx * ct - dy * st, ry = dx * st + dy * ct;
      const lon = Math.atan2(rx, dz), lat = Math.asin(Math.max(-1, Math.min(1, ry)));
      const land = fbm(lon * 1.6 + 3, lat * 2.2 + 2, seed) > 0.5;
      const mer = Math.abs(((lon * 6 / Math.PI) + 1000.5) % 1 - 0.5) < 0.5 * (1.4 / (R * Math.max(dz, 0.25)) * 3);
      const par = Math.abs(((lat * 6 / Math.PI) + 1000.5) % 1 - 0.5) < 0.5 * (1.4 / R * 3);
      const rim = r2 > 0.955;
      let v = 0.08 + lam * (land ? 0.95 : 0.42);
      if (rim) { put(k, x, y, c, 255); continue; }   // contorno do globo
      if (mer || par) { if (lam > 0.04) { put(k, x, y, c, 255); continue; } }
      if (v > bayer(x, y)) put(k, x, y, c, 255);
      continue;
    }
    // fora do globo: marcas de bússola em anel (a cada 15°, mais longas a cada 90°) e grade de pontos que some embaixo
    const d = Math.sqrt(r2), ang = Math.atan2(dy, dx);
    if (d > 1.14 && d < 1.34) {
      const step = ((ang * 180 / Math.PI + 360) % 15);
      const major = Math.abs(((ang * 180 / Math.PI + 360) % 90)) < 1.6 || Math.abs(((ang * 180 / Math.PI + 360) % 90) - 90) < 1.6;
      if (step < 1.1 && (major || d < 1.22)) { put(k, x, y, c, major ? 255 : 190); continue; }
    }
    if (x % 6 === 0 && y % 6 === 0 && down > 0.12 && (1 - Math.min(1, (d - 1.4) / 2)) > bayer(x >> 1, y >> 1) * 1.1) put(k, x, y, c, 120);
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

/**
 * Difusão de erro de Atkinson (a do Mac clássico): cada pixel vira preto ou branco e espalha 6/8 do erro para 6 vizinhos
 * (os outros 2/8 se perdem de propósito: o contraste fica mais forte e as luzes limpas ficam limpas). Devolve 1 = tinta clara.
 * Ao contrário do Bayer, não deixa grade visível e desenha os traços finos (olhos, boca) onde eles estão.
 */
export function atkinson(lum: Float32Array, w: number, h: number): Uint8Array {
  const buf = Float32Array.from(lum), out = new Uint8Array(w * h);
  const give = (x: number, y: number, e: number) => { if (x >= 0 && x < w && y < h) buf[y * w + x] += e; };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const old = buf[y * w + x], on = old > 0.5 ? 1 : 0, e = (old - on) / 8;
    out[y * w + x] = on;
    give(x + 1, y, e); give(x + 2, y, e); give(x - 1, y + 1, e); give(x, y + 1, e); give(x + 1, y + 1, e); give(x, y + 2, e);
  }
  return out;
}

/** Luminância da foto, na área w×h, já com níveis, curva e nitidez (tudo antes do tramado). */
export function prepare(lum: Float32Array, w: number, h: number, gain = 1) {
  levels(lum);
  for (let i = 0; i < lum.length; i++) lum[i] = Math.min(1, curve(lum[i]) * gain);
  sharpen(lum, w, h);
}

/**
 * Foto tramada em duas tintas (Atkinson) na resolução da tela. `light`/`dark` são as tintas (`dark` = null deixa transparente).
 */
export function paintPhoto(cv: HTMLCanvasElement, w: number, h: number, img: CanvasImageSource & { width?: number; height?: number; naturalWidth?: number; naturalHeight?: number },
  o: { light: string; dark?: string | null; gain?: number }) {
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
  const bits = atkinson(lum, w, h), light = rgb(o.light), dark = o.dark ? rgb(o.dark) : null;
  for (let i = 0; i < w * h; i++) {
    const x = i % w, y = (i - x) / w;
    if (bits[i]) put(k, x, y, light, 255); else if (dark) put(k, x, y, dark, 255);
  }
  flush(k);
}
