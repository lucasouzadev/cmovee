<script lang="ts">
  // Ilustrações das telas sem conteúdo: traço fino na cor do tema e um detalhe na cor de destaque. SVG no código, sem arquivo nem rede.
  let { kind }: { kind: 'places' | 'tasks' | 'trail' | 'journal' } = $props();
</script>

<svg class="art" viewBox="0 0 160 120" aria-hidden="true">
  <ellipse class="soft" cx="80" cy="104" rx="58" ry="9" />
  {#if kind === 'places'}
    <path class="soft edge" d="M24 84 58 68l42 14 36-16v28l-36 14-42-14-34 14z" />
    <path class="line" d="M58 68v26M100 82v26" />
    <path class="dash" d="M36 92c14-12 26 6 42-4" />
    <g class="float"><path class="pin" d="M94 20a22 22 0 0 0-22 22c0 17 22 38 22 38s22-21 22-38a22 22 0 0 0-22-22z" /><circle class="hole" cx="94" cy="42" r="8" /></g>
  {:else if kind === 'tasks'}
    <rect class="soft edge" x="46" y="18" width="68" height="86" rx="10" />
    <path class="line" d="M68 18v-4h24v4M76 46h26M76 66h26M76 86h16" />
    <path class="line" d="M58 62h10v8H58zM58 82h10v8H58z" />
    <g class="float"><circle class="pin" cx="62" cy="46" r="11" /><path class="hole-line" d="m57 46 4 4 7-8" /></g>
  {:else if kind === 'trail'}
    <path class="dash" d="M28 96c8-30 40-6 52-32s34-4 48-30" />
    <circle class="line" cx="28" cy="96" r="7" /><circle class="line" cx="80" cy="64" r="7" />
    <g class="float"><path class="line" d="M128 34V8" /><path class="pin" d="M128 8h22l-6 8 6 8h-22z" /><circle class="pin" cx="128" cy="34" r="5" /></g>
  {:else}
    <path class="soft edge" d="M80 34c-14-10-34-12-50-6v64c16-6 36-4 50 6 14-10 34-12 50-6V28c-16-6-36-4-50 6z" />
    <path class="line" d="M80 34v64M42 44c9-2 18-1 26 3M42 58c9-2 18-1 26 3M42 72c9-2 18-1 26 3M92 61c8-4 17-5 26-3" />
    <g class="float"><path class="pin" d="m108 12 4.700 9.500 10.500 1.500-7.600 7.400 1.800 10.400-9.400-4.900-9.400 4.900 1.800-10.400-7.600-7.400 10.500-1.500z" /></g>
  {/if}
</svg>

<style>
  .art { display: block; width: min(180px, 60%); margin: 8px auto 14px; overflow: visible; }
  .soft { fill: var(--fill); }
  .edge, .line, .dash { stroke: var(--dim); stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  .line { fill: none; }
  .dash { fill: none; stroke-dasharray: 2 7; }
  .pin { fill: var(--home); }
  .hole { fill: var(--surf); }
  .hole-line { fill: none; stroke: var(--surf); stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; }
  .float { animation: float 4s ease-in-out infinite; }
  @keyframes float { 50% { transform: translateY(-4px); } }
  @media (prefers-reduced-motion: reduce) { .float { animation: none; } }
</style>
