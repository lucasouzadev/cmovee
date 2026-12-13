<script lang="ts">
  import { glass } from './glass/action';
    import { journal } from './profile';
  import { validEmail } from './reminders';
  import { askConfirmation } from './remindersSync';
  import { badges, ledger, levelOf, streak, titleOf, week, done } from './game';
  import Icon from './Icon.svelte';
  import Sticker from './Sticker.svelte';
  import { stickerOf } from './stickers';
  import type { Mission, PlaceDef } from './missions';

  // Perfil, como a referência: capa com a cor do seu lugar favorito, foto grande com anel de nível e um sticker,
  // nome, selos, três números, cartão de nível (com as tarefas novas), prateleira de conquistas e abas (diário, semana, ajustes).
  type Props = {
    missions: Mission[]; places: PlaceDef[]; now: number; name: string; avatar: string; email: string; confirmed: boolean; onemail: (v: string) => void; onintro: () => void;
    onname: (v: string) => void; onavatar: (v: string) => void; oncompass: () => void; ontasks: () => void;
  };
  let { missions, places, now, name, avatar, email, confirmed, onemail, onintro, onname, onavatar, oncompass, ontasks }: Props = $props();

  let more = $state(false);
  let tab = $state<'diario' | 'semana' | 'ajustes'>('diario');
  const todo = $derived(missions.filter(m => m.status !== 'done'));
  // Lugares das tarefas pendentes (sem repetir) viram os mini-stickers do cartão de nível.
  const minis = $derived([...new Set(todo.map(m => places.find(p => p.id === m.placeId)?.iconName ?? ''))].slice(0, 4));
  // Cor da capa: a do lugar onde mais missões foram concluídas; sem histórico, o amarelo do app.
  const cover = $derived.by(() => {
    const n = new Map<string, number>();
    for (const m of missions) if (m.status === 'done' && m.placeId) n.set(m.placeId, (n.get(m.placeId) ?? 0) + 1);
    const top = [...n].sort((a, b) => b[1] - a[1])[0]?.[0];
    return places.find(p => p.id === top)?.color ?? '#ffd00d';
  });
  // Confirmação do e-mail: só depois de abrir o link enviado é que os lembretes ficam ativos.
  let ask = $state<'' | 'sending' | 'sent' | 'error'>('');
  async function confirm() { ask = 'sending'; ask = (await askConfirmation(email)) ? 'sent' : 'error'; }
  $effect(() => { void email; ask = ''; });   // mudou o endereço: o aviso de "enviado" já não vale
  const book = $derived(ledger(missions, now));
  const xp = $derived(book.total);
  const lv = $derived(levelOf(xp));
  const title = $derived(titleOf(lv.level));
  const st = $derived(streak(missions, now));
  const wk = $derived(week(missions, now));
  const wkTotal = $derived(wk.reduce((a, b) => a + b, 0));
  const peak = $derived(Math.max(1, ...wk));
  const list = $derived(badges(missions, places, now).sort((a, b) => Number(b.got) - Number(a.got)));
  const got = $derived(list.filter(b => b.got).length);
  const count = $derived(done(missions).length);
  const days = $derived(journal(missions, places, now, more ? 500 : 12));
  // Iniciais só de letras ("67" não vira "6"); sem letra, ícone.
  const initials = $derived(name.match(/\p{L}+/gu)?.slice(0, 2).map(w => w[0].toUpperCase()).join('') ?? '');
  const DOW = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
  const dow = (i: number) => DOW[new Date(now - (6 - i) * 864e5).getDay()];
  const RING = 2 * Math.PI * 47;

  function pick(e: Event) {
    const file = (e.currentTarget as HTMLInputElement).files?.[0];
    if (!file) return;
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas'), s = Math.min(img.width, img.height);
      c.width = c.height = 256;
      c.getContext('2d')!.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 256, 256);
      onavatar(c.toDataURL('image/jpeg', 0.85));
      URL.revokeObjectURL(img.src);
    };
    img.src = URL.createObjectURL(file);
  }
</script>

<div class="profile">
  <button class="back round" use:glass={{ tint: 0.2 }} onclick={oncompass} aria-label="Voltar para a bússola">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
  </button>
  <div class="cover" style="--cv:{cover}" aria-hidden="true"></div>

  <main>
    <header>
      <label class="avatar" aria-label="Trocar foto">
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <circle cx="50" cy="50" r="47" class="track" />
          <circle cx="50" cy="50" r="47" class="fill" style="stroke-dasharray:{RING};stroke-dashoffset:{RING * (1 - lv.progress)}" />
        </svg>
        {#if avatar}<img src={avatar} alt="" />{:else if initials}<span>{initials}</span>{:else}<span class="anon"><Icon name="footprints" /></span>{/if}
        <input type="file" accept="image/*" onchange={pick} />
        <em class="stk"><Sticker name={st.current > 0 ? 'fire' : 'compass'} size={52} /></em>
      </label>
      <input class="name" value={name} oninput={e => onname(e.currentTarget.value)} placeholder="Seu nome" maxlength="40" aria-label="Seu nome" />
      <div class="tags"><span>{title}</span><span>{st.current > 0 ? `${st.current} ${st.current === 1 ? 'dia seguido' : 'dias seguidos'}` : 'Começando'}</span></div>
    </header>

    <section class="nums" aria-label="Números">
      <div><b>{count}</b><small>missões</small></div>
      <div><b>{xp}</b><small>XP total</small></div>
      <div><b>{st.best}</b><small>recorde (dias)</small></div>
    </section>

    <!-- Nível: título, barra e a porta para as tarefas. -->
    <section class="level" aria-label="Nível">
      <div class="lt"><b>Nível {lv.level} · {title}</b><small>{lv.into} / {lv.need} XP</small></div>
      <div class="bar"><i style="width:{lv.progress * 100}%"></i></div>
      <!-- Prazo vencido tira metade da base da missão, uma vez; nunca abaixo do começo do nível. -->
      {#if book.lost}<p class="lost">−{book.lost} XP por prazos vencidos</p>{/if}
      <button class="tasklink" onclick={ontasks}>
        <span>{todo.length ? `${todo.length} ${todo.length === 1 ? 'tarefa' : 'tarefas'}` : 'Sem tarefas'}</span>
        <span class="minis">{#each minis as m, i (i)}<i style="z-index:{4 - i}"><Sticker name={stickerOf(m)} size={30} /></i>{/each}</span>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
      </button>
    </section>

    <span class="glabel"><span class="ttl"><Sticker name="trophy" size={22} />Conquistas</span><span>{got} de {list.length}</span></span>
    <div class="shelf" role="list">
      {#each list as b (b.id)}
        <div class="badge" class:got={b.got} role="listitem" title={b.hint}>
          <Sticker name={stickerOf(b.icon)} size={64} gray={!b.got} />
          <b>{b.name}</b>
          <small>{b.got ? 'Conquistada' : b.hint}</small>
        </div>
      {/each}
    </div>

    <div class="tabs" role="tablist" aria-label="Seções do perfil">
      {#each [['diario', 'Diário'], ['semana', 'Semana'], ['ajustes', 'Ajustes']] as [id, label]}
        <button role="tab" aria-selected={tab === id} class:on={tab === id} onclick={() => (tab = id as typeof tab)}>{label}</button>
      {/each}
    </div>

    {#if tab === 'diario'}
      {#each days as d, i (d.label)}
        <span class="glabel">{d.label}{#if i === 0 && st.best > 1}<span>recorde de {st.best} dias</span>{/if}</span>
        <div class="log">
          {#each d.items as it (it.id)}
            <div class="row"><time>{it.time}</time><span><b>{it.title}</b>{#if it.place}<small>{it.place}</small>{/if}</span><span class="end"></span></div>
          {/each}
        </div>
      {:else}
        <p class="empty">Cada missão concluída entra aqui, com a hora e o lugar.</p>
      {/each}
      {#if !more && count > 12}<button class="btn more" onclick={() => (more = true)}>Ver tudo ({count})</button>{/if}
    {:else if tab === 'semana'}
      <span class="glabel">Esta semana<span>{wkTotal} XP</span></span>
      <section class="week" aria-label="XP da semana">
        {#each wk as v, i}
          <div class="col" class:today={i === 6}>
            <i style="height:{v ? Math.max(10, (v / peak) * 100) : 3}%"></i>
            <small>{dow(i)}</small>
          </div>
        {/each}
      </section>
    {:else}
      <!-- Opcional: com e-mail, o Cmovee avisa 1 h antes do prazo e quando ele vence. Fica só neste aparelho e no envio. -->
      <span class="glabel">Lembretes por e-mail{#if email}<span>{confirmed ? 'ativos' : validEmail(email) ? 'falta confirmar' : 'e-mail inválido'}</span>{/if}</span>
      <input class="field mail" type="email" inputmode="email" autocomplete="email" value={email} oninput={e => onemail(e.currentTarget.value.trim())}
        placeholder="seu@email.com" maxlength="120" aria-label="E-mail para lembretes de prazo" />
      {#if email && !confirmed && validEmail(email)}
        <button class="btn mailbtn" onclick={confirm} disabled={ask === 'sending' || ask === 'sent'}>{ask === 'sent' ? 'Link enviado' : ask === 'sending' ? 'Enviando…' : 'Enviar link de confirmação'}</button>
        {#if ask === 'sent'}<p class="note">Abra o e-mail neste aparelho e toque em “Confirmar e-mail”. Confira também o spam.</p>
        {:else if ask === 'error'}<p class="note bad">Não consegui enviar agora. Tente de novo em instantes.</p>{/if}
      {:else}
        <p class="note">Avisamos 1 h antes e quando o prazo vence, só depois de você confirmar o e-mail. Para parar, apague-o.</p>
      {/if}
      <button class="btn quiet more" onclick={onintro}>Rever a introdução</button>
    {/if}
  </main>
</div>

<style>
  .profile { position: relative; z-index: 0; isolation: isolate; height: 100svh; overflow-y: auto; overflow-x: hidden; -webkit-user-select: text; user-select: text; background: var(--bg); }
  .back { position: fixed; z-index: 3; top: calc(12px + env(safe-area-inset-top)); left: calc(14px + env(safe-area-inset-left)); }
  .back svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  /* Capa: a cor do seu lugar favorito esmaecendo para o fundo (a referência usa uma foto; aqui não pede imagem). */
  .cover { position: absolute; left: 0; right: 0; top: 0; height: 340px; pointer-events: none;
    background: radial-gradient(90% 100% at 50% 0%, color-mix(in srgb, var(--cv) 55%, #0c0c0c), transparent 75%), linear-gradient(transparent 55%, var(--bg)); opacity: .85; }
  main { --side: clamp(20px, 5vw, 32px); position: relative; max-width: 34rem; margin: 0 auto;
    padding: calc(64px + env(safe-area-inset-top)) max(var(--side), env(safe-area-inset-right)) calc(48px + env(safe-area-inset-bottom)) max(var(--side), env(safe-area-inset-left)); }
  main :global(.glabel) { margin-top: 30px; }

  header { display: grid; justify-items: center; }
  .avatar { position: relative; width: 128px; height: 128px; display: grid; place-items: center; cursor: pointer; }
  .avatar svg { position: absolute; inset: 0; transform: rotate(-90deg); }
  .avatar circle { fill: none; stroke-width: 3; }
  .track { stroke: #ffffff20; }
  .fill { stroke: var(--home); stroke-linecap: round; transition: stroke-dashoffset .9s cubic-bezier(.2,.8,.2,1); }
  .avatar img, .avatar > span { width: 112px; height: 112px; border-radius: 50%; object-fit: cover; }
  .avatar > span { display: grid; place-items: center; background: #1e1e1e; font-size: 38px; font-weight: 600; color: #e6e6e6; }
  .avatar .anon { padding: 32px; color: #6a6a6a; }
  .avatar input { position: absolute; width: 1px; height: 1px; opacity: 0; }
  .avatar:focus-within { outline: 2px solid #fff8; outline-offset: 4px; border-radius: 50%; }
  .stk { position: absolute; right: -22px; top: -8px; transform: rotate(10deg); pointer-events: none; }
  .name { margin-top: 12px; width: 100%; text-align: center; font-family: inherit; font-size: 28px; font-weight: 700; line-height: 1.15; letter-spacing: -.03em; color: var(--ink); background: none; border: 0; padding: 0; border-radius: 0; text-overflow: ellipsis; }
  .name:focus { outline: 0; }
  .name::placeholder { color: #4a4a4a; }
  .tags { display: flex; gap: 8px; margin-top: 10px; flex-wrap: wrap; justify-content: center; }
  .tags span { padding: 5px 12px; border-radius: 14px; background: #ffffff1a; font-size: 13px; font-weight: 500; }

  .nums { display: grid; grid-template-columns: repeat(3, 1fr); text-align: center; margin-top: 22px; }
  .nums b { display: block; font-size: 26px; font-weight: 700; letter-spacing: -.03em; line-height: 1; font-variant-numeric: tabular-nums; }
  .nums small { display: block; margin-top: 6px; font-size: 12px; color: var(--dim); }

  .level { margin-top: 22px; padding: 16px; border-radius: 22px; background: #151515; box-shadow: inset 0 0 0 1px var(--line); }
  .lt { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
  .lt b { font-size: 17px; font-weight: 600; letter-spacing: -.01em; }
  .lt small { font-size: 12px; color: var(--dim); font-variant-numeric: tabular-nums; }
  .bar { height: 8px; margin-top: 12px; border-radius: 4px; background: var(--fill); overflow: hidden; }
  .bar i { display: block; height: 100%; border-radius: 4px; background: linear-gradient(90deg, var(--home), #7be08a); transition: width .9s cubic-bezier(.2,.8,.2,1); }
  .level p.lost { margin: 8px 0 0; font-size: 12px; color: #ff7a6b; }
  .tasklink { width: 100%; margin-top: 14px; padding: 4px 0 0; display: flex; align-items: center; gap: 10px; font-size: 15px; font-weight: 500; text-align: left; }
  .tasklink > span:first-child { flex: 1; }
  .tasklink > svg { width: 18px; height: 18px; fill: none; stroke: #777; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  .minis { display: flex; }
  .minis i { margin-left: -8px; width: 34px; height: 34px; display: grid; place-items: center; border-radius: 10px; background: #262626; box-shadow: 0 0 0 2px #151515; }
  .minis i:first-child { margin-left: 0; }

  .glabel > span { color: #5f5f5f; font-weight: 400; }
  .glabel > .ttl { display: flex; align-items: center; gap: 8px; color: var(--ink); font-weight: inherit; }
  /* Prateleira horizontal de conquistas (rola de lado; os stickers são o assunto). */
  .shelf { display: flex; gap: 10px; margin: 8px calc(-1 * var(--side)) 0; padding: 4px var(--side) 6px; overflow-x: auto; scroll-snap-type: x proximity; scroll-padding-left: var(--side); scrollbar-width: none; }
  .shelf::-webkit-scrollbar { display: none; }
  .badge { flex: none; width: 108px; display: flex; flex-direction: column; align-items: center; text-align: center; gap: 2px; padding: 14px 8px 12px; border-radius: 20px; background: #141414; box-shadow: inset 0 0 0 1px var(--line); scroll-snap-align: start; }
  .badge b { margin-top: 8px; font-size: 13px; font-weight: 600; letter-spacing: -.01em; }
  .badge:not(.got) b { color: #7a7a7a; }
  .badge small { font-size: 11px; color: #5f5f5f; line-height: 1.3; }

  .tabs { display: flex; gap: 8px; margin-top: 30px; }
  .tabs button { padding: 9px 16px; border-radius: 16px; background: #1a1a1a; color: #cfcfcf; font-size: 14px; font-weight: 500; }
  .tabs button.on { background: #fff; color: #0c0c0c; }

  .mail { width: 100%; margin-top: 8px; }
  .mailbtn { width: 100%; margin-top: 8px; min-height: 44px; font-size: 15px; }
  .note.bad { color: #ff7a6b; }
  .note { margin-top: 8px; font-size: 12px; font-weight: 400; color: #5f5f5f; }

  .week { display: grid; grid-template-columns: repeat(7, 1fr); gap: 8px; height: 112px; padding-top: 10px; }
  .col { display: flex; flex-direction: column; align-items: center; justify-content: flex-end; gap: 8px; }
  .col i { width: 100%; max-width: 28px; border-radius: 6px; background: #ffffff1c; transition: height .6s cubic-bezier(.2,.8,.2,1); }
  .col.today i { background: var(--home); }
  .col small { font-size: 12px; color: #5f5f5f; }
  .col.today small { color: var(--ink); font-weight: 600; }

  .log { margin: 0 -10px; }
  .log .row { grid-template-columns: 44px 1fr 0; min-height: 48px; }
  .log time { font-size: 13px; color: #5f5f5f; font-variant-numeric: tabular-nums; }
  .empty { padding: 18px 0 6px; color: var(--dim); font-weight: 400; font-size: 15px; }
  .more { width: 100%; margin-top: 12px; }
</style>
