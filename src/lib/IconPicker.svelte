<script lang="ts">
  import { m as msg } from '../paraglide/messages.js';
  import Icon from './Icon.svelte';
  import { BASIC } from './iconsBasic';

  // Escolher ícone (sub-folha). Atalhos primeiro; a biblioteca completa (~1.400 ícones Phosphor) só carrega ao buscar.
  let { current, color, onpick }: { current: string; color: string; onpick: (name: string, d: string, suggested?: string) => void } = $props();

  let all = $state<[string, string, string][] | null>(null);
  let q = $state(''), loading = $state(false);
  async function load() {
    if (all || loading) return;
    loading = true;
    all = (await import('./icons.json')).default as [string, string, string][];
    loading = false;
  }
  // Etiquetas dos ícones são em inglês: palavras comuns em português viram a palavra em inglês.
  const PT: Record<string, string> = {
    casa: 'house home', trabalho: 'briefcase office', academia: 'barbell gym', mercado: 'basket shopping cart', bar: 'beer martini wine',
    cafe: 'coffee', café: 'coffee', restaurante: 'fork knife', comida: 'food', escola: 'school graduation', faculdade: 'graduation',
    parque: 'tree park', praia: 'beach umbrella', hospital: 'hospital first aid', saude: 'heart first aid', saúde: 'heart first aid',
    igreja: 'church', banco: 'bank money', dinheiro: 'money', carro: 'car', onibus: 'bus', ônibus: 'bus', metro: 'train subway', metrô: 'train subway',
    bicicleta: 'bicycle', livro: 'book', biblioteca: 'books', musica: 'music', música: 'music', cinema: 'film', loja: 'storefront shop',
    roupa: 'shirt t-shirt', cachorro: 'dog', gato: 'cat', pet: 'paw dog cat', farmacia: 'pill', farmácia: 'pill', jogo: 'game', futebol: 'soccer',
    piscina: 'swimming', avião: 'airplane', aviao: 'airplane', hotel: 'bed', amigo: 'users', amigos: 'users', familia: 'users', família: 'users',
    festa: 'confetti party', presente: 'gift', estrela: 'star', coração: 'heart', coracao: 'heart', planta: 'plant leaf', flor: 'flower',
  };
  const shown = $derived.by(() => {
    if (!all) return [];
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean).flatMap(w => (PT[w] ?? w).split(' '));
    if (!words.length) return [];
    return all.filter(([n, t]) => words.some(w => n.includes(w) || t.includes(w))).slice(0, 120);
  });
</script>

<input class="field" type="search" bind:value={q} onfocus={load} oninput={load} placeholder={msg.icon_search_ph()} aria-label={msg.icon_search_aria()} />

{#if q.trim()}
  <div class="grid" style="--c:{color}">
    {#if loading}<p class="note">{msg.loading()}</p>{/if}
    {#each shown as [n, , d] (n)}
      <button class:on={current === n} onclick={() => onpick(n, d)} aria-label={n} title={n}><Icon {d} /></button>
    {/each}
    {#if all && !shown.length}<p class="note">{msg.icon_none({ q })}</p>{/if}
  </div>
{:else}
  <span class="glabel">{msg.suggestions()}</span>
  <div class="grid">
    {#each BASIC as b}
      <button class:on={current === b.icon} style="--c:{b.color}" onclick={() => onpick(b.icon, b.path, b.color)} aria-label={b.label}>
        <Icon d={b.path} /><small>{b.label}</small>
      </button>
    {/each}
  </div>
{/if}

<style>
  .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-top: 10px; }
  .grid button { aspect-ratio: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; padding: 14px 4px 8px; border-radius: 18px; background: rgb(var(--w) / 0.04); color: var(--c-ink, var(--c, var(--ink))); box-shadow: inset 0 0 0 1.5px transparent; transition: box-shadow .15s, background .15s, transform .12s; }
  .grid button :global(svg) { width: 26px; height: 26px; flex: none; }
  .grid button:active { transform: scale(.94); }
  .grid button small { font-size: 11px; color: var(--dim); }
  .grid button.on { box-shadow: inset 0 0 0 1.5px var(--c, var(--ink)); background: color-mix(in srgb, var(--c, #fff) 12%, transparent); }
  .note { grid-column: 1 / -1; padding: 12px 4px; }
  .glabel { margin-top: 16px; }
</style>
