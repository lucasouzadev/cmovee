<script lang="ts">
  import { m as msg } from '../paraglide/messages.js';
  import type { Mission, PlaceDef, Priority } from './missions';
  import { PRIORITIES, uid } from './missions';
  import GlassSelect from './ui/GlassSelect.svelte';
  import DateReel from './ui/DateReel.svelte';

  // Só o conteúdo: a folha (título, fechar, botões de baixo) vem de fora. Os botões de baixo enviam este form pelo id "mf".
  type Props = { mission: Mission | null; preset?: string; missions: Mission[]; places: PlaceDef[]; onsave: (m: Mission) => void };
  let { mission, preset = '', missions, places, onsave }: Props = $props();

  const pad = (n: number) => String(n).padStart(2, '0');
  const toInput = (ms: number) => {
    const d = new Date(ms);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };
  const DAYS = [msg.wd0(), msg.wd1(), msg.wd2(), msg.wd3(), msg.wd4(), msg.wd5(), msg.wd6()];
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
  // Condições ficam fechadas: a maioria das missões não usa. Abrem sozinhas se a missão já tem alguma.
  // svelte-ignore state_referenced_locally
  let more = $state(!!m?.conditions.length);

  const others = $derived(missions.filter(x => x.id !== m?.id && x.status !== 'done'));
  // Frase do que está valendo, no lugar de um contador: "Libera seg, qua · 8h–18h · depois de “Pagar”".
  const rule = $derived([
    days.length ? days.map(d => DAYS[d]).join(', ') : '',
    useHours ? `${from}h–${to}h` : '',
    after ? msg.rules_after({ title: others.find(o => o.id === after)?.title ?? '?' }) : '',
    mustBeThere && placeId ? msg.rules_at({ name: places.find(p => p.id === placeId)?.name ?? msg.rules_place() }) : '',
  ].filter(Boolean).join(' · '));
  const placeName = (id: string | null) => places.find(p => p.id === id)?.name;
  const toggle = (d: number) => (days = days.includes(d) ? days.filter(x => x !== d) : [...days, d].sort());

  function save() {
    const t = title.trim();
    const when = new Date(due).getTime();
    if (!t) { bad = msg.form_title_err(); return; }
    if (!Number.isFinite(when)) { bad = msg.form_deadline_err(); return; }
    const conditions: Mission['conditions'] = [];
    if (useHours) conditions.push({ kind: 'hours', from, to });
    if (days.length) conditions.push({ kind: 'weekdays', days });
    if (after) conditions.push({ kind: 'after', missionId: after });
    if (mustBeThere && placeId) conditions.push({ kind: 'at', placeId });
    onsave({ ...(m ?? { status: 'open' as const }), id: m?.id ?? uid(), title: t, notes: notes.trim(), placeId: placeId || null, due: when, conditions, priority, step: m?.step });
  }
</script>

<form id="mf" class="form" novalidate onsubmit={e => { e.preventDefault(); save(); }}>
  <!-- svelte-ignore a11y_autofocus -->
  <input class="title" bind:value={title} autofocus={!m} maxlength="80" placeholder={msg.form_what_ph()} aria-label={msg.form_title_aria()} />
  <textarea bind:value={notes} rows="2" maxlength="300" placeholder={msg.form_notes_ph()} aria-label={msg.form_notes_aria()}></textarea>
  <span class="glabel">{msg.priority()}</span>
  <div class="prio chips" role="radiogroup" aria-label={msg.priority()}>
    {#each PRIORITIES as x}
      <button type="button" class="chip" role="radio" aria-checked={priority === x.p} class:on={priority === x.p} data-p={x.p} onclick={() => (priority = x.p)}>
        {x.label}<small>{x.xp} XP</small>
      </button>
    {/each}
  </div>
  <!-- Lugar e prazo como linhas (rótulo à esquerda, valor à direita): mais calmo que dois campos empilhados. -->
  <div class="rows">
    <GlassSelect label={msg.place_label()} bind:value={placeId} options={[{ value: '', label: msg.no_place() }, ...places.filter(p => !p.until || p.id === placeId).map(p => ({ value: p.id, label: p.name, color: p.color, sub: p.address }))]} />
    <DateReel bind:value={due} />
  </div>

  <details bind:open={more}>
    <summary><span>{msg.conditions()}<em>{rule ? msg.rules_lead({ rules: rule }) : msg.always_open()}</em></span></summary>
    <div class="conds">
      <label class="check"><input class="cb" type="checkbox" bind:checked={useHours} />{msg.only_between()}
        <select bind:value={from} disabled={!useHours} aria-label={msg.from_aria()}>{#each HOURS as h}<option value={h}>{h}h</option>{/each}</select> {msg.and()}
        <select bind:value={to} disabled={!useHours} aria-label={msg.to_aria()}>{#each HOURS as h}<option value={h}>{h}h</option>{/each}</select>
      </label>
      <div class="days" role="group" aria-label={msg.weekdays_aria()}>
        {#each DAYS as d, i}
          <button type="button" class:on={days.includes(i)} aria-pressed={days.includes(i)} onclick={() => toggle(i)}>{d}</button>
        {/each}
      </div>
      <!-- Encadear só faz sentido com outra missão aberta; sem nenhuma, explica em vez de mostrar um seletor vazio. -->
      {#if others.length}
        <GlassSelect label={msg.after_label()} bind:value={after} options={[{ value: '', label: msg.any_time() }, ...others.map(o => ({ value: o.id, label: o.title, sub: placeName(o.placeId), color: places.find(p => p.id === o.placeId)?.color }))]} />
      {:else}
        <p class="hint">{msg.chain_hint()}</p>
      {/if}
      <label class="check sw"><span>{msg.there_only()}{#if !placeId}<small class="hint">{msg.pick_place_above()}</small>{/if}</span><input class="switch" type="checkbox" role="switch" bind:checked={mustBeThere} disabled={!placeId} /></label>
    </div>
  </details>

  {#if bad}<p class="bad" role="alert">{bad}</p>{/if}
</form>

<style>
  .form { display: flex; flex-direction: column; gap: 8px; padding-top: 2px; }
  /* Título e notas sem caixa, como uma nota: o texto é o campo. */
  .form .title { font-size: 24px; font-weight: 700; letter-spacing: -.03em; padding: 4px 0; min-height: 0; background: none; border: 0; border-radius: 0; }
  .form textarea { padding: 2px 0 6px; min-height: 0; background: none; border: 0; border-radius: 0; color: var(--ink2); font-size: 16px; }
  .form .title::placeholder { color: var(--faint); }
  .form textarea::placeholder { color: var(--faint); }
  .form .glabel { margin-top: 10px; }
  .chip small { font-size: 12px; opacity: .6; font-variant-numeric: tabular-nums; }
  .chip.on small { opacity: .7; }
  .rows { display: flex; flex-direction: column; margin-top: 10px; border-top: 1px solid var(--line); }
  .prio { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
  .prio .chip { flex-direction: column; gap: 0; justify-content: center; min-height: 54px; padding: 6px 8px; border-radius: 18px; }
  .prio .chip.on { box-shadow: 0 0 0 2px rgb(var(--w) / .16); }
  .prio [data-p='1'] { --c: #7cc7b0; } .prio [data-p='2'] { --c: #ffd00d; } .prio [data-p='3'] { --c: #ff6b5a; }
  label { display: flex; flex-direction: column; gap: 6px; font-size: 13px; color: var(--dim); }
  label.check { flex-direction: row; align-items: center; gap: 8px; flex-wrap: wrap; color: var(--ink); font-size: 15px; min-height: 44px; }
  input, textarea, select { width: 100%; font: inherit; font-size: 16px; color: var(--ink); background: var(--field); border: 0; border-radius: 14px; padding: 10px 12px; min-height: 46px; -webkit-user-select: text; user-select: text; }
  input:focus, textarea:focus, select:focus { outline: 0; }
  textarea { resize: none; }
  label.check.sw { justify-content: space-between; flex-wrap: nowrap; }
  label.check.sw small { display: block; }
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
</style>
