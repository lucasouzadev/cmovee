<script lang="ts">
  import { searchAddress, type Hit } from './geocode';
  import type { GpsFix } from './gps';

  // Onde fica (sub-folha): endereço pela busca do OpenStreetMap, ou o ponto em que você está agora.
  let { fix, onpick }: { fix: GpsFix | null; onpick: (h: Hit, here: boolean) => void } = $props();
  let addr = $state(''), hits = $state<Hit[]>([]), searching = $state(false), msg = $state('');

  async function search() {
    const text = addr.trim();
    if (text.length < 3 || searching) return;
    searching = true; msg = ''; hits = [];
    try {
      hits = await searchAddress(text, fix ?? undefined);
      if (!hits.length) msg = 'Nenhum endereço encontrado. Tente com rua, número e cidade.';
    } catch { msg = 'Não consegui falar com o serviço de endereços. Tente de novo.'; }
    finally { searching = false; }
  }
</script>

<form class="search" onsubmit={e => { e.preventDefault(); search(); }}>
  <!-- svelte-ignore a11y_autofocus -->
  <input class="field" type="search" enterkeyhint="search" bind:value={addr} placeholder="Rua, número, cidade" maxlength="120" aria-label="Endereço" autofocus />
  <button class="btn" disabled={searching || addr.trim().length < 3}>{searching ? '…' : 'Buscar'}</button>
</form>
{#if msg}<p class="note msg" role="status">{msg}</p>{/if}

{#if hits.length}
  <span class="glabel">Resultados</span>
  <div class="group">
    {#each hits as h}
      <button class="row" onclick={() => onpick(h, false)}>
        <i><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s7-6.3 7-11.5a7 7 0 0 0-14 0C5 14.7 12 21 12 21z" /></svg></i>
        <span><b>{h.label.split(',')[0]}</b><small>{h.label.split(',').slice(1).join(',').trim()}</small></span><span class="end"></span>
      </button>
    {/each}
  </div>
{/if}

{#if fix}
  <span class="glabel">Ou</span>
  <div class="group">
    <button class="row" disabled={fix.acc > 30} onclick={() => onpick({ label: 'Onde estou agora', lat: fix.lat, lon: fix.lon }, true)}>
      <i class="here"></i>
      <span><b>Onde estou agora</b><small>{fix.acc > 30 ? `Espere a precisão melhorar (agora ${Math.round(fix.acc)} m)` : `Precisão de ${Math.round(fix.acc)} m`}</small></span><span class="end"></span>
    </button>
  </div>
{/if}
<p class="note fine">O endereço vai para a busca do OpenStreetMap. Os lugares ficam só neste aparelho.</p>

<style>
  .search { display: flex; gap: 8px; }
  .search .btn { flex: none; }
  .msg { margin: 10px 4px 0; }
  .row i svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 1.8; }
  .here { width: 14px !important; height: 14px !important; border-radius: 50%; background: #4aa8ff; box-shadow: 0 0 0 4px #4aa8ff33; }
  .row:disabled { opacity: .45; }
  .fine { margin: 18px 4px 0; }
</style>
