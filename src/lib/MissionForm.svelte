<script lang="ts">
  import type { Mission, PlaceDef, Priority } from './missions';
  import { PRIORITIES, uid } from './missions';

  // Só o conteúdo: a folha (título, fechar, botões de baixo) vem de fora. Os botões de baixo enviam este form pelo id "mf".
  type Props = { mission: Mission | null; preset?: string; missions: Mission[]; places: PlaceDef[]; onsave: (m: Mission) => void };
  let { mission, preset = '', missions, places, onsave }: Props = $props();

  const pad = (n: number) => String(n).padStart(2, '0');
  const toInput = (ms: number) => {
    const d = new Date(ms);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };
  const DAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  const HOURS = Array.from({ length: 24 }, (_, i) => i);

  // Estado inicial vem da missão (editar) ou de valores padrão (nova). O formulário é recriado a cada abertura,
  // então ler a prop uma vez é o que queremos; editar nunca muda o original até salvar.
  // svelte-ignore state_referenced_locally
  const m = mission;
  const hoursC = m?.conditions.find(c => c.kind === 'hours');
  const daysC = m?.conditions.find(c => c.kind === 'weekdays');
  const afterC = m?.conditions.find(c => c.kind === 'after');
  const atC = m?.conditions.find(c => c.kind === 'at');

  let title = $state(m?.title ?? '');
  let notes = $state(m?.notes ?? '');
  // svelte-ignore state_referenced_locally
  let placeId = $state(m?.placeId ?? preset);
  let due = $state(toInput(m?.due ?? Math.ceil((Date.now() + 3 * 3.6e6) / 9e5) * 9e5));
  let useHours = $state(!!hoursC);
  let from = $state(hoursC?.kind === 'hours' ? hoursC.from : 8);
  let to = $state(hoursC?.kind === 'hours' ? hoursC.to : 18);
  let days = $state<number[]>(daysC?.kind === 'weekdays' ? [...daysC.days] : []);
  let after = $state(afterC?.kind === 'after' ? afterC.missionId : '');
  let mustBeThere = $state(!!atC);
  let priority = $state<Priority>(m?.priority ?? 2);
  let bad = $state('');
  let inTrail = $state(!!m?.step);
  // Condições ficam fechadas: a maioria das missões não usa. Abrem sozinhas se a missão já tem alguma.
  // svelte-ignore state_referenced_locally
  let more = $state(!!m?.conditions.length);

  const others = $derived(missions.filter(x => x.id !== m?.id && x.status !== 'done'));
  // Frase do que está valendo, no lugar de um contador: "Libera seg, qua · 8h–18h · depois de “Pagar”".
  const rule = $derived([
    days.length ? days.map(d => DAYS[d]).join(', ') : '',
    useHours ? `${from}h–${to}h` : '',
    after ? `depois de “${others.find(o => o.id === after)?.title ?? '?'}”` : '',
    mustBeThere && placeId ? `em ${places.find(p => p.id === placeId)?.name ?? 'o lugar'}` : '',
  ].filter(Boolean).join(' · '));
  const placeName = (id: string | null) => places.find(p => p.id === id)?.name;
  const toggle = (d: number) => (days = days.includes(d) ? days.filter(x => x !== d) : [...days, d].sort());

  function save() {
    const t = title.trim();
    const when = new Date(due).getTime();
    if (!t) { bad = 'Dê um título à missão.'; return; }
    if (!Number.isFinite(when)) { bad = 'Escolha o prazo.'; return; }
    const conditions: Mission['conditions'] = [];
    if (useHours) conditions.push({ kind: 'hours', from, to });
    if (days.length) conditions.push({ kind: 'weekdays', days });
    if (after) conditions.push({ kind: 'after', missionId: after });
    if (mustBeThere && placeId) conditions.push({ kind: 'at', placeId });
    onsave({ ...(m ?? { status: 'open' as const }), id: m?.id ?? uid(), title: t, notes: notes.trim(), placeId: placeId || null, due: when, conditions, priority, step: inTrail ? (m?.step ?? Math.max(0, ...missions.map(x => x.step ?? 0)) + 1) : undefined });
  }
</script>

<form id="mf" class="form" novalidate onsubmit={e => { e.preventDefault(); save(); }}>
  <!-- svelte-ignore a11y_autofocus -->
  <input class="title" bind:value={title} autofocus={!m} maxlength="80" placeholder="O que fazer?" aria-label="Título" />
  <textarea bind:value={notes} rows="2" maxlength="300" placeholder="Notas (opcional)" aria-label="Notas"></textarea>
  <span class="glabel">Prioridade</span>
  <div class="prio chips" role="radiogroup" aria-label="Prioridade">
    {#each PRIORITIES as x}
      <button type="button" class="chip" role="radio" aria-checked={priority === x.p} class:on={priority === x.p} data-p={x.p} onclick={() => (priority = x.p)}>
        {x.label}<small>{x.xp} XP</small>
      </button>
    {/each}
  </div>
  <button type="button" class="chip trail" role="switch" aria-checked={inTrail} class:on={inTrail} onclick={() => (inTrail = !inTrail)}>
    {inTrail ? 'Na trilha de hoje' : 'Adicionar à trilha de hoje'}
  </button>
  <!-- Lugar e prazo como linhas (rótulo à esquerda, valor à direita): mais calmo que dois campos empilhados. -->
  <div class="rows">
    <label class="line">Lugar
      <select bind:value={placeId}>
        <option value="">Sem lugar</option>
        {#each places as p (p.id)}<option value={p.id}>{p.name}</option>{/each}
      </select>
    </label>
    <label class="line">Prazo<input type="datetime-local" bind:value={due} /></label>
  </div>

  <details bind:open={more}>
    <summary><span>Condições<em>{rule ? `Libera ${rule}` : 'Sempre liberada'}</em></span></summary>
    <div class="conds">
      <label class="check"><input type="checkbox" bind:checked={useHours} />Só entre
        <select bind:value={from} disabled={!useHours} aria-label="Hora inicial">{#each HOURS as h}<option value={h}>{h}h</option>{/each}</select> e
        <select bind:value={to} disabled={!useHours} aria-label="Hora final">{#each HOURS as h}<option value={h}>{h}h</option>{/each}</select>
      </label>
      <div class="days" role="group" aria-label="Dias da semana">
        {#each DAYS as d, i}
          <button type="button" class:on={days.includes(i)} aria-pressed={days.includes(i)} onclick={() => toggle(i)}>{d}</button>
        {/each}
      </div>
      <!-- Encadear só faz sentido com outra missão aberta; sem nenhuma, explica em vez de mostrar um seletor vazio. -->
      {#if others.length}
        <label>Só depois de concluir
          <select bind:value={after}>
            <option value="">Qualquer momento</option>
            {#each others as o (o.id)}<option value={o.id}>{o.title}{placeName(o.placeId) ? ` · ${placeName(o.placeId)}` : ''}</option>{/each}
          </select>
        </label>
      {:else}
        <p class="hint">Para encadear (“só depois de…”), crie outra missão primeiro.</p>
      {/if}
      <label class="check"><input type="checkbox" bind:checked={mustBeThere} disabled={!placeId} />Só estando no lugar{#if !placeId}<small class="hint">escolha um lugar acima</small>{/if}</label>
    </div>
  </details>

  {#if bad}<p class="bad" role="alert">{bad}</p>{/if}
</form>

<style>
  .form { display: flex; flex-direction: column; gap: 8px; padding-top: 2px; }
  /* Título e notas sem caixa, como uma nota: o texto é o campo. */
  .form .title { font-size: 24px; font-weight: 700; letter-spacing: -.03em; padding: 4px 0; min-height: 0; background: none; border: 0; border-radius: 0; }
  .form textarea { padding: 2px 0 6px; min-height: 0; background: none; border: 0; border-radius: 0; color: #c8c8c8; font-size: 16px; }
  .form .title::placeholder { color: #4a4a4a; }
  .form textarea::placeholder { color: #5a5a5a; }
  .form .glabel { margin-top: 10px; }
  .chip small { font-size: 12px; opacity: .6; font-variant-numeric: tabular-nums; }
  .chip.on small { opacity: .7; }
  .rows { display: flex; flex-direction: column; margin-top: 10px; border-top: 1px solid var(--line); }
  .line { flex-direction: row !important; align-items: center; justify-content: space-between; gap: 12px !important; min-height: 54px; border-bottom: 1px solid var(--line); font-size: 16px !important; color: var(--ink) !important; }
  .line select, .line input { width: auto !important; max-width: 62%; flex: 0 1 auto; min-height: 36px !important; padding: 6px 12px !important; border-radius: 18px !important; background: var(--fill) !important; text-align: right; font-size: 15px !important; }
  input[type='datetime-local'] { -webkit-appearance: none; appearance: none; display: block; min-width: 0; max-width: 100%; text-align: left; }
  input[type='datetime-local']::-webkit-date-and-time-value { text-align: left; }
  .prio [data-p='1'] { --c: #d0d0d0; } .prio [data-p='2'] { --c: #ffd00d; } .prio [data-p='3'] { --c: #ff6b5a; }
  label { display: flex; flex-direction: column; gap: 6px; font-size: 13px; color: var(--dim); }
  label.check { flex-direction: row; align-items: center; gap: 8px; flex-wrap: wrap; color: var(--ink); font-size: 15px; min-height: 44px; }
  input, textarea, select { width: 100%; font: inherit; font-size: 16px; color: var(--ink); background: var(--field); border: 0; border-radius: 14px; padding: 10px 12px; min-height: 46px; -webkit-user-select: text; user-select: text; }
  input:focus, textarea:focus, select:focus { outline: 0; }
  textarea { resize: none; }
  label.check input { min-height: 0; width: 20px; height: 20px; flex: none; accent-color: var(--home); }
  label.check select { width: auto; min-height: 36px; padding: 4px 8px; }
  details { margin-top: 2px; }
  summary { min-height: 54px; display: flex; align-items: center; gap: 8px; color: var(--ink); font-size: 16px; border-bottom: 1px solid var(--line); cursor: pointer; list-style: none; }
  summary::-webkit-details-marker { display: none; }
  summary::after { content: ''; margin-left: auto; width: 8px; height: 8px; border: solid currentColor; border-width: 0 2px 2px 0; transform: rotate(45deg); transition: transform .2s; }
  details[open] summary::after { transform: rotate(-135deg); }
  summary > span { display: flex; flex-direction: column; gap: 2px; min-width: 0; padding: 8px 0; }
  summary em { font-style: normal; font-size: 13px; color: var(--dim); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .hint { margin: 4px 0; font-size: 13px; color: var(--dim); }
  label.check .hint { margin: 0; flex-basis: 100%; padding-left: 28px; }
  .conds { display: flex; flex-direction: column; gap: 10px; padding: 4px 0 8px; }
  .days { display: flex; gap: 6px; }
  .days button { flex: 1; min-height: 40px; border-radius: 20px; background: var(--field); color: var(--dim); font-size: 13px; }
  .days button.on { background: var(--ink); color: #0f0f0f; }
  .bad { color: #ff7a7a; font-size: 14px; }
  .chip.trail { align-self: flex-start; margin-top: 4px; }
</style>
