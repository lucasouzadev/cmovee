<script lang="ts">
  import { m as msg } from '../paraglide/messages.js';
  import { searchAddress, type Hit } from './geocode';
  import type { Fix } from './geo';
  import { glass } from './glass/action';
  import type { GlassLayerProps } from './glass/layer';

  // Busca no toque em Buscar ou Enter (o Nominatim não permite pedir a cada letra).
  let { near, onpick, autofocus = false, look }: { near?: Fix; onpick: (h: Hit) => void; autofocus?: boolean; look?: GlassLayerProps } = $props();
  let text = $state(''), hits = $state<Hit[]>([]), note = $state(''), searching = $state(false);
  let ctl: AbortController | null = null;

  function typed() { ctl?.abort(); searching = false; hits = []; note = ''; }
  async function search() {
    const q = text.trim();
    if (q.length < 3 || searching) return;
    searching = true; hits = []; note = '';
    const c = (ctl = new AbortController());
    try {
      const found = await searchAddress(q, near, c.signal);
      if (c.signal.aborted) return;
      hits = found;
      if (!found.length) note = msg.addr_none();
    } catch (e) { if (!c.signal.aborted) note = e instanceof Error && e.message === 'cep' ? msg.addr_cep() : msg.addr_fail(); }
    if (!c.signal.aborted) searching = false;
  }
  function choose(h: Hit) { text = ''; hits = []; onpick(h); }
  $effect(() => () => ctl?.abort());
</script>

{#snippet input()}
  <!-- svelte-ignore a11y_autofocus -->
  <input class="field" type="search" enterkeyhint="search" autocomplete="off" bind:value={text} oninput={typed} placeholder={msg.addr_ph()} maxlength="120" aria-label={msg.addr_aria()} {autofocus} />
{/snippet}
<!-- `look`: a barra vira uma pílula de vidro (usada sobre o mapa; nas folhas não há vidro e há o botão Buscar). -->
<form class="search" onsubmit={e => { e.preventDefault(); search(); }}>
  {#if look}<div class="pill" use:glass={look}>{@render input()}</div>
  {:else}{@render input()}<button class="btn" disabled={searching || text.trim().length < 3}>{searching ? '…' : msg.search()}</button>{/if}
</form>
{#if note}<p class="note msg" role="status">{note}</p>{/if}
{#if hits.length}
  <div class="group hits">
    {#each hits as h}
      <button class="row" onclick={() => choose(h)}>
        <i><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s7-6.3 7-11.5a7 7 0 0 0-14 0C5 14.7 12 21 12 21z" /></svg></i>
        <span><b>{h.label.split(',')[0]}</b><small>{h.label.split(',').slice(1).join(',').trim()}</small></span><span class="end"></span>
      </button>
    {/each}
  </div>
  {#if hits.some(h => h.approx)}<p class="note msg approx">{hits.some(h => h.approx === 'bairro') ? msg.addr_approx_area() : msg.addr_approx()}</p>{/if}
{/if}

<style>
  .search { display: flex; gap: 8px; }
  .search .pill { flex: 1; }
  .search .btn { flex: none; }
  /* Endereço inteiro: quebra em linhas em vez de cortar com reticências. */
  .hits .row b, .hits .row small { white-space: normal; }
  .msg { margin: 10px 4px 0; }
  .hits { margin-top: 8px; }
  .row i svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 1.8; }
</style>
