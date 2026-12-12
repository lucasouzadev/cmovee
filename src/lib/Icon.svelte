<script lang="ts">
  import { UI } from './uiIcons';
  // d = desenho do ícone (Phosphor, 256×256). Sem d: um ponto (missão sem lugar).
  let { d, name }: { d?: string; name?: string } = $props();
  const path = $derived(d ?? (name ? UI[name] : undefined));
</script>

<svg viewBox="0 0 256 256" fill="currentColor" aria-hidden="true">
  {#if path}<path d={path} />{:else}<circle cx="128" cy="128" r="64" />{/if}
</svg>

<style>svg { width: 100%; height: 100%; display: block; overflow: visible; }</style>
