import { GLASS_CSS, mountGlass, type GlassLayerProps } from './layer';
import { COHESION } from './engine';

// Sem fusão entre botões: o vidro de telas que ficam por baixo (o botão da bússola sob o do mapa) derretia
// no vidro de cima e deformava o botão em gota. Aqui cada botão é um corpo só, e nada se junta.
COHESION.on = false;

// use:glass — transforma o elemento em vidro líquido (motor da biblioteca liquid-glass, MIT).
// Põe um <canvas> como primeiro filho, como o GlassLayer faz no React. Sem WebGL2 o elemento
// fica com o próprio CSS (fundo e fio), então todo botão de vidro precisa de um visual de reserva.
// Só na interface (botões, pílulas). As folhas ficam sem vidro, de propósito.
const REBUILD: (keyof GlassLayerProps)[] = ['material', 'backdrop', 'live', 'slack', 'except', 'trigger', 'disabled', 'swell', 'pull'];

let styled = false;
function style() {
  if (styled || typeof document === 'undefined') return;
  styled = true;
  const el = document.createElement('style');
  el.dataset.glass = '';
  el.textContent = GLASS_CSS;
  document.head.append(el);
}

export function glass(host: HTMLElement, props: GlassLayerProps = {}) {
  style();
  host.setAttribute('data-glass-host', '');
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:absolute;z-index:-1;max-width:none;pointer-events:none;width:0;height:0';
  host.prepend(canvas);
  let last = props;
  let g = mountGlass(canvas, props);
  return {
    update(next: GlassLayerProps = {}) {
      if (REBUILD.some(k => next[k] !== last[k])) { g.destroy(); g = mountGlass(canvas, next); }
      else {
        g.update(next);
        if (!Object.is(next.pulse, last.pulse)) g.pulse();
      }
      last = next;
    },
    destroy() { g.destroy(); canvas.remove(); host.removeAttribute('data-glass-host'); },
  };
}

/** Tema trocou: cada vidro lê de novo a cor da superfície (o fundo do app) e refaz a foto. Duas vezes, porque o fundo faz transição de cor. */
export function remeasureGlass() {
  if (typeof document === 'undefined') return;
  const run = () => { document.querySelectorAll('[data-glass-host]').forEach(h => h.dispatchEvent(new Event('glass-measure'))); refreshGlass(); };
  run(); setTimeout(run, 320);
}

/** Refaz a foto do fundo de todo vidro: chamar quando uma folha, o mapa ou outra tela abre ou fecha. */
export function refreshGlass() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('glass-refresh'));
}
