<script lang="ts">
  // Uma roda do seletor em rolo: rolagem nativa com encaixe (scroll-snap), e cada item gira em 3D conforme
  // se afasta do centro, como um cilindro. Teclado: setas sobem e descem (spinbutton).
  type Opt = { value: number; label: string };
  let { value = $bindable(), options, label, width = 'auto' }: { value: number; options: Opt[]; label: string; width?: string } = $props();
  const ROW = 36;

  let el = $state<HTMLElement>(), top = $state(0), settle: ReturnType<typeof setTimeout> | undefined, frame = 0;
  const idx = $derived(Math.max(0, options.findIndex(o => o.value === value)));
  // Vai até o valor quando ele muda por fora (teclado, ao abrir): salto direto; o dedo já dá a animação natural.
  $effect(() => { const i = idx; if (!el) return; if (Math.round(el.scrollTop / ROW) !== i) el.scrollTo({ top: i * ROW, behavior: 'instant' }); top = el.scrollTop; });
  function scroll() {
    cancelAnimationFrame(frame); frame = requestAnimationFrame(() => (top = el!.scrollTop));
    clearTimeout(settle);
    settle = setTimeout(() => { const i = Math.min(options.length - 1, Math.max(0, Math.round(el!.scrollTop / ROW))); if (options[i].value !== value) value = options[i].value; }, 90);
  }
  function key(e: KeyboardEvent) {
    const d = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    value = options[Math.min(options.length - 1, Math.max(0, idx + d))].value;
  }
</script>

<div class="wheel" style="width:{width}" bind:this={el} onscroll={scroll} onkeydown={key} tabindex="0" role="spinbutton" aria-label={label}
  aria-valuenow={value} aria-valuetext={options[idx]?.label} aria-valuemin={options[0]?.value} aria-valuemax={options.at(-1)?.value}>
  {#each options as o, i (o.value)}
    {@const d = (i * ROW - top) / ROW}
    <!-- O giro fica num <span> por dentro: o encaixe da rolagem mede o botão sem a transformação 3D (senão erra a posição). -->
    <button type="button" tabindex="-1" aria-hidden="true" class:on={i === idx} onclick={() => (value = o.value)}>
      <span style="transform: rotateX({Math.max(-80, Math.min(80, -d * 22))}deg); opacity:{Math.max(0.12, 1 - Math.abs(d) * 0.32)}">{o.label}</span>
    </button>
  {/each}
</div>

<style>
  .wheel { height: 180px; overflow-y: auto; scroll-snap-type: y mandatory; padding: 72px 0; scrollbar-width: none; outline: 0; overscroll-behavior: contain;
    mask-image: linear-gradient(transparent, #000 30%, #000 70%, transparent); -webkit-mask-image: linear-gradient(transparent, #000 30%, #000 70%, transparent); }
  .wheel::-webkit-scrollbar { display: none; }
  .wheel:focus-visible { box-shadow: inset 0 0 0 1px rgb(var(--w) / 0.25); border-radius: 12px; }
  button { display: block; width: 100%; height: 36px; scroll-snap-align: center; font-size: 19px; font-variant-numeric: tabular-nums; color: var(--dim); white-space: nowrap; perspective: 420px; }
  button span { display: block; line-height: 36px; transform-origin: 50% 50% -60px; }
  button.on { color: var(--ink); font-weight: 600; }
</style>
