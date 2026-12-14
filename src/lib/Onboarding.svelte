<script lang="ts">
  import Icon from './Icon.svelte';
  let { ondone }: { ondone: () => void } = $props();

  // Três telas, curtas: o que o disco mostra, o que dá para guardar e o que o prazo vale.
  const steps = [
    { icon: 'compass', title: 'O disco aponta o caminho', body: 'Segure o celular e gire: a seta branca é você, e os lugares salvos aparecem em volta. O traço colorido na borda mostra o mais urgente.' },
    { icon: 'map-pin', title: 'Lugares e missões', body: 'Salve lugares (casa, trabalho, academia) e crie missões com prazo. Toque no mapa para ver tudo: dois dedos giram, aproximam e inclinam.' },
    { icon: 'lightning', title: 'Prazo vale XP', body: 'Concluir a tempo rende +20%. Prazo vencido custa metade do XP da missão, mas nunca derruba seu nível. No Perfil você ativa lembretes por e-mail.' },
  ];
  let i = $state(0);
  const last = $derived(i === steps.length - 1);
  const s = $derived(steps[i]);
</script>

<svelte:window onkeydown={e => { if (e.key === 'Escape') ondone(); }} />
<div class="shade" role="dialog" aria-modal="true" aria-label="Boas-vindas">
  <div class="card">
    <button class="skip" onclick={ondone}>Pular</button>
    {#key i}
      <div class="step">
        <i><Icon name={s.icon} /></i>
        <h2>{s.title}</h2>
        <p>{s.body}</p>
      </div>
    {/key}
    <div class="dots" aria-hidden="true">{#each steps as _, n}<span class:on={n === i}></span>{/each}</div>
    <button class="btn primary go" style="--c:var(--home)" onclick={() => (last ? ondone() : i++)}>{last ? 'Começar' : 'Próximo'}</button>
  </div>
</div>

<style>
  .shade { position: fixed; inset: 0; z-index: 30; display: grid; place-items: end center; padding: 16px 16px calc(16px + env(safe-area-inset-bottom));
    background: #000000a0; -webkit-backdrop-filter: blur(6px); backdrop-filter: blur(6px); animation: fade .3s; }
  @keyframes fade { from { opacity: 0; } }
  .card { position: relative; width: 100%; max-width: 26rem; padding: 28px 24px 20px; border-radius: 34px; background: var(--sheet, #161616); box-shadow: inset 0 0 0 1px var(--line); animation: up .4s cubic-bezier(.2,.9,.3,1.05); }
  @keyframes up { from { transform: translateY(40px); opacity: 0; } }
  .skip { position: absolute; top: 16px; right: 18px; color: var(--dim); font-size: 14px; padding: 6px; }
  .step { min-height: 190px; animation: in .35s cubic-bezier(.2,.8,.2,1); }
  @keyframes in { from { transform: translateX(18px); opacity: 0; } }
  .step i { display: block; width: 36px; height: 36px; margin-bottom: 18px; color: var(--home); }
  h2 { font-size: 24px; font-weight: 700; letter-spacing: -.03em; margin-bottom: 10px; }
  p { font-size: 16px; line-height: 1.45; font-weight: 400; color: var(--dim); }
  .go { width: 100%; }
  .dots { display: flex; justify-content: center; gap: 6px; margin: 14px 0 18px; }
  .dots span { width: 6px; height: 6px; border-radius: 3px; background: rgb(var(--w) / 0.16); transition: width .25s, background .25s; }
  .dots span.on { width: 18px; background: var(--ink); }
  @media (prefers-reduced-motion: reduce) { .shade, .card, .step { animation: none; } }
</style>
