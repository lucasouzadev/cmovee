<script lang="ts">
  import { m as msg } from '../paraglide/messages.js';
  // Escolher cor (sub-folha): 12 cores que funcionam no escuro + qualquer outra pelo seletor do sistema.
  let { current, onpick }: { current: string; onpick: (c: string) => void } = $props();
  const SWATCHES = ['#ffd00d', '#ff9f2e', '#ff7a59', '#ff5a5a', '#ff3c82', '#d66bff', '#b98cff', '#7aa2ff', '#4aa8ff', '#2fd0c8', '#28e882', '#d0d0d0'];
</script>

<div class="colors" role="radiogroup" aria-label={msg.color_aria()}>
  {#each SWATCHES as c}
    <button role="radio" aria-checked={current === c} class:on={current === c} style="--s:{c}" onclick={() => onpick(c)} aria-label={c}></button>
  {/each}
</div>
<label class="row custom" style="--c:{current}">
  <i class="dot"></i><span><b>{msg.color_other()}</b><small>{SWATCHES.includes(current) ? msg.color_any() : current}</small></span><span class="end"></span>
  <input type="color" value={current} onchange={e => onpick(e.currentTarget.value)} />
</label>

<style>
  .colors { display: grid; grid-template-columns: repeat(6, 1fr); gap: 14px; padding: 8px 4px 18px; }
  .colors button { aspect-ratio: 1; border-radius: 50%; background: var(--s); box-shadow: 0 0 0 3px transparent; transition: box-shadow .15s, transform .15s; }
  .colors button.on { box-shadow: 0 0 0 3px #1d1d1d, 0 0 0 5px var(--s); transform: scale(.9); }
  .custom { border-radius: 20px; background: rgb(var(--w) / 0.04); cursor: pointer; }
  .custom .dot { width: 22px; height: 22px; border-radius: 50%; background: conic-gradient(#ff5a5a, #ffd00d, #28e882, #4aa8ff, #b98cff, #ff5a5a); }
  .custom input { position: absolute; inset: 0; opacity: 0; width: 100%; height: 100%; cursor: pointer; }
</style>
