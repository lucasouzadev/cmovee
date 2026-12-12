// Cor das bordas do sistema (barra de status do iPhone, barra do Safari, área do "notch").
// O navegador pinta essas áreas com o theme-color e o fundo da página; quando uma folha escurece a tela,
// as bordas precisam escurecer junto, senão aparece uma faixa clara em cima e embaixo.
export const CHROME = { base: '#0f0f0f', dimmed: '#060606' } as const;

export function setChrome(color: string) {
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
  document.documentElement.style.backgroundColor = color;
}
