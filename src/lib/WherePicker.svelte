<script lang="ts">
  import { m as msg } from '../paraglide/messages.js';
  import { searchAddress, type Hit } from './geocode';
  import type { GpsFix } from './gps';

  // Onde fica (sub-folha): endereço pela busca do OpenStreetMap, ou o ponto em que você está agora.
  let { fix, onpick }: { fix: GpsFix | null; onpick: (h: Hit, here: boolean) => void } = $props();
  let addr = $state(''), hits = $state<Hit[]>([]), searching = $state(false), note = $state('');

  async function search() {
    const text = addr.trim();
    if (text.length < 3 || searching) return;
    searching = true; note = ''; hits = [];
    try {
      hits = await searchAddress(text, fix ?? undefined);
      if (!hits.length) note = msg.addr_none();
    } catch { note = msg.addr_fail(); }
    finally { searching = false; }
  }
</script>

<form class="search" onsubmit={e => { e.preventDefault(); search(); }}>
  <!-- svelte-ignore a11y_autofocus -->
  <input class="field" type="search" enterkeyhint="search" bind:value={addr} placeholder={msg.addr_ph()} maxlength="120" aria-label={msg.addr_aria()} autofocus />
  <button class="btn" disabled={searching || addr.trim().length < 3}>{searching ? '…' : msg.search()}</button>
</form>
{#if note}<p class="note msg" role="status">{note}</p>{/if}

{#if hits.length}
  <span class="glabel">{msg.results()}</span>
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
  <span class="glabel">{msg.or()}</span>
  <div class="group">
    <button class="row" disabled={fix.acc > 30} onclick={() => onpick({ label: msg.where_now(), lat: fix.lat, lon: fix.lon }, true)}>
      <i class="here"></i>
      <span><b>{msg.where_now()}</b><small>{fix.acc > 30 ? msg.wait_prec({ m: Math.round(fix.acc) }) : msg.gps_acc({ m: Math.round(fix.acc) })}</small></span><span class="end"></span>
    </button>
  </div>
{/if}
<p class="note fine">{msg.addr_fine()}</p>

<style>
  .search { display: flex; gap: 8px; }
  .search .btn { flex: none; }
  .msg { margin: 10px 4px 0; }
  .row i svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 1.8; }
  .here { width: 14px !important; height: 14px !important; border-radius: 50%; background: #4aa8ff; box-shadow: 0 0 0 4px #4aa8ff33; }
  .row:disabled { opacity: .45; }
  .fine { margin: 18px 4px 0; }
</style>
