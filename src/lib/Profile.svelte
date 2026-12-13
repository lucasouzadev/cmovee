<script lang="ts">
  import { glass } from './glass/action';
  import type { Mission, PlaceDef } from './missions';
  import { journal } from './profile';
  import { validEmail } from './reminders';
  import { askConfirmation } from './remindersSync';
  import { badges, ledger, levelOf, streak, titleOf, week, done } from './game';
  import Icon from './Icon.svelte';

  // Perfil: uma hierarquia só, de cima para baixo. Quem você é (foto, nome, nível), quanto falta para subir,
  // três números, a semana, as conquistas numa prateleira e o diário. Mesmas peças das folhas (grupo, linha, vidro).
  type Props = {
    missions: Mission[]; places: PlaceDef[]; now: number; name: string; avatar: string; email: string; confirmed: boolean; onemail: (v: string) => void; onintro: () => void;
    onname: (v: string) => void; onavatar: (v: string) => void; oncompass: () => void;
  };
  let { missions, places, now, name, avatar, email, confirmed, onemail, onintro, onname, onavatar, oncompass }: Props = $props();

  let more = $state(false);
  // Confirmação do e-mail: só depois de abrir o link enviado é que os lembretes ficam ativos.
  let ask = $state<'' | 'sending' | 'sent' | 'error'>('');
  async function confirm() { ask = 'sending'; ask = (await askConfirmation(email)) ? 'sent' : 'error'; }
  $effect(() => { void email; ask = ''; });   // mudou o endereço: o aviso de "enviado" já não vale
  const book = $derived(ledger(missions, now));
  const xp = $derived(book.total);
  const lv = $derived(levelOf(xp));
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

  <main>
    <!-- Duas colunas em tela grande: quem você é e seus números à esquerda, o diário à direita. -->
    <div class="stats">
    <!-- Identidade: título em dois tons (o nível em cinza, o nome em branco) e a foto com o anel do nível. -->
    <header>
      <div class="who">
        <p class="headline"><span>Nível {lv.level} · {titleOf(lv.level)}</span></p>
        <input class="name headline" value={name} oninput={e => onname(e.currentTarget.value)} placeholder="Seu nome" maxlength="40" aria-label="Seu nome" />
      </div>
      <label class="avatar" aria-label="Trocar foto">
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <circle cx="50" cy="50" r="47" class="track" />
          <circle cx="50" cy="50" r="47" class="fill" style="stroke-dasharray:{RING};stroke-dashoffset:{RING * (1 - lv.progress)}" />
        </svg>
        {#if avatar}<img src={avatar} alt="" />{:else if initials}<span>{initials}</span>{:else}<span class="anon"><Icon name="footprints" /></span>{/if}
        <input type="file" accept="image/*" onchange={pick} />
      </label>
    </header>

    <section class="level" aria-label="Nível">
      <div class="bar"><i style="width:{lv.progress * 100}%"></i></div>
      <p><b>{lv.into}</b> / {lv.need} XP · faltam {lv.need - lv.into} para o nível {lv.level + 1}</p>
      <!-- Prazo vencido tira metade da base da missão, uma vez; nunca abaixo do começo do nível. -->
      {#if book.lost}<p class="lost">−{book.lost} XP por prazos vencidos</p>{/if}
    </section>

    <section class="nums" aria-label="Números">
      <div><b>{count}</b><small>missões</small></div>
      <div class:hot={st.current > 0}><b>{st.current}<i><Icon name="fire" /></i></b><small>dias seguidos</small></div>
      <div><b>{xp}</b><small>XP total</small></div>
    </section>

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

    <span class="glabel">Esta semana<span>{wkTotal} XP</span></span>
    <section class="week" aria-label="XP da semana">
      {#each wk as v, i}
        <div class="col" class:today={i === 6}>
          <i style="height:{v ? Math.max(10, (v / peak) * 100) : 3}%"></i>
          <small>{dow(i)}</small>
        </div>
      {/each}
    </section>

    <span class="glabel">Conquistas<span>{got} de {list.length}</span></span>
    <div class="shelf" role="list">
      {#each list as b (b.id)}
        <div class="badge" class:got={b.got} role="listitem" title={b.hint}>
          <i><Icon name={b.got ? b.icon : 'lock-simple'} /></i>
          <b>{b.name}</b>
          <small>{b.got ? 'Conquistada' : b.hint}</small>
        </div>
      {/each}
    </div>
    </div>

    <div class="diary">
    {#each days as d, i (d.label)}
      <span class="glabel">{d.label}{#if i === 0 && st.best > 1}<span>recorde de {st.best} dias</span>{/if}</span>
      <div class="log">
        {#each d.items as it (it.id)}
          <div class="row"><time>{it.time}</time><span><b>{it.title}</b>{#if it.place}<small>{it.place}</small>{/if}</span><span class="end"></span></div>
        {/each}
      </div>
    {:else}
      <span class="glabel">Diário</span>
      <p class="empty">Cada missão concluída entra aqui, com a hora e o lugar.</p>
    {/each}
    <button class="btn quiet more" onclick={onintro}>Rever a introdução</button>
    {#if !more && count > 12}<button class="btn more" onclick={() => (more = true)}>Ver tudo ({count})</button>{/if}
    </div>
  </main>
</div>

<style>
  .profile { height: 100svh; overflow-y: auto; overflow-x: hidden; -webkit-user-select: text; user-select: text; background: var(--bg); }
  .back { position: fixed; z-index: 2; top: calc(12px + env(safe-area-inset-top)); left: calc(14px + env(safe-area-inset-left)); }
  .back svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  /* Margem lateral cresce com a tela (24 px no celular, até 40 px), sem nunca ficar embaixo do entalhe. */
  main { --side: clamp(24px, 5vw, 40px); max-width: 34rem; margin: 0 auto;
    padding: calc(84px + env(safe-area-inset-top)) max(var(--side), env(safe-area-inset-right)) calc(48px + env(safe-area-inset-bottom)) max(var(--side), env(safe-area-inset-left)); }
  .stats, .diary { min-width: 0; }
  main :global(.glabel) { margin-top: 34px; }
  @media (min-width: 900px) {
    main { max-width: 64rem; display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); column-gap: 64px; align-items: start; }
    /* O diário rola junto, mas o cabeçalho dele começa alinhado ao nome. */
    .diary { padding-top: 6px; }
    .diary > :global(.glabel:first-child) { margin-top: 0; }
  }

  header { display: flex; align-items: flex-end; gap: 16px; margin-bottom: 32px; }
  .who { flex: 1; min-width: 0; }
  .name { display: block; width: 100%; margin-top: 2px; font-family: inherit; color: var(--ink); background: none; border: 0; padding: 0; border-radius: 0; text-overflow: ellipsis; }
  .name:focus { outline: 0; }
  .name::placeholder { color: #3e3e3e; }
  .avatar { position: relative; flex: none; width: 68px; height: 68px; display: grid; place-items: center; cursor: pointer; }
  .avatar svg { position: absolute; inset: 0; transform: rotate(-90deg); }
  .avatar circle { fill: none; stroke-width: 3.5; }
  .track { stroke: #ffffff14; }
  .fill { stroke: var(--home); stroke-linecap: round; transition: stroke-dashoffset .9s cubic-bezier(.2,.8,.2,1); }
  .avatar img, .avatar span { width: 56px; height: 56px; border-radius: 50%; object-fit: cover; }
  .avatar span { display: grid; place-items: center; background: #1e1e1e; font-size: 20px; font-weight: 600; color: #e6e6e6; }
  .avatar .anon { padding: 16px; color: #6a6a6a; }
  .avatar input { position: absolute; width: 1px; height: 1px; opacity: 0; }
  .avatar:focus-within { outline: 2px solid #fff8; outline-offset: 4px; border-radius: 50%; }

  .bar { height: 6px; border-radius: 3px; background: var(--fill); overflow: hidden; }
  .bar i { display: block; height: 100%; border-radius: 3px; background: var(--home); transition: width .9s cubic-bezier(.2,.8,.2,1); }
  .level p { margin-top: 10px; font-size: 13px; font-weight: 400; color: var(--dim); font-variant-numeric: tabular-nums; }
  .level p b { color: var(--ink); font-weight: 600; }
  .mail { width: 100%; margin-top: 8px; }
  .mailbtn { width: 100%; margin-top: 8px; min-height: 44px; font-size: 15px; }
  .note.bad { color: #ff7a6b; }
  .note { margin-top: 8px; font-size: 12px; font-weight: 400; color: #5f5f5f; }
  .level p.lost { margin-top: 4px; color: #ff7a6b; }

  .nums { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; margin-top: 32px; margin-bottom: 8px; }
  .nums b { display: flex; align-items: center; gap: 4px; font-size: 34px; font-weight: 700; letter-spacing: -.04em; line-height: 1; font-variant-numeric: tabular-nums; }
  .nums b i { width: 20px; height: 20px; color: #444; }
  .nums .hot b i { color: #ff7a2e; }
  .nums small { display: block; margin-top: 6px; font-size: 13px; color: var(--dim); }

  .glabel > span { color: #5f5f5f; font-weight: 400; }
  .week { display: grid; grid-template-columns: repeat(7, 1fr); gap: 8px; height: 112px; padding-top: 10px; }
  .col { display: flex; flex-direction: column; align-items: center; justify-content: flex-end; gap: 8px; }
  .col i { width: 100%; max-width: 28px; border-radius: 6px; background: #ffffff1c; transition: height .6s cubic-bezier(.2,.8,.2,1); }
  .col.today i { background: var(--home); }
  .col small { font-size: 12px; color: #5f5f5f; }
  .col.today small { color: var(--ink); font-weight: 600; }

  /* Conquistas: blocos escuros com fio fino; a conquistada ganha o ícone em amarelo. */
  /* Grade dentro da margem (antes era uma faixa rolando até a borda da tela). */
  .shelf { display: grid; grid-template-columns: repeat(auto-fill, minmax(100px, 1fr)); gap: 10px; margin-top: 6px; }
  .badge { min-height: 120px; display: flex; flex-direction: column; padding: 14px 12px 12px; border-radius: 18px; background: #141414; box-shadow: inset 0 0 0 1px var(--line); }
  .badge i { display: block; width: 26px; height: 26px; margin-bottom: auto; color: #3e3e3e; }
  .badge.got i { color: var(--home); }
  .badge b { display: block; margin-top: 14px; font-size: 14px; font-weight: 600; letter-spacing: -.01em; }
  .badge:not(.got) b { color: #7a7a7a; }
  .badge small { display: block; margin-top: 2px; font-size: 11px; color: #5f5f5f; line-height: 1.3; }

  .log { margin: 0 -10px; }
  .log .row { grid-template-columns: 44px 1fr 0; min-height: 48px; }
  .log time { font-size: 13px; color: #5f5f5f; font-variant-numeric: tabular-nums; }
  .empty { padding: 6px 0; color: var(--dim); font-weight: 400; font-size: 15px; }
  .more { width: 100%; margin-top: 12px; }
</style>
