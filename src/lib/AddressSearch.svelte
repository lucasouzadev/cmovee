<script lang="ts">
  import { m as msg } from '../paraglide/messages.js';
  import { searchAddress, type Hit } from './geocode';
  import type { Fix } from './geo';

  // Busca com sugestões: espera uma pausa na digitação e cancela o pedido anterior.
  let { near, onpick, autofocus = false }: { near?: Fix; onpick: (h: Hit) => void; autofocus?: boolean } = $props();
  let text = $state(''), hits = $state<Hit[]>([]), note = $state('');
  let timer = 0, ctl: AbortController | null = null;

  function typed() {
    clearTimeout(timer); ctl?.abort(); note = '';
    const q = text.trim();
    if (q.length < 3) { hits = []; return; }
    timer = window.setTimeout(async () => {
      const c = (ctl = new AbortController());
      try {
        const found = await searchAddress(q, near, c.signal);
        if (c.signal.aborted) return;
        hits = found;
        if (!found.length) note = msg.addr_none();
      } catch { if (!c.signal.aborted) { hits = []; note = msg.addr_fail(); } }
    }, 350);
  }
  function choose(h: Hit) { text = ''; hits = []; onpick(h); }
  $effect(() => () => { clearTimeout(timer); ctl?.abort(); });
</script>

<!-- svelte-ignore a11y_autofocus -->
<input class="field" type="search" enterkeyhint="search" autocomplete="off" bind:value={text} oninput={typed} placeholder={msg.addr_ph()} maxlength="120" aria-label={msg.addr_aria()} {autofocus} />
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
{/if}

<style>
  .msg { margin: 10px 4px 0; }
  .hits { margin-top: 8px; }
  .row i svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 1.8; }
</style>
