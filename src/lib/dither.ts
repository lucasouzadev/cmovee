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
 * Relevo de mapa tramado: curvas de nível (ruído em faixas) + anéis de bússola saindo de (cx, cy), em fração da área.
 * Mais denso no alto, some embaixo para o cover assentar no fundo da tela.
 */
export function paintField(cv: HTMLCanvasElement, w: number, h: number, ink: string, o: { seed?: number; cx?: number; cy?: number } = {}) {
  const k = open(cv, w, h); if (!k) return;
  const c = rgb(ink), seed = o.seed ?? 7, cx = (o.cx ?? 0.5) * w, cy = (o.cy ?? 1) * h;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const n = fbm(x / 48, y / 48, seed);                 // relevo suave: morros largos, não ruído de TV
    const down = 1 - y / h;                              // 1 no alto, 0 embaixo
    let v = (0.08 + n * 0.32) * Math.pow(down, 1.1) * 1.15;   // base tramada: mais densa onde o relevo é alto e no topo
    // Curvas de nível: linhas sólidas, uma a cada faixa de relevo; somem junto com o fade da base.
    const band = (n * 7) % 1;
    const line = band < 0.045 && down > 0.12;
    // Anéis da bússola saindo do avatar, achatados como o disco inclinado do app; pontilhados.
    const d = Math.hypot(x - cx, (y - cy) * 1.3);
    const ring = d % 20 < 1 && d < w * 0.7 && (x + y) % 2 === 0 && down > 0.1;
    if (line || ring || v > bayer(x, y)) put(k, x, y, c, line ? 255 : ring ? 200 : 255);
  }
  flush(k);
}

/**
 * Foto tramada em duas tintas: contraste esticado, luminância contra Bayer. `crop` = que parte (y) da foto fica no centro.
 * `fade` apaga a base (cover); `dark`/`light` são as duas tintas (`dark` = null deixa transparente).
 */
export function paintPhoto(cv: HTMLCanvasElement, w: number, h: number, img: CanvasImageSource & { width?: number; height?: number; naturalWidth?: number; naturalHeight?: number },
  o: { light: string; dark?: string | null; fade?: boolean; gain?: number }) {
  const k = open(cv, w, h); if (!k) return;
  const iw = img.naturalWidth ?? img.width ?? w, ih = img.naturalHeight ?? img.height ?? h;
  const t = document.createElement('canvas'); t.width = w; t.height = h;
  const g = t.getContext('2d', { willReadFrequently: true })!;
  const s = Math.max(w / iw, h / ih), dw = iw * s, dh = ih * s;   // cobre a área, centrada (um pouco acima, onde fica o rosto)
  g.drawImage(img, (w - dw) / 2, (h - dh) * 0.3, dw, dh);
  const px = g.getImageData(0, 0, w, h).data;
  const lum = new Float32Array(w * h);
  let lo = 1, hi = 0;
  for (let i = 0; i < w * h; i++) { const l = (0.2126 * px[i * 4] + 0.7152 * px[i * 4 + 1] + 0.0722 * px[i * 4 + 2]) / 255; lum[i] = l; if (l < lo) lo = l; if (l > hi) hi = l; }
  const span = Math.max(0.2, hi - lo), light = rgb(o.light), dark = o.dark ? rgb(o.dark) : null, gain = o.gain ?? 1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let v = ((lum[y * w + x] - lo) / span) * gain;
    if (o.fade) v *= Math.pow(1 - y / h, 0.8);
    if (v > bayer(x, y)) put(k, x, y, light, 255);
    else if (dark) put(k, x, y, dark, 255);
  }
  flush(k);
}
