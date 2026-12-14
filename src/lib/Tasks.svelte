<script lang="ts">
  import { glass } from './glass/action';
  import { locked, missing, trailOf, PRIORITIES, timeLeft, xpFor, type Mission, type PlaceDef, type World } from './missions';
  import Icon from './Icon.svelte';

  // Tarefas: todas as missões num lugar só (a segunda tela da referência), na linguagem do app: linhas planas com o
  // ícone colorido do lugar, grupos com rótulo e fio, a ativa em destaque na cor dela. Tocar na linha edita; o botão redondo segue.
  type Props = {
    missions: Mission[]; places: PlaceDef[]; world: World; now: number;
    onback: () => void; onnew: () => void; onstart: (m: Mission) => void; onstop: (m: Mission) => void; onopen: (m: Mission) => void; ontrail: (m: Mission, op: 'add' | 'drop' | 'up' | 'down') => void;
  };
  let { missions, places, world, now, onback, onnew, onstart, onstop, onopen, ontrail }: Props = $props();

  const def = (id: string | null) => places.find(p => p.id === id);
  const todo = $derived(missions.filter(m => m.status !== 'done').sort((a, b) => Number(b.status === 'active') - Number(a.status === 'active') || b.priority - a.priority || a.due - b.due));
  const trail = $derived(trailOf(missions));
  const ready = $derived(todo.filter(m => !locked(m, world) && !m.step));
  const shut = $derived(todo.filter(m => locked(m, world) && !m.step));
  const startOfDay = $derived(new Date(now).setHours(0, 0, 0, 0));
  const finished = $derived(missions.filter(m => m.status === 'done' && (m.doneAt ?? 0) >= startOfDay).sort((a, b) => b.doneAt! - a.doneAt!));
  const gained = $derived(finished.reduce((a, m) => a + (m.xp ?? 0), 0));
</script>

<div class="tasks">
  <button class="back round" use:glass={{ tint: 0.2 }} onclick={onback} aria-label="Voltar ao perfil">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
  </button>
  <button class="add" onclick={onnew} aria-label="Nova missão">Nova</button>

  <main>
    <p class="headline"><span>Tarefas</span>de hoje</p>

    {#snippet line(m: Mission)}
      {@const d = def(m.placeId)}
      {@const off = locked(m, world)}
      {@const on = m.status === 'active'}
      <div class="item" class:on style="--c:{d?.color ?? 'var(--none)'}">
        <button class="row" onclick={() => onopen(m)} aria-label="Editar {m.title}">
          <i class:off>{#if off}<Icon name="lock-simple" />{:else}<Icon d={d?.icon} />{/if}</i>
          <span><b>{m.title}</b><small>{on ? 'Seguindo · ' : ''}{d?.name ?? 'Sem lugar'} · {#if off}<em class="why">falta {missing(m, world).toLowerCase()}</em>{:else}<em data-p={m.priority}>{PRIORITIES[m.priority - 1].label}</em>{/if}</small></span>
          <span class="end" class:late={m.due < now}>{timeLeft(m.due, now)}</span>
        </button>
        {#if !m.step}<button class="tr" onclick={() => ontrail(m, 'add')} aria-label="Adicionar à trilha de hoje"><Icon name="plus" /></button>{/if}
        {#if !off}<button class="go" class:on onclick={() => (on ? onstop(m) : onstart(m))} aria-label={on ? 'Parar de seguir' : 'Seguir'}><Icon name={on ? 'stop' : 'navigation-arrow'} /></button>{/if}
      </div>
    {/snippet}

    {#if trail.length}
      <span class="glabel">Trilha de hoje<span>{trail.length} {trail.length === 1 ? 'parada' : 'paradas'}</span></span>
      <div class="group trail">
        {#each trail as m, i (m.id)}
          {@const d = def(m.placeId)}
          {@const off = locked(m, world)}
          {@const on = m.status === 'active'}
          <div class="item" class:on style="--c:{d?.color ?? 'var(--none)'}">
            <button class="row" onclick={() => onopen(m)} aria-label="Editar {m.title}">
              <i class:off><b class="n">{i + 1}</b></i>
              <span><b>{m.title}</b><small>{on ? 'Seguindo · ' : off ? `Falta ${missing(m, world).toLowerCase()} · ` : ''}{d?.name ?? 'Sem lugar'} · {timeLeft(m.due, now)}</small></span>
            </button>
            <span class="mv">
              <button onclick={() => ontrail(m, 'up')} disabled={i === 0} aria-label="Subir na trilha"><svg viewBox="0 0 24 24"><path d="M6 15l6-6 6 6" /></svg></button>
              <button onclick={() => ontrail(m, 'down')} disabled={i === trail.length - 1} aria-label="Descer na trilha"><svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6" /></svg></button>
              <button onclick={() => ontrail(m, 'drop')} aria-label="Tirar da trilha"><svg viewBox="0 0 24 24"><path d="M7 7l10 10M17 7L7 17" /></svg></button>
            </span>
            {#if !off}<button class="go" class:on onclick={() => (on ? onstop(m) : onstart(m))} aria-label={on ? 'Parar de seguir' : 'Seguir'}><Icon name={on ? 'stop' : 'navigation-arrow'} /></button>{/if}
          </div>
        {/each}
      </div>
    {/if}

    {#if ready.length}{#if trail.length}<span class="glabel">Outras<span>{ready.length}</span></span>{/if}<div class="group">{#each ready as m (m.id)}{@render line(m)}{/each}</div>{/if}
    {#if !todo.length}<p class="empty">Nada pendente. Crie uma missão e ela aparece aqui.</p>{/if}

    {#if shut.length}
      <span class="glabel">Esperando condição<span>{shut.length}</span></span>
      <div class="group">{#each shut as m (m.id)}{@render line(m)}{/each}</div>
    {/if}

    {#if finished.length}
      <span class="glabel">Concluídas hoje<span>+{gained} XP</span></span>
      <div class="group">
        {#each finished as m (m.id)}
          {@const d = def(m.placeId)}
          <div class="row done" style="--c:{d?.color ?? 'var(--none)'}">
            <i><Icon d={d?.icon} /></i>
            <span><b>{m.title}</b><small>{d?.name ?? 'Sem lugar'}</small></span>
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
  .glabel > :global(span) { color: #5f5f5f; font-weight: 400; }

  /* A linha segue o padrão das missões da folha; o botão redondo (seguir) fica à direita. */
  .item { position: relative; border-radius: 14px; }
  .item.on { background: color-mix(in srgb, var(--c) 14%, transparent); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--c) 45%, transparent); }
  .item .row { padding-right: 58px; }
  .item .row .end { font-size: 13px; }
  .row i.off { opacity: .45; }
  .row small em { font-style: normal; } small em[data-p='3'] { color: #ff7a7a; } small em[data-p='2'] { color: #e8c24a; }
  .end.late { color: #ff7a6b; }
  .go { position: absolute; right: 8px; top: 50%; width: 38px; height: 38px; margin-top: -19px; display: grid; place-items: center; border-radius: 50%; background: var(--fill2); color: var(--c); }
  .go :global(svg) { width: 20px; height: 20px; }
  .go.on { background: var(--c); color: #0c0c0c; }
  /* Entrar na trilha: pequeno e calado, ao lado do botão de seguir. */
  .tr { position: absolute; right: 54px; top: 50%; width: 30px; height: 30px; margin-top: -15px; display: grid; place-items: center; border-radius: 50%; color: #8a8a8a; }
  .tr :global(svg) { width: 18px; height: 18px; }
  .item:has(.tr) .row { padding-right: 92px; }
  .n { font-size: 15px; font-weight: 700; color: var(--c); }
  .trail .item .row { padding-right: 154px; }
  .mv { position: absolute; right: 52px; top: 50%; margin-top: -15px; display: flex; gap: 0; }
  .mv button { width: 30px; height: 30px; display: grid; place-items: center; color: #8a8a8a; }
  .mv button:disabled { opacity: .25; }
  .mv svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  .go:active { transform: scale(.94); }
  .row.done { opacity: .6; }
  .empty { padding: 6px 0; color: var(--dim); font-size: 15px; }
  .why { color: #9a9a9a; }
</style>
