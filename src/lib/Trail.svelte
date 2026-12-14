<script lang="ts">
  import { locked, missing, trailOf, timeLeft, type Mission, type PlaceDef, type World } from './missions';
  import Icon from './Icon.svelte';

  // Trilha de hoje (folha própria): as paradas em ordem, o que dá para pôr nela, e uma parada rápida "só de hoje"
  // num lugar que não vale salvar (aqui agora ou um toque no mapa).
  type Quick = { title: string; where: 'here' | 'map' | null };
  type Props = {
    missions: Mission[]; places: PlaceDef[]; world: World; now: number; quick: Quick; canHere: boolean;
    ontrail: (m: Mission, op: 'add' | 'drop' | 'up' | 'down') => void; onstart: (m: Mission) => void; onstop: (m: Mission) => void; onopen: (m: Mission) => void;
    onhere: () => void; onmap: () => void; onadd: () => void;
  };
  let { missions, places, world, now, quick = $bindable(), canHere, ontrail, onstart, onstop, onopen, onhere, onmap, onadd }: Props = $props();

  const def = (id: string | null) => places.find(p => p.id === id);
  const trail = $derived(trailOf(missions));
  const loose = $derived(missions.filter(m => m.status !== 'done' && !m.step).sort((a, b) => a.due - b.due));
</script>

{#if trail.length}
  <span class="glabel">Paradas<span>{trail.length} {trail.length === 1 ? 'parada' : 'paradas'}</span></span>
  <ol class="group stops">
    {#each trail as m, i (m.id)}
      {@const d = def(m.placeId)}
      {@const off = locked(m, world)}
      {@const on = m.status === 'active'}
      <li class="stop" class:on style="--c:{d?.color ?? 'var(--none)'}">
        <button class="row" onclick={() => onopen(m)} aria-label="Editar {m.title}">
          <i class:off><b class="n">{i + 1}</b></i>
          <span><b>{m.title}</b><small>{on ? 'Seguindo · ' : off ? `Falta ${missing(m, world).toLowerCase()} · ` : ''}{d?.until ? 'Só hoje' : d?.name ?? 'Sem lugar'} · {timeLeft(m.due, now)}</small></span>
        </button>
        <span class="mv">
          <button onclick={() => ontrail(m, 'up')} disabled={i === 0} aria-label="Subir na trilha"><svg viewBox="0 0 24 24"><path d="M6 15l6-6 6 6" /></svg></button>
          <button onclick={() => ontrail(m, 'down')} disabled={i === trail.length - 1} aria-label="Descer na trilha"><svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6" /></svg></button>
          <button onclick={() => ontrail(m, 'drop')} aria-label="Tirar da trilha"><svg viewBox="0 0 24 24"><path d="M7 7l10 10M17 7L7 17" /></svg></button>
        </span>
        {#if !off}<button class="go" class:on onclick={() => (on ? onstop(m) : onstart(m))} aria-label={on ? 'Parar de seguir' : 'Seguir'}><Icon name={on ? 'stop' : 'navigation-arrow'} /></button>{/if}
      </li>
    {/each}
  </ol>
{:else}
  <p class="intro">Monte a ordem do seu dia: ao concluir uma parada, a bússola já aponta para a próxima.</p>
{/if}

<span class="glabel">Parada só de hoje</span>
<form class="quick" onsubmit={e => { e.preventDefault(); onadd(); }}>
  <input class="field" bind:value={quick.title} placeholder="O que fazer (ex.: buscar encomenda)" maxlength="80" aria-label="Parada só de hoje" />
  <div class="chips" role="radiogroup" aria-label="Onde">
    <button type="button" class="chip" role="radio" aria-checked={quick.where === 'here'} disabled={!canHere} onclick={onhere}><Icon name="navigation-arrow" />Aqui agora</button>
    <button type="button" class="chip" role="radio" aria-checked={quick.where === 'map'} onclick={onmap}><Icon name="map-pin" />{quick.where === 'map' ? 'Ponto marcado' : 'Marcar no mapa'}</button>
  </div>
  <button class="btn primary" style="--c:var(--home)" disabled={!quick.title.trim() || !quick.where}>Pôr na trilha</button>
  <p class="note">O lugar some sozinho amanhã; não entra nos seus lugares salvos.</p>
</form>

{#if loose.length}
  <span class="glabel">Das suas missões<span>{loose.length}</span></span>
  <div class="group">
    {#each loose as m (m.id)}
      {@const d = def(m.placeId)}
      <button class="row" style="--c:{d?.color ?? 'var(--none)'}" onclick={() => ontrail(m, 'add')} aria-label="Pôr {m.title} na trilha">
        <i><Icon d={d?.icon} /></i>
        <span><b>{m.title}</b><small>{d?.name ?? 'Sem lugar'} · {timeLeft(m.due, now)}</small></span>
        <span class="end plus"><Icon name="plus" /></span>
      </button>
    {/each}
  </div>
{/if}

<style>
  .intro { margin: 4px 0 0; color: var(--dim); font-size: 15px; line-height: 1.4; }
  .stops { list-style: none; padding: 0; }
  .stop { position: relative; border-radius: 14px; }
  .stop.on { background: color-mix(in srgb, var(--c) 14%, transparent); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--c) 45%, transparent); }
  .stop .row { padding-right: 154px; }
  .stop i.off { opacity: .45; }
  .n { font-size: 15px; font-weight: 700; color: var(--c); }
  .mv { position: absolute; right: 52px; top: 50%; margin-top: -15px; display: flex; }
  .mv button { width: 30px; height: 30px; display: grid; place-items: center; color: var(--dim); }
  .mv button:disabled { opacity: .25; }
  .mv svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  .go { position: absolute; right: 8px; top: 50%; width: 38px; height: 38px; margin-top: -19px; display: grid; place-items: center; border-radius: 50%; background: var(--fill2); color: var(--c); }
  .go :global(svg) { width: 20px; height: 20px; }
  .go.on { background: var(--c); color: #0c0c0c; }
  .quick { display: grid; gap: 10px; }
  .quick .chip :global(svg) { width: 16px; height: 16px; }
  .quick .chip:disabled { opacity: .35; }
  .quick .note { margin: 0; }
  .plus { color: var(--dim); }
  .plus :global(svg) { width: 18px; height: 18px; }
</style>
