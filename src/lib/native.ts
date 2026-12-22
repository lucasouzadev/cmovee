/**
 * Menu do botão direito, toque longo que seleciona ou abre opções, arrastar imagem e zoom da página brigam com os gestos do
 * aplicativo. Aqui eles são barrados; só campos de texto seguem normais (copiar, colar, selecionar).
 */
export function blockNative(doc: Document) {
  const field = (t: EventTarget | null) => !!(t as Element | null)?.closest?.('input, textarea, [contenteditable]');
  const stop = (e: Event) => { if (!field(e.target)) e.preventDefault(); };
  for (const t of ['contextmenu', 'selectstart', 'dragstart', 'gesturestart']) doc.addEventListener(t, stop);
  // Ctrl + roda (e a pinça no touchpad) daria zoom na página inteira; a roda sozinha segue livre.
  doc.addEventListener('wheel', e => { if ((e as WheelEvent).ctrlKey) e.preventDefault(); }, { passive: false });
}
