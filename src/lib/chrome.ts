// Cor das bordas do sistema (barra de status do iPhone, barra do Safari, área do "notch").
// O navegador pinta essas áreas com o theme-color e o fundo da página; quando uma folha escurece a tela,
// as bordas precisam escurecer junto, senão aparece uma faixa clara em cima e embaixo.
// A cor acompanha o tema (o --bg do app) e escurece com a folha/escurecimento por cima (o scrim é preto a 47%); o mapa aberto é sempre escuro.
export const CHROME = { dark: { base: '#0c0c0c', dimmed: '#060606' }, light: { base: '#f3f3f1', dimmed: '#818180' }, map: '#111111' } as const;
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
