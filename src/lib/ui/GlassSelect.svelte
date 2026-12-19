<script lang="ts">
  // Seletor no lugar do <select> nativo (GlassSelect da biblioteca, em Svelte): a linha mostra a escolha e,
  // ao tocar, a lista cresce logo abaixo, dentro da folha (nada de janela solta cortada pela rolagem).
  // Teclado: setas andam, Enter/espaço escolhem, Esc fecha (padrão listbox).
  type Opt = { value: string; label: string; sub?: string; color?: string };
  let { value = $bindable(), options, label, disabled = false }: { value: string; options: Opt[]; label: string; disabled?: boolean } = $props();

  import { highlight } from './highlight';
  let open = $state(false), at = $state(0), list = $state<HTMLElement>(), btn: HTMLButtonElement;
  const id = `gs-${Math.random().toString(36).slice(2, 8)}`;
  const cur = $derived(options.find(o => o.value === value) ?? options[0]);
  function show() { at = Math.max(0, options.findIndex(o => o.value === value)); open = true; queueMicrotask(() => list?.focus()); }
  function choose(v: string) { value = v; open = false; btn.focus(); }
  function key(e: KeyboardEvent) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); at = (at + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length; const el = list?.querySelector(`#${id}-${at}`); el?.scrollIntoView({ block: 'nearest' }); queueMicrotask(() => list?.dispatchEvent(new CustomEvent('glass-hl', { detail: el }))); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(options[at].value); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); open = false; btn.focus(); }
  }
  function grow(node: Element) {
    const h = (node as HTMLElement).scrollHeight;
    return { duration: 320, easing: (t: number) => 1 - Math.pow(1 - t, 3), css: (t: number) => `height:${t * h}px; opacity:${Math.min(1, t * 1.6)}; overflow:hidden` };
  }
</script>

<div class="field-row">
<div class="gsel">
  <span class="lbl">{label}</span>
  <button type="button" class="val" bind:this={btn} {disabled} aria-haspopup="listbox" aria-expanded={open} aria-label="{label}: {cur?.label}" onclick={() => (open ? (open = false) : show())}>
    {#if cur?.color}<i style="background:{cur.color}"></i>{/if}<span>{cur?.label}</span><b class:up={open}></b>
  </button>
</div>
{#if open}
  <div class="list" role="listbox" tabindex="-1" aria-label={label} aria-activedescendant="{id}-{at}" bind:this={list} onkeydown={key} transition:grow use:highlight={{ item: '[role=option]' }}>
    {#each options as o, i (o.value)}
      <div id="{id}-{i}" role="option" tabindex="-1" aria-selected={o.value === value} class:at={i === at} class:on={o.value === value}
        onclick={() => choose(o.value)} onkeydown={() => {}} onpointermove={() => (at = i)}>
        <i style={o.color ? `background:${o.color}` : ''} class:none={!o.color}></i>
        <span><b>{o.label}</b>{#if o.sub}<small>{o.sub}</small>{/if}</span>
        {#if o.value === value}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>{/if}
      </div>
    {/each}
  </div>
{/if}
</div>

<style>
  .field-row { border-bottom: 1px solid var(--line); }
  .gsel { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 54px; min-width: 0; font-size: 16px; color: var(--ink); }
  .lbl { flex: none; }
  .val { display: inline-flex; align-items: center; gap: 8px; max-width: 62%; min-height: 36px; padding: 6px 12px 6px 14px; border-radius: 18px; background: var(--fill); font-size: 15px; color: var(--ink); }
  .val:disabled { opacity: .35; }
  .val span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .val i, .list i { flex: none; width: 10px; height: 10px; border-radius: 50%; }
  .list i.none { box-shadow: inset 0 0 0 1.5px rgb(var(--w) / 0.25); }
  .val b { flex: none; width: 7px; height: 7px; margin: 0 2px 3px 2px; border: solid #8a8a8a; border-width: 0 1.8px 1.8px 0; transform: rotate(45deg); transition: transform .25s; }
  .val b.up { transform: translateY(3px) rotate(-135deg); }
  .list { margin: 0 0 10px; padding: 4px; max-height: 264px; overflow-y: auto; border-radius: 18px; background: rgb(var(--w) / 0.05); box-shadow: inset 0 0 0 1px var(--line); outline: 0; }
  .list:focus-visible { box-shadow: inset 0 0 0 1px rgb(var(--w) / 0.31); }
  [role='option'] { display: grid; grid-template-columns: 10px 1fr auto; align-items: center; gap: 12px; min-height: 46px; padding: 6px 12px; border-radius: 14px; cursor: pointer; }
  [role='option'] { position: relative; }
  [role='option'].on { background: transparent; }
  [role='option'] b { display: block; font-size: 15px; font-weight: 500; color: var(--ink); }
  [role='option'] small { display: block; font-size: 12px; color: var(--dim); }
  [role='option'] svg { width: 18px; height: 18px; fill: none; stroke: var(--home-ink); stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; }
</style>
