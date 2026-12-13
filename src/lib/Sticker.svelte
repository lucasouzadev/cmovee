<script lang="ts" module>let n = 0;</script>
<script lang="ts">
  import { UI } from './uiIcons';
  import { PATH, SPEC } from './stickers';

  // Adesivo: recorte com contorno branco, corpo em degradê, ícone em relevo e brilho. `locked` = ainda não conquistado
  // (silhueta escura com cadeado, contorno apagado). `tilt` = inclinação em graus, como se tivesse sido colado à mão.
  let { id, size = 72, tilt = 0, locked = false }: { id: string; size?: number; tilt?: number; locked?: boolean } = $props();
  const k = `st${n++}`;
  const s = $derived(SPEC[id] ?? SPEC.first);
  const body = $derived(PATH[s.shape]);
  const icon = $derived(UI[locked ? 'lock-simple' : s.icon]);
</script>

<svg class="sticker" class:locked width={size} height={size} viewBox="-16 -16 152 152" style="transform:rotate({tilt}deg)" aria-hidden="true">
  <defs>
    <linearGradient id="{k}g" x1="0" y1="0" x2="0.4" y2="1"><stop offset="0" stop-color={s.a} /><stop offset="1" stop-color={s.b} /></linearGradient>
    <clipPath id="{k}c"><path d={body} /></clipPath>
  </defs>
  <!-- contorno do recorte -->
  <path d={body} fill={locked ? '#3a3a3a' : '#fff'} stroke={locked ? '#3a3a3a' : '#fff'} stroke-width="28" stroke-linejoin="round" />
  <!-- corpo -->
  <path d={body} fill={locked ? '#1d1d1d' : `url(#${k}g)`} stroke={locked ? '#1d1d1d' : `url(#${k}g)`} stroke-width="8" stroke-linejoin="round" />
  <g clip-path="url(#{k}c)">
    {#if !locked}
      <path d="M-30 96 L96 -30 L136 10 L10 136Z" fill="#fff" opacity=".16" />
      <ellipse cx="38" cy="26" rx="30" ry="14" fill="#fff" opacity=".28" transform="rotate(-24 38 26)" />
    {/if}
  </g>
  <!-- pontilhado de costura -->
  <path d={body} fill="none" stroke={locked ? '#444' : '#fff'} stroke-opacity={locked ? 1 : .5} stroke-width="2" stroke-dasharray="1 5" stroke-linecap="round" transform="translate(60 60) scale(.86) translate(-60 -60)" />
  <!-- ícone, com uma sombra deslocada para dar relevo -->
  <g transform="translate(60 60) scale(.3) translate(-128 -128)">
    {#if icon}
      <path d={icon} fill={locked ? '#000' : '#000'} opacity=".25" transform="translate(0 10)" />
      <path d={icon} fill={locked ? '#6a6a6a' : s.ink} />
    {/if}
  </g>
</svg>

<style>.sticker { display: block; flex: none; overflow: visible; filter: drop-shadow(0 3px 4px #0008); }
  .locked { filter: drop-shadow(0 2px 3px #0006); }</style>
