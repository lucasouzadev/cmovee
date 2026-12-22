<script lang="ts">
  import { m as msg } from '../paraglide/messages.js';
  import AddressSearch from './AddressSearch.svelte';
  import type { Hit } from './geocode';
  import type { GpsFix } from './gps';

  // Onde fica (sub-folha): endereço com sugestões enquanto se digita, ou o ponto em que você está agora.
  let { fix, onpick }: { fix: GpsFix | null; onpick: (h: Hit, here: boolean) => void } = $props();
</script>

<AddressSearch near={fix ?? undefined} onpick={h => onpick(h, false)} autofocus />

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
  .here { width: 14px !important; height: 14px !important; border-radius: 50%; background: #4aa8ff; box-shadow: 0 0 0 4px #4aa8ff33; }
  .row:disabled { opacity: .45; }
  .fine { margin: 18px 4px 0; }
</style>
