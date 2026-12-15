<script lang="ts">
  import { m as msg } from '../paraglide/messages.js';
  import { onMount, type Snippet } from 'svelte';

  // Uma folha só para o app inteiro, no jeito das folhas do Spotify: uma superfície translúcida, sem borda brilhante e sem caixas dentro.
  // Celular: sobe de baixo, a altura acompanha o conteúdo com animação e fecha arrastando para baixo.
  // Tela larga: painel fixo à direita, a bússola continua à vista.
  type Props = {
    title: string; sub?: string; wide: boolean; tall?: boolean; depth?: number;
    back?: () => void; onclose: () => void;
    action?: Snippet; footer?: Snippet; children: Snippet;
  };
  let { title, sub, wide, tall = false, depth = 0, back, onclose, action, footer, children }: Props = $props();

  let el: HTMLElement, inner: HTMLElement, head: HTMLElement, foot = $state<HTMLElement>();
  let dy = $state(0);
  let h = $state(0);           // altura animada (px); 0 = ainda medindo
  let drag: { y: number; t: number } | null = null;
  // Teclado: no iPhone a janela visual encolhe e o teclado cobre o rodapé da página. `kb` = quanto da base está coberta;
  // a folha sobe esse tanto e limita a altura ao que sobrou, e o campo focado rola para o meio.
  let kb = $state(0);
  const vh = () => visualViewport?.height ?? innerHeight;
  function viewport() {
    const v = visualViewport;
    kb = v ? Math.max(0, Math.round(innerHeight - v.height - v.offsetTop)) : 0;
    measure();
  }
  function focusin(e: FocusEvent) {
    const t = e.target as HTMLElement;
    if (!t.matches?.('input, textarea, [contenteditable]')) return;
    setTimeout(() => t.scrollIntoView({ block: 'center', behavior: 'smooth' }), 320);   // depois do teclado subir
  }

  // Altura = cabeçalho + conteúdo + rodapé, até 88% da tela. Muda com transição: trocar de folha "respira" em vez de pular.
  function measure() {
    if (!inner || !head) return;
    const max = Math.min(innerHeight * 0.88, vh() - 16);
    const want = head.offsetHeight + inner.scrollHeight + (foot?.offsetHeight ?? 0) + (footer ? 0 : 20);
    h = Math.round(tall ? max : Math.min(max, want));
  }

  function down(e: PointerEvent) {
    if (wide || (e.target as HTMLElement).closest('button, input, select, textarea')) return;
    drag = { y: e.clientY, t: performance.now() };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }
  function move(e: PointerEvent) { if (drag) dy = Math.max(0, e.clientY - drag.y) * (dy > 160 ? 0.6 : 1); }
  function up() {
    if (!drag) return;
    const speed = dy / Math.max(1, performance.now() - drag.t);
    drag = null;
    if (dy > 110 || (dy > 30 && speed > 0.6)) onclose(); else dy = 0;
  }

  // Entrada e saída com mola: passa um pouco do ponto e assenta (o "peso" de uma folha do iOS).
  function slide(_: Element, o: { wide: boolean }) {
    return {
      duration: 420,
      easing: (t: number) => 1 - Math.pow(1 - t, 3) * Math.cos(t * Math.PI * 0.5),
      css: (t: number) => o.wide
        ? `transform: translateX(calc(${(1 - t) * 100}% + ${(1 - t) * 16}px)); opacity:${Math.min(1, t * 2)}`
        : `transform: translateY(calc(${(1 - t) * 100}% + ${t * dy}px)) scale(${0.96 + 0.04 * t})`,
    };
  }

  onMount(() => {
    const before = document.activeElement as HTMLElement | null;
    if (!el.contains(document.activeElement)) el.focus({ preventScroll: true });
    const ro = new ResizeObserver(measure);
    ro.observe(inner);
    addEventListener('resize', measure);
    visualViewport?.addEventListener('resize', viewport);
    visualViewport?.addEventListener('scroll', viewport);
    viewport();
    return () => { ro.disconnect(); removeEventListener('resize', measure); visualViewport?.removeEventListener('resize', viewport); visualViewport?.removeEventListener('scroll', viewport); before?.focus?.({ preventScroll: true }); };
  });
  $effect(() => { void depth; void tall; queueMicrotask(measure); });
</script>

<div bind:this={el} class="sheet" class:wide class:moving={dy > 0} role="dialog" aria-modal={!wide} aria-label={title} tabindex="-1"
  style:height={wide || !h ? undefined : `${h}px`} style:bottom={!wide && kb ? `${kb + 8}px` : undefined} style:max-height={!wide && kb ? `${vh() - 16}px` : undefined} onfocusin={focusin} style:transform={dy ? `translateY(${dy}px)` : undefined} transition:slide={{ wide }}>
  <!-- Arrastar é atalho de toque; no teclado, Esc e o botão Fechar fazem o mesmo. -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <header bind:this={head} onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up}>
    {#if !wide}<span class="grab" aria-hidden="true"></span>{/if}
    <div class="bar">
      <span class="lead">
        {#if back}
          <button class="icon" onclick={back} aria-label={msg.back()}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
          </button>
        {/if}
      </span>
      <h2>{title}{#if sub}<small>{sub}</small>{/if}</h2>
      <span class="trail">
        {#if action}{@render action()}{/if}
        <button class="icon close" onclick={onclose} aria-label={msg.close()}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
        </button>
      </span>
    </div>
  </header>
  <div class="body"><div class="inner" bind:this={inner}>{@render children()}</div></div>
  {#if footer}<div class="foot" bind:this={foot}>{@render footer()}</div>{/if}
</div>

<style>
  /* overflow: clip (e não hidden): hidden ainda deixa o foco rolar a folha por dentro e esconder o cabeçalho. */
  .sheet { position: fixed; z-index: 3; left: 8px; right: 8px; bottom: calc(8px + env(safe-area-inset-bottom) * .3); max-width: 560px; max-height: 90svh; margin: 0 auto;
    display: flex; flex-direction: column; overflow: clip; outline: 0; border-radius: 30px;
    background: var(--sheet); -webkit-backdrop-filter: blur(40px) saturate(1.8); backdrop-filter: blur(40px) saturate(1.8);
    box-shadow: 0 20px 50px #0008; }
  .sheet.moving { transition: none; }
  .sheet:not(.moving) { transition: height .4s cubic-bezier(.2,.9,.25,1), transform .3s cubic-bezier(.2,.8,.2,1), bottom .25s ease-out; }
  .sheet.wide { left: auto; top: 12px; right: 12px; bottom: 12px; width: 392px; max-width: calc(100vw - 24px); max-height: none; }

  header { flex: none; padding: 7px 14px 0; touch-action: none; cursor: grab; }
  .wide header { cursor: default; padding-top: 14px; }
  .grab { display: block; width: 36px; height: 4px; margin: 0 auto 6px; border-radius: 2px; background: rgb(var(--w) / 0.22); }
  /* Três colunas fixas: as pontas têm sempre o mesmo tamanho, então o título nunca desalinha entre folhas. */
  .bar { display: flex; align-items: center; gap: 10px; min-height: 48px; }
  .bar h2 { flex: 1; }
  .lead:empty { display: none; }
  .lead, .trail { display: flex; align-items: center; gap: 8px; }
  h2 { display: flex; align-items: baseline; gap: 8px; font-size: 21px; font-weight: 700; line-height: 1.2; letter-spacing: -.025em; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  h2 small { font-size: 15px; font-weight: 500; letter-spacing: 0; color: var(--dim); }
  .icon { flex: none; width: 32px; height: 32px; display: grid; place-items: center; border-radius: 50%; background: var(--fill2); color: var(--ink2); }
  .icon:active { background: rgb(var(--w) / 0.17); }
  .icon svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; }
  .close svg { width: 13px; height: 13px; }
  .trail :global(.add) { height: 32px; padding: 0 14px 0 11px; display: flex; align-items: center; gap: 5px; border-radius: 16px; background: var(--home); color: #0c0c0c; font-size: 14px; font-weight: 600;
    }
  .trail :global(.add)::before { content: '+'; font-size: 18px; font-weight: 500; line-height: 1; margin-top: -2px; }
  .trail :global(.add:active) { transform: scale(.96); }

  .body { flex: 1; min-height: 0; overflow-x: hidden; overflow-y: auto; overscroll-behavior: contain; touch-action: pan-y; -webkit-overflow-scrolling: touch; }
  .inner { padding: 8px 18px 20px; }
  .foot { flex: none; padding: 10px 18px 16px; }
</style>
