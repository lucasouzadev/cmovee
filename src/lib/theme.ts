// Tema: "auto" segue o sistema; "claro" e "escuro" são escolhas fixas. Vale em todo o app pelo atributo data-theme
// no <html> (as cores são variáveis CSS) e pelo `light` abaixo, que o mapa 3D e a bússola leem para trocar de paleta.
const KEY = 'bussola.tema.v1';
export type Pref = 'auto' | 'light' | 'dark';

export function loadPref(): Pref {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? '""'); return v === 'light' || v === 'dark' ? v : 'auto'; } catch { return 'auto'; }
}
export const resolve = (pref: Pref, systemLight: boolean) => (pref === 'auto' ? systemLight : pref === 'light');

/** Tema já resolvido agora (sem ouvir mudanças): o estado inicial do app nasce certo, não escuro. */
export const initialLight = () => resolve(loadPref(), typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: light)').matches);

/** Aplica o tema na página e devolve a função que o desfaz (ouvinte do sistema). `onchange` recebe se ficou claro. */
export function applyTheme(pref: Pref, onchange: (light: boolean) => void) {
  const q = matchMedia('(prefers-color-scheme: light)');
  const run = () => {
    const light = resolve(pref, q.matches);
    document.documentElement.dataset.theme = light ? 'light' : 'dark';
    onchange(light);
  };
  run();
  q.addEventListener('change', run);
  return () => q.removeEventListener('change', run);
}
export const savePref = (p: Pref) => { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* sem armazenamento: vale só nesta sessão */ } };
