<script lang="ts">
  import EmptyArt from './EmptyArt.svelte';
  import { panel } from './panel';
  import { m as msg } from '../paraglide/messages.js';
  import { glass } from './glass/action';
  import { locked, missing, trailOf, PRIORITIES, timeLeft, xpFor, type Mission, type PlaceDef, type World } from './missions';
  import Icon from './Icon.svelte';
  import { highlight } from './ui/highlight';

  // Tarefas: todas as missões num lugar só (a segunda tela da referência), na linguagem do app: linhas planas com o
  // ícone colorido do lugar, grupos com rótulo e fio, a ativa em destaque na cor dela. Tocar na linha edita; o botão redondo segue.
  type Props = {
    missions: Mission[]; places: PlaceDef[]; world: World; now: number;
    onback: () => void; onnew: () => void; onstart: (m: Mission) => void; onstop: (m: Mission) => void; onopen: (m: Mission) => void; ontrail: () => void;
  };
  let { missions, places, world, now, onback, onnew, onstart, onstop, onopen, ontrail }: Props = $props();

  const def = (id: string | null) => places.find(p => p.id === id);
  const todo = $derived(missions.filter(m => m.status !== 'done').sort((a, b) => Number(b.status === 'active') - Number(a.status === 'active') || b.priority - a.priority || a.due - b.due));
  const trail = $derived(trailOf(missions));
  const ready = $derived(todo.filter(m => !locked(m, world)));
  const shut = $derived(todo.filter(m => locked(m, world)));
  const startOfDay = $derived(new Date(now).setHours(0, 0, 0, 0));
  const finished = $derived(missions.filter(m => m.status === 'done' && (m.doneAt ?? 0) >= startOfDay).sort((a, b) => b.doneAt! - a.doneAt!));
  const gained = $derived(finished.reduce((a, m) => a + (m.xp ?? 0), 0));
</script>

<div class="tasks">
  <button class="back round" use:glass={{ tint: 0.2 }} onclick={onback} aria-label={msg.tasks_back()}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
  </button>
  <button class="add" onclick={onnew} aria-label={msg.head_new()}>{msg.add_new_f()}</button>

  <main>
    <p class="headline"><span>{msg.tasks_h1()}</span>{msg.tasks_h2()}</p>

    {#snippet line(m: Mission)}
      {@const d = def(m.placeId)}
      {@const off = locked(m, world)}
      {@const on = m.status === 'active'}
      <div class="item" class:on style="--c:{d?.color ?? 'var(--none)'}">
        <button class="row" onclick={() => onopen(m)} aria-label={msg.edit_aria({ title: m.title })}>
          <i class:off>{#if off}<Icon name="lock-simple" />{:else if m.step}<b class="n">{trail.indexOf(m) + 1}</b>{:else}<Icon d={d?.icon} />{/if}</i>
          <span><b>{m.title}</b><small>{on ? msg.following() : ''}{d?.name ?? msg.no_place()} · {#if off}<em class="why">{msg.why_missing({ what: missing(m, world).toLowerCase() })}</em>{:else}<em data-p={m.priority}>{PRIORITIES[m.priority - 1].label}</em>{/if}</small></span>
          <span class="end" class:late={m.due < now}>{timeLeft(m.due, now)}</span>
        </button>
        {#if !panel && !off && m.placeId}<button class="go" class:on onclick={() => (on ? onstop(m) : onstart(m))} aria-label={on ? msg.follow_stop_aria() : msg.follow()}><Icon name={on ? 'stop' : 'navigation-arrow'} /></button>{/if}
      </div>
    {/snippet}

    <!-- A trilha tem folha própria; aqui só o atalho (as paradas aparecem nas listas com o número delas). -->
    <button class="row trail-link" onclick={ontrail}>
      <i><Icon name="footprints" /></i>
      <span><b>{msg.head_trail()}</b><small>{trail.length ? msg.trail_in_order({ count: trail.length }) : msg.trail_plan()}</small></span>
      <span class="end"><span class="chev"></span></span>
    </button>

    {#if ready.length}<span class="glabel">{msg.pending()}<span>{ready.length}</span></span><div class="group" use:highlight={{ item: '.row' }}>{#each ready as m (m.id)}{@render line(m)}{/each}</div>{/if}
    {#if !todo.length}<EmptyArt kind="tasks" /><p class="empty">{msg.tasks_empty()}</p>{/if}

    {#if shut.length}
      <span class="glabel">{msg.waiting_cond()}<span>{shut.length}</span></span>
      <div class="group" use:highlight={{ item: '.row' }}>{#each shut as m (m.id)}{@render line(m)}{/each}</div>
    {/if}

    {#if finished.length}
      <span class="glabel">{msg.done_today()}<span>+{gained} XP</span></span>
      <div class="group" use:highlight={{ item: '.row' }}>
        {#each finished as m (m.id)}
          {@const d = def(m.placeId)}
          <div class="row done" style="--c:{d?.color ?? 'var(--none)'}">
            <i><Icon d={d?.icon} /></i>
            <span><b>{m.title}</b><small>{d?.name ?? msg.no_place()}</small></span>
            <span class="end">+{m.xp ?? xpFor(m, m.doneAt!)} XP</span>
          </div>
        {/each}
      </div>
    {/if}
  </main>
</div>

<style>
  .tasks { position: fixed; inset: 0; z-index: 1; overflow-y: auto; background: var(--bg); -webkit-overflow-scrolling: touch; }
  .back { position: fixed; z-index: 2; top: calc(12px + env(safe-area-inset-top)); left: calc(14px + env(safe-area-inset-left)); }
  .back svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  /* Destaque: a ação principal da tela (igual ao "Nova" das folhas). */
  .add { position: fixed; z-index: 2; top: calc(18px + env(safe-area-inset-top)); right: calc(18px + env(safe-area-inset-right)); height: 36px; padding: 0 14px 0 11px; display: flex; align-items: center; gap: 5px;
    border-radius: 18px; background: var(--home); color: #0c0c0c; font-size: 14px; font-weight: 600; }
  .add::before { content: '+'; font-size: 18px; font-weight: 500; line-height: 1; margin-top: -2px; }
  .add:active { transform: scale(.96); }
  main { --side: clamp(24px, 5vw, 40px); max-width: 34rem; margin: 0 auto; padding: calc(84px + env(safe-area-inset-top)) max(var(--side), env(safe-area-inset-right)) calc(48px + env(safe-area-inset-bottom)) max(var(--side), env(safe-area-inset-left)); }
  .headline { margin: 0 0 22px; }
  main :global(.glabel) { margin-top: 30px; }
  .glabel > :global(span) { color: var(--faint); font-weight: 400; }

  /* A linha segue o padrão das missões da folha; o botão redondo (seguir) fica à direita. */
  .item { position: relative; border-radius: 14px; }
  .item.on { background: color-mix(in srgb, var(--c) 14%, transparent); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--c) 45%, transparent); }
  .item .row { padding-right: 58px; }
  .item .row .end { font-size: 13px; }
  .row i.off { opacity: .45; }
  .row small em { font-style: normal; } small em[data-p='3'] { color: var(--bad); } small em[data-p='2'] { color: var(--prio-mid); }
  .end.late { color: var(--bad); }
  .go { position: absolute; right: 8px; top: 50%; width: 38px; height: 38px; margin-top: -19px; display: grid; place-items: center; border-radius: 50%; background: var(--fill2); color: var(--c-ink, var(--c)); }
  .go :global(svg) { width: 20px; height: 20px; }
  .go.on { background: var(--c); color: #0c0c0c; }
  .n { font-size: 15px; font-weight: 700; color: var(--c-ink, var(--c)); }
  .trail-link { margin: 0 -10px; color: var(--home-ink); }
  .trail-link b { color: var(--ink); }
  .go:active { transform: scale(.94); }
  .row.done { opacity: .75; }
  .empty { text-align: center; padding: 6px 0; color: var(--dim); font-size: 15px; }
  .why { color: var(--dim); }
</style>
