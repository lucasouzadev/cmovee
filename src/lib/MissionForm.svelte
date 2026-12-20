<script lang="ts" module>
  /** O que o formulário já tinha quando o usuário saiu para criar um lugar: volta tudo como estava. */
  export type Keep = { title: string; notes: string; priority: Priority; due: string; useHours: boolean; fromN: number; toN: number; days: number[]; after: string; mustBeThere: boolean; useStart: boolean; start: string };
</script>

<script lang="ts">
  import { m as msg } from '../paraglide/messages.js';
  import type { Mission, PlaceDef, Priority } from './missions';
  import { PRIORITIES, uid } from './missions';
  import GlassSelect from './ui/GlassSelect.svelte';
  import GlassAccordion from './ui/GlassAccordion.svelte';
  import GlassSlider from './ui/GlassSlider.svelte';
  import DateReel from './ui/DateReel.svelte';
  import { dayLabel } from './dayLabel';

  // Só o conteúdo: a folha (título, fechar, botões de baixo) vem de fora. Os botões de baixo enviam este form pelo id "mf".
  type Props = { mission: Mission | null; preset?: string; keep?: Keep; missions: Mission[]; places: PlaceDef[]; onsave: (m: Mission) => void; onaddplace?: (k: Keep) => void };
  let { mission, preset = '', keep, missions, places, onsave, onaddplace }: Props = $props();

  const pad = (n: number) => String(n).padStart(2, '0');
  const toInput = (ms: number) => {
    const d = new Date(ms);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };
  const DAYS = [msg.wd0(), msg.wd1(), msg.wd2(), msg.wd3(), msg.wd4(), msg.wd5(), msg.wd6()];

  // Estado inicial vem da missão (editar) ou de valores padrão (nova). O formulário é recriado a cada abertura,
  // então ler a prop uma vez é o que queremos; editar nunca muda o original até salvar.
  // svelte-ignore state_referenced_locally
  const m = mission;
  // svelte-ignore state_referenced_locally
  const k = keep;
  const hoursC = m?.conditions.find(c => c.kind === 'hours');
  const daysC = m?.conditions.find(c => c.kind === 'weekdays');
  const afterC = m?.conditions.find(c => c.kind === 'after');
  const atC = m?.conditions.find(c => c.kind === 'at');

  let title = $state(k?.title ?? m?.title ?? '');
  let notes = $state(k?.notes ?? m?.notes ?? '');
  // svelte-ignore state_referenced_locally
  let placeId = $state(preset || (m?.placeId ?? ''));
  let due = $state(k?.due ?? toInput(m?.due ?? Math.ceil((Date.now() + 3 * 3.6e6) / 9e5) * 9e5));
  // Missão programada: a hora de começar. Desligado = vale já (como sempre foi).
  const nextHalf = () => Math.ceil((Date.now() + 20 * 6e4) / 18e5) * 18e5;
  let useStart = $state(k?.useStart ?? m?.startAt !== undefined);
  let start = $state(k?.start ?? toInput(m?.startAt ?? nextHalf()));
  let useHours = $state(k?.useHours ?? !!hoursC);
  let fromN = $state(k?.fromN ?? (hoursC?.kind === 'hours' ? hoursC.from : 8)), toN = $state(k?.toN ?? (hoursC?.kind === 'hours' ? hoursC.to : 18));
  const from = $derived(fromN), to = $derived(toN);
  let days = $state<number[]>(k?.days ?? (daysC?.kind === 'weekdays' ? [...daysC.days] : []));
  let after = $state(k?.after ?? (afterC?.kind === 'after' ? afterC.missionId : ''));
  let mustBeThere = $state(k?.mustBeThere ?? !!atC);
  let priority = $state<Priority>(k?.priority ?? m?.priority ?? 2);
  let bad = $state('');
  // Condições ficam fechadas: a maioria das missões não usa. Abrem sozinhas se a missão já tem alguma.
  // svelte-ignore state_referenced_locally
  let more = $state(!!m?.conditions.length || !!k?.useHours || !!k?.days.length || !!k?.after);

  // O essencial é o título e o lugar. Notas, prioridade, prazo e condições ficam em "Mais opções", fechado ao criar; abre ao editar.
  // svelte-ignore state_referenced_locally
  let extra = $state(!!m || !!k);
  const dueText = $derived.by(() => {
    const d = new Date(due); if (!Number.isFinite(d.getTime())) return '';
    return `${dayLabel(d.getTime())}, ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  });
  const startText = $derived.by(() => { const d = new Date(start); return useStart && Number.isFinite(d.getTime()) ? `${msg.starts_at({ when: `${dayLabel(d.getTime())}, ${pad(d.getHours())}:${pad(d.getMinutes())}` })}` : ''; });
  const extraHint = $derived([PRIORITIES.find(x => x.p === priority)?.label, startText, dueText, notes.trim() ? '✎' : ''].filter(Boolean).join(' · '));
  const others = $derived(missions.filter(x => x.id !== m?.id && x.status !== 'done'));
  // Frase do que está valendo, no lugar de um contador: "Libera seg, qua · 8h–18h · depois de “Pagar”".
  const rule = $derived([
    days.length ? days.map(d => DAYS[d]).join(', ') : '',
    useHours ? `${from}h–${to}h` : '',
    after ? msg.rules_after({ title: others.find(o => o.id === after)?.title ?? '?' }) : '',
    mustBeThere && placeId ? msg.rules_at({ name: places.find(p => p.id === placeId)?.name ?? msg.rules_place() }) : '',
  ].filter(Boolean).join(' · '));
  // "Adicionar lugar" é a última opção da lista: escolher não muda o lugar, leva à folha de lugar novo e guarda o que já foi digitado.
  const ADD = '__add__';
  // svelte-ignore state_referenced_locally
  let lastPlace = placeId;
  $effect(() => {
    if (placeId !== ADD) { lastPlace = placeId; return; }
    placeId = lastPlace;
    onaddplace?.({ title, notes, priority, due, useStart, start, useHours, fromN, toN, days: [...days], after, mustBeThere });
  });
  const placeName = (id: string | null) => places.find(p => p.id === id)?.name;
  const toggle = (d: number) => (days = days.includes(d) ? days.filter(x => x !== d) : [...days, d].sort());

  function save() {
    const t = title.trim();
    const when = new Date(due).getTime();
    if (!t) { bad = msg.form_title_err(); return; }
    if (!Number.isFinite(when)) { bad = msg.form_deadline_err(); return; }
    const begin = useStart ? new Date(start).getTime() : undefined;
    if (begin !== undefined && !Number.isFinite(begin)) { bad = msg.form_deadline_err(); return; }
    if (begin !== undefined && begin >= when) { bad = msg.form_start_err(); return; }
    const conditions: Mission['conditions'] = [];
    if (useHours) conditions.push({ kind: 'hours', from, to });
    if (days.length) conditions.push({ kind: 'weekdays', days });
    if (after) conditions.push({ kind: 'after', missionId: after });
    if (mustBeThere && placeId) conditions.push({ kind: 'at', placeId });
    onsave({ ...(m ?? { status: 'open' as const }), id: m?.id ?? uid(), title: t, notes: notes.trim(), placeId: placeId || null, due: when, startAt: begin, conditions, priority, step: m?.step });
  }
</script>

<form id="mf" class="form" novalidate onsubmit={e => { e.preventDefault(); save(); }}>
  <!-- svelte-ignore a11y_autofocus -->
  <input class="title" bind:value={title} autofocus={!m} maxlength="80" placeholder={msg.form_what_ph()} aria-label={msg.form_title_aria()} />
  <!-- Lugar como linha (rótulo à esquerda, valor à direita): mais calmo que um campo empilhado. -->
  <div class="rows">
    <GlassSelect label={msg.place_label()} bind:value={placeId} options={[{ value: '', label: msg.no_place() }, ...places.filter(p => !p.until || p.id === placeId).map(p => ({ value: p.id, label: p.name, color: p.color, sub: p.address })), ...(onaddplace ? [{ value: ADD, label: msg.add_place_opt() }] : [])]} />
  </div>

  <GlassAccordion title={msg.more_options()} hint={extraHint} bind:open={extra}>
    <div class="extra">
      <label class="check sw"><span>{msg.form_start_on()}<small class="hint">{msg.form_start_hint()}</small></span><input class="switch" type="checkbox" role="switch" bind:checked={useStart} /></label>
      {#if useStart}<DateReel bind:value={start} label={msg.form_start_label()} />{/if}
      <DateReel bind:value={due} />
      <textarea bind:value={notes} rows="2" maxlength="300" placeholder={msg.form_notes_ph()} aria-label={msg.form_notes_aria()}></textarea>
      <span class="glabel">{msg.priority()}</span>
      <div class="prio chips" role="radiogroup" aria-label={msg.priority()}>
        {#each PRIORITIES as x}
          <button type="button" class="chip" role="radio" aria-checked={priority === x.p} class:on={priority === x.p} data-p={x.p} onclick={() => (priority = x.p)}>
            {x.label}<small>{x.xp} XP</small>
          </button>
        {/each}
      </div>

      <GlassAccordion title={msg.conditions()} hint={rule ? msg.rules_lead({ rules: rule }) : msg.always_open()} bind:open={more}>
        <div class="conds">
          <label class="check"><input class="cb" type="checkbox" bind:checked={useHours} />{msg.only_between()}</label>
          <GlassSlider bind:lo={fromN} bind:hi={toN} min={0} max={24} label={msg.from_aria()} labelHi={msg.to_aria()} format={h => `${h}h`} disabled={!useHours} />
          <p class="span" aria-hidden="true">{fromN}h – {toN}h</p>
          <div class="days" role="group" aria-label={msg.weekdays_aria()}>
            {#each DAYS as d, i}
              <button type="button" class:on={days.includes(i)} aria-pressed={days.includes(i)} onclick={() => toggle(i)}>{d}</button>
            {/each}
          </div>
          <!-- Encadear só faz sentido com outra missão aberta; sem nenhuma, o seletor nem aparece. -->
          {#if others.length}
            <GlassSelect label={msg.after_label()} bind:value={after} options={[{ value: '', label: msg.any_time() }, ...others.map(o => ({ value: o.id, label: o.title, sub: placeName(o.placeId), color: places.find(p => p.id === o.placeId)?.color }))]} />
          {/if}
          <label class="check sw"><span>{msg.there_only()}{#if !placeId}<small class="hint">{msg.pick_place_above()}</small>{/if}</span><input class="switch" type="checkbox" role="switch" bind:checked={mustBeThere} disabled={!placeId} /></label>
        </div>
      </GlassAccordion>

    </div>
  </GlassAccordion>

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
  input, textarea { width: 100%; font: inherit; font-size: 16px; color: var(--ink); background: var(--field); border: 0; border-radius: 14px; padding: 10px 12px; min-height: 46px; -webkit-user-select: text; user-select: text; }
  input:focus, textarea:focus { outline: 0; }
  textarea { resize: none; }
  label.check.sw { justify-content: space-between; flex-wrap: nowrap; }
  label.check.sw small { display: block; }
  .span { margin: 0; text-align: center; font-size: 13px; color: var(--dim); font-variant-numeric: tabular-nums; }
  .extra { display: flex; flex-direction: column; gap: 8px; padding: 6px 0 4px; }
  .conds { display: flex; flex-direction: column; gap: 10px; padding: 4px 0 8px; }
  .days { display: flex; gap: 6px; }
  .days button { flex: 1; min-height: 40px; border-radius: 20px; background: var(--field); color: var(--dim); font-size: 13px; }
  .days button.on { background: var(--ink); color: var(--surf); }
  .bad { color: var(--bad); font-size: 14px; }
</style>
