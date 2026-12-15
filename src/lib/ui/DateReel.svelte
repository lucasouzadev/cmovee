<script lang="ts">
  import { getLocale } from '../../paraglide/runtime.js';
  import { m as msg } from '../../paraglide/messages.js';
  import Wheel from './Wheel.svelte';

  // Prazo em rolo (GlassDateReel da biblioteca, em Svelte): a linha mostra "Hoje, 18:00"; tocar abre três rodas
  // (dia, hora, minuto) logo abaixo, com uma faixa de vidro marcando a escolha. O valor é o mesmo do
  // <input type="datetime-local"> (AAAA-MM-DDTHH:mm), então o resto do formulário não muda.
  let { value = $bindable(), label = msg.deadline() }: { value: string; label?: string } = $props();
  let open = $state(false);

  const pad = (n: number) => String(n).padStart(2, '0');
  const DAY = 864e5;
  const midnight = (t: number) => new Date(t).setHours(0, 0, 0, 0);
  const parse = (v: string) => { const t = new Date(v).getTime(); return Number.isFinite(t) ? t : Date.now(); };
  const t = $derived(parse(value));
  const day = $derived(midnight(t)), hour = $derived(new Date(t).getHours()), minute = $derived(new Date(t).getMinutes());

  const wd = new Intl.DateTimeFormat(getLocale(), { weekday: 'short', day: 'numeric', month: 'short' });
  const dayName = (d: number) => { const n = Math.round((d - midnight(Date.now())) / DAY); return n === 0 ? msg.today() : n === 1 ? msg.tomorrow() : n === -1 ? msg.yesterday() : wd.format(d).replace(/\./g, ''); };
  // 60 dias a partir de hoje (ou do prazo, se ele já ficou para trás ao editar).
  const days = $derived.by(() => { const s = Math.min(midnight(Date.now()), day); return Array.from({ length: 61 }, (_, i) => { const d = new Date(s); d.setDate(d.getDate() + i); return { value: d.getTime(), label: dayName(d.getTime()) }; }); });
  const hours = Array.from({ length: 24 }, (_, h) => ({ value: h, label: pad(h) }));
  // De 5 em 5; um minuto "torto" vindo de uma missão antiga também aparece, para não mudar sozinho.
  const mins = $derived([...new Set([...Array.from({ length: 12 }, (_, i) => i * 5), minute])].sort((a, b) => a - b).map(m => ({ value: m, label: pad(m) })));

  function set(d: number, h: number, m: number) { const x = new Date(d); x.setHours(h, m, 0, 0); value = `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}T${pad(h)}:${pad(m)}`; }
  let dSel = $state(0), hSel = $state(0), mSel = $state(0);
  $effect.pre(() => { dSel = day; hSel = hour; mSel = minute; });
  $effect(() => { if (dSel !== day || hSel !== hour || mSel !== minute) set(dSel, hSel, mSel); });

  function grow(node: Element) {
    const h = (node as HTMLElement).scrollHeight;
    return { duration: 320, easing: (t: number) => 1 - Math.pow(1 - t, 3), css: (t: number) => `height:${t * h}px; opacity:${Math.min(1, t * 1.6)}; overflow:hidden` };
  }
</script>

<div class="field-row">
  <div class="drow">
    <span>{label}</span>
    <button type="button" class="val" aria-expanded={open} aria-label="{label}: {dayName(day)}, {pad(hour)}:{pad(minute)}" onclick={() => (open = !open)}>
      {dayName(day)}, {pad(hour)}:{pad(minute)}
    </button>
  </div>
  {#if open}
    <div class="reel" transition:grow role="group" aria-label={label}>
      <span class="band" aria-hidden="true"></span>
      <Wheel bind:value={dSel} options={days} label={msg.wh_day()} width="46%" />
      <Wheel bind:value={hSel} options={hours} label={msg.wh_hour()} width="22%" />
      <span class="colon" aria-hidden="true">:</span>
      <Wheel bind:value={mSel} options={mins} label={msg.wh_minute()} width="22%" />
    </div>
  {/if}
</div>

<style>
  .field-row { border-bottom: 1px solid var(--line); }
  .drow { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 54px; font-size: 16px; color: var(--ink); }
  .val { min-height: 36px; padding: 6px 14px; border-radius: 18px; background: var(--fill); font-size: 15px; font-variant-numeric: tabular-nums; color: var(--ink); }
  .val[aria-expanded='true'] { color: var(--home); }
  .reel { position: relative; display: flex; align-items: center; justify-content: center; gap: 2px; margin-bottom: 10px; }
  /* Faixa da escolha: uma lente clara atrás do centro das rodas. */
  .band { position: absolute; left: 0; right: 0; top: 50%; height: 38px; margin-top: -19px; border-radius: 12px; background: rgb(var(--w) / 0.07); box-shadow: inset 0 0 0 1px rgb(var(--w) / 0.06); pointer-events: none; }
  .colon { font-size: 19px; font-weight: 600; color: var(--ink); margin-top: -2px; }
</style>
