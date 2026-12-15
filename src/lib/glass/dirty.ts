// Fundo vivo sem peso: o vidro só refaz a foto do que está embaixo quando algo ali mudou de verdade.
//
// Como as plataformas fazem (e o que a web pode copiar):
// - iOS: o vidro roda no compositor do sistema, que já tem a imagem de baixo; o app nunca refotografa.
//   A web não tem acesso ao compositor, então isto não dá para copiar.
// - Android (BlurView, usado também pelo React Native): refotografa só quando a árvore de telas vai se
//   redesenhar (OnPreDrawListener), a partir de uma raiz próxima do vidro, em resolução reduzida.
//   Isto dá para copiar: quem desenha avisa ("sujei esta área"), e só o vidro por cima refaz a foto.
//
// Quem avisa: o mapa 3D a cada quadro desenhado (`glassDirty(canvas)`), e animações/transições CSS
// enquanto correm (`watchMotion`, instalado uma vez). O vidro (layer.ts) escuta 'glass-dirty',
// confere se a área sujada passa por baixo dele e, se passar, refaz a foto no máximo a cada ~33 ms.

const queued = new Set<Element>();
let raf = 0;

/** Avisa que `source` mudou na tela. Vários avisos no mesmo quadro viram um evento só. */
export function glassDirty(source: Element) {
  if (typeof window === 'undefined') return;
  queued.add(source);
  if (!raf) raf = requestAnimationFrame(flush);
}

let held = 0;
/** Há uma transição segurando as fotos do vidro agora? */
export const glassHeld = () => held > 0;
/** Segura os avisos durante uma transição grande (ex.: o mapa abrindo): reler a tela a cada quadro dela
 *  custaria mais que a própria animação. Ao soltar, um aviso só, da página inteira. */
export function glassHold() {
  held++;
  let on = true;
  return () => { if (!on) return; on = false; held--; if (!held) glassDirty(document.documentElement); };
}

function flush() {
  raf = 0;
  if (held) { queued.clear(); return; }
  if (!queued.size) return;
  const list = [...queued];
  queued.clear();
  window.dispatchEvent(new CustomEvent<Element[]>('glass-dirty', { detail: list }));
}

/** Retângulos se tocam (com folga de `pad` px em volta do vidro, para a borda refletida). */
export function touches(a: DOMRect, b: DOMRect, pad = 0) {
  return a.right + pad > b.left && a.left - pad < b.right && a.bottom + pad > b.top && a.top - pad < b.bottom;
}

/** A animação `name` repete para sempre? Lê as listas de `animation-name` e `animation-iteration-count`
 *  (a lista de contagens mais curta se repete, como no CSS). */
export function infiniteAnim(names: string, counts: string, name: string) {
  const n = names.split(',').map(x => x.trim()), c = counts.split(',').map(x => x.trim());
  const i = n.indexOf(name);
  return i >= 0 && c[i % c.length] === 'infinite';
}

/** Quem está se movendo agora. Animação infinita não entra (senão o vidro refotografa para sempre, ex.: o ponto
 *  do GPS piscando), e quem saiu da página sai também (o "fim" dele nunca chega). `tick` suja os vivos e diz se
 *  ainda há algo se movendo. */
export function motionTracker(soil: (el: Element) => void) {
  const moving = new Map<Element, number>();
  return {
    start(el: Element, infinite: boolean) { if (!infinite) moving.set(el, (moving.get(el) ?? 0) + 1); },
    end(el: Element) { const n = (moving.get(el) ?? 1) - 1; if (n > 0) moving.set(el, n); else moving.delete(el); },
    tick() {
      for (const el of [...moving.keys()]) { if (el.isConnected) soil(el); else moving.delete(el); }
      return moving.size > 0;
    },
    size: () => moving.size,
  };
}

let watching = false;
/** Animações e transições CSS sujam o vidro enquanto correm, e uma última vez quando terminam
 *  (é aí que a foto "presa no meio da animação" deixa de existir). */
export function watchMotion() {
  if (watching || typeof document === 'undefined') return;
  watching = true;
  const m = motionTracker(glassDirty);
  let tick = 0;
  const loop = () => { tick = m.tick() ? requestAnimationFrame(loop) : 0; };
  const start = (e: Event) => {
    const el = e.target as Element;
    if (!(el instanceof Element) || el.closest('[data-glass-host]')) return;   // o próprio vidro animando não suja ninguém
    const infinite = e.type === 'animationstart' && (() => {
      const cs = getComputedStyle(el);
      return infiniteAnim(cs.animationName, cs.animationIterationCount, (e as AnimationEvent).animationName);
    })();
    m.start(el, infinite);
    if (!tick && m.size()) tick = requestAnimationFrame(loop);
  };
  const end = (e: Event) => {
    const el = e.target as Element;
    if (!(el instanceof Element)) return;
    m.end(el);
    glassDirty(el);
  };
  for (const t of ['transitionrun', 'animationstart']) document.addEventListener(t, start, true);
  for (const t of ['transitionend', 'transitioncancel', 'animationend', 'animationcancel']) document.addEventListener(t, end, true);
}
