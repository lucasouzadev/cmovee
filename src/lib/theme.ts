// Tema: "auto" segue o sistema; "claro" e "escuro" são escolhas fixas. Vale em todo o app pelo atributo data-theme
// no <html> (as cores são variáveis CSS) e pelo `light` que o mapa 3D e a bússola leem para trocar de paleta.
//
// Uma só fonte (lote 6, M5): a chave guardada, as cores base de cada tema e a regra de resolução ficam aqui.
// O index.html recebe o <head> do tema pronto no build (vite.config.ts → `themeHead`), o --bg do app.css também
// sai daqui, e as barras do sistema (theme-color) usam as mesmas cores. Trocar uma cor base aqui muda os quatro.

/** Onde a escolha fica guardada no aparelho. */
export const THEME_KEY = 'bussola.tema.v1';
/** Cor base (fundo da página e das barras do sistema) de cada tema. */
export const BASE = { dark: '#0c0c0c', light: '#f3f3f1' } as const;
export type Pref = 'auto' | 'light' | 'dark';

const SYSTEM_LIGHT = '(prefers-color-scheme: light)';
export const resolve = (pref: Pref, systemLight: boolean) => (pref === 'auto' ? systemLight : pref === 'light');

export function loadPref(): Pref {
  try { const v = JSON.parse(localStorage.getItem(THEME_KEY) ?? '""'); return v === 'light' || v === 'dark' ? v : 'auto'; } catch { return 'auto'; }
}
export const savePref = (p: Pref) => { try { localStorage.setItem(THEME_KEY, JSON.stringify(p)); } catch { /* sem armazenamento: vale só nesta sessão */ } };

/** Tema já resolvido agora (sem ouvir mudanças): o estado inicial do app nasce certo, não escuro. */
export const initialLight = () => resolve(loadPref(), typeof matchMedia === 'function' && matchMedia(SYSTEM_LIGHT).matches);

// ---------------------------------------------------------------- barras do sistema
// O navegador pinta a barra de status do iPhone, a barra do Safari e a área do "notch" com o theme-color e o fundo
// da página; quando uma folha escurece a tela (scrim preto a 47%), as bordas escurecem junto. O mapa aberto é sempre escuro.
export const CHROME = { dark: { base: BASE.dark, dimmed: '#060606' }, light: { base: BASE.light, dimmed: '#818180' }, map: '#111111' } as const;
export const chromeColor = (light: boolean, o: { map?: boolean; dim?: boolean }) => (o.map ? CHROME.map : CHROME[light ? 'light' : 'dark'][o.dim ? 'dimmed' : 'base']);

export function setChrome(color: string) {
  // O iOS só relê a barra quando a tag é nova: troca a meta em vez de só mudar o atributo.
  const old = document.querySelector('meta[name="theme-color"]');
  if (old?.getAttribute('content') !== color) {
    const m = document.createElement('meta'); m.name = 'theme-color'; m.content = color;
    old ? old.replaceWith(m) : document.head.append(m);
  }
  document.documentElement.style.backgroundColor = color;
}

/** Aplica o tema na página (data-theme, barras e `light`, juntos) e devolve a função que para de ouvir o sistema.
 *  `chrome` diz a cor das barras para o tema resolvido (o app escurece com folha aberta; padrão: a cor base). */
export function applyTheme(pref: Pref, onchange: (light: boolean) => void, chrome = (light: boolean) => chromeColor(light, {})) {
  const q = matchMedia(SYSTEM_LIGHT);
  const run = () => {
    const light = resolve(pref, q.matches);
    document.documentElement.dataset.theme = light ? 'light' : 'dark';
    setChrome(chrome(light));
    onchange(light);
  };
  run();
  q.addEventListener('change', run);
  return () => q.removeEventListener('change', run);
}

// ---------------------------------------------------------------- <head> antes de qualquer JS do app
/** Script do <head>: data-theme, fundo e theme-color certos antes da primeira pintura (sem ele o primeiro quadro sai
 *  escuro, os vidros medem a cor errada e o Safari guarda a barra escura). Mesma regra de `resolve`, sem módulos. */
export const bootScript = () =>
  `(function(){try{var p=JSON.parse(localStorage.getItem(${JSON.stringify(THEME_KEY)})||'""');`
  + `var l=p==='light'||(p!=='dark'&&matchMedia(${JSON.stringify(SYSTEM_LIGHT)}).matches);`
  + `var c=l?${JSON.stringify(BASE.light)}:${JSON.stringify(BASE.dark)},d=document.documentElement;`
  + `d.dataset.theme=l?'light':'dark';d.style.backgroundColor=c;document.querySelector('meta[name="theme-color"]').setAttribute('content',c)}catch(e){}})()`;

/** Meta, cor base (--bg) dos dois temas e o script, para o index.html (o build troca `<!--tema-->` por isto). */
export const themeHead = () =>
  `<meta name="theme-color" content="${BASE.dark}">`
  + `<style>:root{--bg:${BASE.dark}}:root[data-theme='light']{--bg:${BASE.light}}</style>`
  + `<script>${bootScript()}</script>`;
