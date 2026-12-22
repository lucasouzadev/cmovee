<script lang="ts">
  import EmptyArt from './EmptyArt.svelte';
  import { panel } from './panel';
  import { m as msg } from '../paraglide/messages.js';
  import { locked, missing, trailOf, timeLeft, type Mission, type PlaceDef, type World } from './missions';
  import Icon from './Icon.svelte';
  import GlassButtonGroup from './ui/GlassButtonGroup.svelte';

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
  <span class="glabel">{msg.stops()}<span>{msg.trail_stops({ count: trail.length })}</span></span>
  <ol class="group stops">
    {#each trail as m, i (m.id)}
      {@const d = def(m.placeId)}
      {@const off = locked(m, world)}
      {@const on = m.status === 'active'}
      <li class="stop" class:on style="--c:{d?.color ?? 'var(--none)'}">
        <button class="row" onclick={() => onopen(m)} aria-label={msg.edit_aria({ title: m.title })}>
          <i class:off><b class="n">{i + 1}</b></i>
          <span><b>{m.title}</b><small>{on ? msg.following() : off ? `${msg.trail_missing({ what: missing(m, world).toLowerCase() })} · ` : ''}{d?.until ? msg.only_today() : d?.name ?? msg.no_place()} · {timeLeft(m.due, now)}</small></span>
        </button>
        <span class="mv"><GlassButtonGroup label={msg.trail_move_aria()}>
          <button onclick={() => ontrail(m, 'up')} disabled={i === 0} aria-label={msg.trail_up()}><svg viewBox="0 0 24 24"><path d="M6 15l6-6 6 6" /></svg></button>
          <button onclick={() => ontrail(m, 'down')} disabled={i === trail.length - 1} aria-label={msg.trail_down()}><svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6" /></svg></button>
          <button onclick={() => ontrail(m, 'drop')} aria-label={msg.trail_drop()}><svg viewBox="0 0 24 24"><path d="M7 7l10 10M17 7L7 17" /></svg></button>
        </GlassButtonGroup></span>
        {#if !panel && !off && m.placeId}<button class="go" class:on onclick={() => (on ? onstop(m) : onstart(m))} aria-label={on ? msg.follow_stop_aria() : msg.follow()}><Icon name={on ? 'stop' : 'navigation-arrow'} /></button>{/if}
      </li>
    {/each}
  </ol>
{:else}
  <EmptyArt kind="trail" />
  <p class="intro">{msg.trail_intro()}</p>
{/if}

<span class="glabel">{msg.quick_h()}</span>
<form class="quick" onsubmit={e => { e.preventDefault(); onadd(); }}>
  <input class="field" bind:value={quick.title} placeholder={msg.quick_ph()} maxlength="80" aria-label={msg.quick_h()} />
  <div class="chips" role="radiogroup" aria-label={msg.where_q()}>
    <button type="button" class="chip" role="radio" aria-checked={quick.where === 'here'} disabled={!canHere} onclick={onhere}><Icon name="navigation-arrow" />{msg.here_now()}</button>
    <button type="button" class="chip" role="radio" aria-checked={quick.where === 'map'} onclick={onmap}><Icon name="map-pin" />{quick.where === 'map' ? msg.spot_marked() : msg.mark_map()}</button>
  </div>
  <button class="btn primary" style="--c:var(--home)" disabled={!quick.title.trim() || !quick.where}>{msg.put_trail()}</button>
  <p class="note">{msg.quick_note()}</p>
</form>

{#if loose.length}
  <span class="glabel">{msg.from_missions()}<span>{loose.length}</span></span>
  <div class="group">
    {#each loose as m (m.id)}
      {@const d = def(m.placeId)}
      <button class="row" style="--c:{d?.color ?? 'var(--none)'}" onclick={() => ontrail(m, 'add')} aria-label={msg.put_aria({ title: m.title })}>
        <i><Icon d={d?.icon} /></i>
        <span><b>{m.title}</b><small>{d?.name ?? msg.no_place()} · {timeLeft(m.due, now)}</small></span>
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
  .n { font-size: 15px; font-weight: 700; color: var(--c-ink, var(--c)); }
  .mv { position: absolute; right: 52px; top: 50%; margin-top: -15px; display: flex; }
  .mv :global(.bg) { height: 30px; }
  .mv button { width: 30px; height: 30px; display: grid; place-items: center; color: var(--dim); }
  .mv button:disabled { opacity: .25; }
  .mv svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  .go { position: absolute; right: 8px; top: 50%; width: 38px; height: 38px; margin-top: -19px; display: grid; place-items: center; border-radius: 50%; background: var(--fill2); color: var(--c-ink, var(--c)); }
  .go :global(svg) { width: 20px; height: 20px; }
  .go.on { background: var(--c); color: #0c0c0c; }
  .quick { display: grid; gap: 10px; }
  .quick .chip :global(svg) { width: 16px; height: 16px; }
  .quick .chip:disabled { opacity: .35; }
  .quick .note { margin: 0; }
  .plus { color: var(--dim); }
  .plus :global(svg) { width: 18px; height: 18px; }
</style>
