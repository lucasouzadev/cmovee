// Destaque que segue o dedo (GlassHighlight da biblioteca): uma pílula de vidro suave viaja até a linha tocada, passada
// por mouse ou focada pelo teclado, em vez de cada linha acender sozinha. Uso: `use:highlight={{ item: '.row' }}` no contêiner.
// A pílula fica atrás das linhas (elas são posicionadas), nunca captura toque e some quando nada está ativo.
export function highlight(node: HTMLElement, o: { item?: string } = {}) {
  const sel = o.item ?? '.row';
  const pill = document.createElement('div');
  pill.className = 'glass-hl'; pill.setAttribute('aria-hidden', 'true');
  if (getComputedStyle(node).position === 'static') node.style.position = 'relative';
  node.dataset.hl = '';
  node.prepend(pill);
  let off: ReturnType<typeof setTimeout> | undefined;

  const to = (el: Element | null) => {
    const row = el?.closest<HTMLElement>(sel);
    if (!row || !node.contains(row) || row.matches(':disabled')) return;
    clearTimeout(off);
    const a = node.getBoundingClientRect(), b = row.getBoundingClientRect();
    pill.style.width = b.width + 'px'; pill.style.height = b.height + 'px';
    pill.style.transform = `translate(${b.left - a.left + node.scrollLeft}px, ${b.top - a.top + node.scrollTop}px)`;
    pill.classList.add('on');
  };
  const hide = (wait = 0) => { clearTimeout(off); off = setTimeout(() => pill.classList.remove('on'), wait); };
  const over = (e: PointerEvent) => { if (e.pointerType === 'mouse' || e.type === 'pointerdown') to(e.target as Element); };
  const leave = (e: PointerEvent) => hide(e.pointerType === 'mouse' ? 0 : 160);
  const focus = (e: FocusEvent) => { if ((e.target as HTMLElement).matches?.(':focus-visible')) to(e.target as Element); };
  const blur = () => hide();
  // Quem anda por teclado sem mover o foco (listbox com aria-activedescendant) avisa a linha ativa com este evento.
  const hl = (e: Event) => to((e as CustomEvent<Element>).detail);
  node.addEventListener('glass-hl', hl);
  node.addEventListener('pointerover', over); node.addEventListener('pointerdown', over);
  node.addEventListener('pointerleave', leave); node.addEventListener('pointerup', leave); node.addEventListener('pointercancel', leave);
  node.addEventListener('focusin', focus); node.addEventListener('focusout', blur);
  return {
    destroy() {
      node.removeEventListener('glass-hl', hl);
      clearTimeout(off); pill.remove(); delete node.dataset.hl;
      node.removeEventListener('pointerover', over); node.removeEventListener('pointerdown', over);
      node.removeEventListener('pointerleave', leave); node.removeEventListener('pointerup', leave); node.removeEventListener('pointercancel', leave);
      node.removeEventListener('focusin', focus); node.removeEventListener('focusout', blur);
    },
  };
}
