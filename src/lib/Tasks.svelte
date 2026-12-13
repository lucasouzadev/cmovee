<script lang="ts">
  import { glass } from './glass/action';
  import { locked, PRIORITIES, timeLeft, xpFor, type Mission, type PlaceDef, type World } from './missions';
  import Icon from './Icon.svelte';
  import Sticker from './Sticker.svelte';
  import { stickerOf } from './stickers';

  // Tarefas: todas as missões num lugar só, como a lista de "tarefas de hoje" da referência.
  // Cartão = sticker do lugar, título, prazo e um botão quadrado com a ação principal (seguir). Tocar no cartão edita.
  type Props = {
    missions: Mission[]; places: PlaceDef[]; world: World; now: number;
    onback: () => void; onnew: () => void; onstart: (m: Mission) => void; onstop: (m: Mission) => void; onopen: (m: Mission) => void;
  };
  let { missions, places, world, now, onback, onnew, onstart, onstop, onopen }: Props = $props();

  const def = (id: string | null) => places.find(p => p.id === id);
  const todo = $derived(missions.filter(m => m.status !== 'done').sort((a, b) => Number(b.status === 'active') - Number(a.status === 'active') || b.priority - a.priority || a.due - b.due));
  const ready = $derived(todo.filter(m => !locked(m, world)));
  const shut = $derived(todo.filter(m => locked(m, world)));
  const startOfDay = $derived(new Date(now).setHours(0, 0, 0, 0));
  const finished = $derived(missions.filter(m => m.status === 'done' && (m.doneAt ?? 0) >= startOfDay).sort((a, b) => b.doneAt! - a.doneAt!));
  const gained = $derived(finished.reduce((a, m) => a + (m.xp ?? 0), 0));
</script>

<div class="tasks">
  <header>
    <button class="round" use:glass={{ tint: 0.2 }} onclick={onback} aria-label="Voltar ao perfil">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
    </button>
    <h1>Tarefas de hoje</h1>
    <button class="new" onclick={onnew} aria-label="Nova missão">Nova</button>
  </header>

  <main>
    {#snippet card(m: Mission)}
      {@const d = def(m.placeId)}
      {@const off = locked(m, world)}
      {@const on = m.status === 'active'}
      <div class="card" class:on class:off style="--c:{d?.color ?? 'var(--none)'}">
        <button class="body" onclick={() => onopen(m)} aria-label="Editar {m.title}">
          <Sticker name={stickerOf(d?.iconName)} size={52} gray={off} />
          <span>
            <b>{m.title}</b>
            <small>{d?.name ?? 'Sem lugar'} · <em class:late={m.due < now}>{timeLeft(m.due, now)}</em> · {PRIORITIES[m.priority - 1].label}</small>
          </span>
        </button>
        {#if off}
          <span class="act lock" title="Ainda não liberada"><Icon name="lock-simple" /></span>
        {:else}
          <button class="act" onclick={() => (on ? onstop(m) : onstart(m))} aria-label={on ? 'Parar de seguir' : 'Seguir'}><Icon name={on ? 'stop' : 'navigation-arrow'} /></button>
        {/if}
      </div>
    {/snippet}

    {#each ready as m (m.id)}{@render card(m)}{/each}
    {#if !todo.length}
      <div class="empty"><Sticker name="sparkles" size={72} /><p>Nada pendente.</p><small>Crie uma missão e ela aparece aqui.</small></div>
    {/if}

    {#if shut.length}
      <span class="glabel">Esperando condição<span>{shut.length}</span></span>
      {#each shut as m (m.id)}{@render card(m)}{/each}
    {/if}

    {#if finished.length}
      <span class="glabel">Concluídas hoje<span>+{gained} XP</span></span>
      {#each finished as m (m.id)}
        {@const d = def(m.placeId)}
        <div class="card done" style="--c:{d?.color ?? 'var(--none)'}">
          <div class="body"><Sticker name={stickerOf(d?.iconName)} size={52} /><span><b>{m.title}</b><small>{d?.name ?? 'Sem lugar'} · +{m.xp ?? xpFor(m, m.doneAt!)} XP</small></span></div>
          <span class="act ok"><Icon name="check" /></span>
        </div>
      {/each}
    {/if}
  </main>
</div>

<style>
  .tasks { position: fixed; inset: 0; z-index: 1; overflow-y: auto; background: var(--bg); -webkit-overflow-scrolling: touch; }
  header { position: sticky; top: 0; z-index: 2; display: grid; grid-template-columns: 48px 1fr auto; align-items: center; gap: 12px;
    padding: calc(12px + env(safe-area-inset-top)) max(14px, env(safe-area-inset-right)) 12px max(14px, env(safe-area-inset-left));
    background: linear-gradient(var(--bg) 70%, transparent); }
  header svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  h1 { margin: 0; text-align: center; font-size: 17px; font-weight: 600; letter-spacing: -.01em; }
  /* Destaque: a ação principal da tela. */
  .new { height: 40px; padding: 0 16px; border-radius: 20px; background: var(--home); color: #0c0c0c; font-size: 15px; font-weight: 600; box-shadow: 0 0 18px color-mix(in srgb, var(--home) 35%, transparent); }
  .new:active { transform: scale(.96); }
  main { max-width: 34rem; margin: 0 auto; padding: 6px max(16px, env(safe-area-inset-right)) calc(40px + env(safe-area-inset-bottom)) max(16px, env(safe-area-inset-left)); }
  main :global(.glabel) { margin-top: 28px; }
  .glabel > :global(span) { color: #5f5f5f; font-weight: 400; }

  .card { display: flex; align-items: center; gap: 6px; margin-top: 10px; padding: 8px 8px 8px 8px; border-radius: 22px; background: #181818; box-shadow: inset 0 0 0 1px var(--line); }
  .card.on { background: linear-gradient(135deg, color-mix(in srgb, var(--c) 55%, #101010), color-mix(in srgb, var(--c) 28%, #101010)); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--c) 60%, transparent); }
  .card.off { opacity: .7; }
  .card.done { background: #131313; }
  .card.done .body span { opacity: .6; }
  .body { flex: 1; min-width: 0; display: flex; align-items: center; gap: 12px; padding: 4px 6px 4px 6px; text-align: left; border-radius: 16px; }
  .body span { min-width: 0; }
  .body b { display: block; font-size: 16px; font-weight: 600; letter-spacing: -.01em; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  .body small { display: block; margin-top: 2px; font-size: 13px; color: var(--dim); line-height: 1.3; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  .card.on small { color: #ffffffb0; }
  em { font-style: normal; } em.late { color: #ff7a6b; }
  .act { flex: none; width: 52px; height: 52px; display: grid; place-items: center; border-radius: 16px; background: #ffffff1c; color: #fff; }
  .act :global(svg) { width: 24px; height: 24px; }
  button.act:active { transform: scale(.94); }
  .card.on .act { background: #ffffff30; }
  .act.lock { color: #6a6a6a; background: transparent; }
  .act.ok { background: transparent; color: var(--home); }
  .empty { display: grid; justify-items: center; gap: 4px; padding: 64px 0; color: var(--dim); }
  .empty p { margin: 8px 0 0; color: var(--ink); font-weight: 600; }
  .empty small { font-size: 13px; }
</style>
