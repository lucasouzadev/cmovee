<script lang="ts">
  // Texto que muda sem piscar, só com CSS (nada de WebGL):
  // - mesma "forma" (só os números mudaram, ex. "120 m" → "110 m"): cada dígito rola como um odômetro;
  // - forma nova (outra frase): a antiga sai subindo com desfoque e a nova entra de baixo.
  // Leitores de tela recebem o texto inteiro uma vez; as peças animadas ficam escondidas deles.
  let { text }: { text: string } = $props();

  const shape = (s: string) => s.replace(/\d/g, '#');
  type Part = { d: number } | { t: string };
  const parts = (s: string): Part[] => [...s].map(c => (c >= '0' && c <= '9' ? { d: +c } : { t: c }));

  // Cada forma nova ganha uma chave nova: o {#key} faz a troca com desfoque; dentro dela, os dígitos só rolam.
  let key = 0, was = '';   // fora do estado: só servem para o $derived decidir se a forma mudou
  const cur = $derived.by(() => { const s = shape(text); if (s !== was) { was = s; key++; } return { key, parts: parts(text) }; });
  const still = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  function inn(_: Element) { return { duration: still ? 0 : 420, easing: (t: number) => 1 - Math.pow(1 - t, 3), css: (t: number) => `opacity:${t};transform:translateY(${(1 - t) * 0.55}em);filter:blur(${(1 - t) * 6}px)` }; }
  function out(_: Element) { return { duration: still ? 0 : 280, css: (t: number) => `opacity:${t};transform:translateY(${(t - 1) * 0.55}em);filter:blur(${(1 - t) * 6}px)` }; }
</script>

<span class="morph"><span class="sr">{text}</span>
  {#key cur.key}
    <span class="line" aria-hidden="true" in:inn out:out>
      {#each cur.parts as p, i (i)}
        {#if 'd' in p}
          <span class="odo"><span class="reel" style="transform:translateY({-p.d * 10}%)">{#each Array(10) as _, n}<span>{n}</span>{/each}</span></span>
        {:else}{p.t === ' ' ? ' ' : p.t}{/if}
      {/each}
    </span>
  {/key}
</span>

<style>
  .morph { position: relative; display: inline-grid; overflow: hidden; vertical-align: bottom; line-height: 1.25; padding: 0 .02em; }
  /* As duas frases ocupam a mesma célula da grade: a que sai e a que entra se cruzam no lugar. */
  .line { grid-area: 1 / 1; white-space: pre; display: inline-flex; }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  /* Largura fixa de um dígito (1ch, números tabulares): a coluna do rolo sozinha não informa largura ao flex. */
  .odo { display: inline-block; flex: none; width: 1ch; height: 1.25em; overflow: hidden; font-variant-numeric: tabular-nums; text-align: center; }
  .reel { display: flex; flex-direction: column; transition: transform .55s cubic-bezier(.3,1.25,.4,1); }
  .reel span { height: 1.25em; }
  @media (prefers-reduced-motion: reduce) { .reel { transition: none; } }
</style>
