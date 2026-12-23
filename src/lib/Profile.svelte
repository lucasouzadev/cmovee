<script lang="ts">
  import EmptyArt from './EmptyArt.svelte';
  import { panel } from './panel';
  import { getLocale, setLocale, locales } from '../paraglide/runtime.js';
  import { m as msg } from '../paraglide/messages.js';
  import GlassTabs from './ui/GlassTabs.svelte';
  import GlassMenu from './ui/GlassMenu.svelte';
  import type { Pref } from './theme';
  import { glass } from './glass/action';
    import { journal } from './profile';
  import { validEmail } from './reminders';
  import { askConfirmation } from './remindersSync';
  import { badges, ledger, levelOf, streak, titleOf, week, done } from './game';
  import Icon from './Icon.svelte';
  import Sticker from './Sticker.svelte';
  import Halftone from './Halftone.svelte';
  import ActionButton from './ui/ActionButton.svelte';
  import Badge from './ui/Badge.svelte';
  import Counter from './ui/Counter.svelte';
  import { mixHex } from './tint';
  import type { Mission, PlaceDef } from './missions';

  // Perfil, como a referência (cover + avatar sobreposto, selos, números, nível com as tarefas, prateleira e abas), mas na linguagem do app:
  // meio-tom (halftone, como a bússola e o mapa), ícones Phosphor, linhas planas. Sticker só como recompensa.
  type Props = {
    missions: Mission[]; places: PlaceDef[]; now: number; name: string; avatar: string; email: string; confirmed: boolean; auto: boolean; onauto: (v: boolean) => void; onemail: (v: string) => void; onintro: () => void;
    onname: (v: string) => void; onavatar: (v: string) => void; theme: Pref; ontheme: (p: Pref) => void; oncompass: () => void; ontasks: () => void;
  };
  let { missions, places, now, name, avatar, email, confirmed, auto, onauto, onemail, onintro, onname, onavatar, theme, ontheme, oncompass, ontasks }: Props = $props();

  let more = $state(false);
  let menuOpen = $state(false), file: HTMLInputElement;
  const LANGS = locales.map(l => ({ id: l, label: ({ 'pt-BR': 'Português', en: 'English', es: 'Español' } as Record<string, string>)[l] }));
  let lang = $state<string>(getLocale());
  $effect(() => { if (lang !== getLocale()) setLocale(lang as (typeof locales)[number]); });   // recarrega a página já no idioma novo
  // svelte-ignore state_referenced_locally
  let look = $state<string>(theme);
  $effect(() => { if (look !== theme) ontheme(look as Pref); });
  let tab = $state<'diario' | 'semana' | 'ajustes'>('diario');
  const todo = $derived(missions.filter(m => m.status !== 'done'));
  // Lugares das tarefas pendentes (sem repetir) viram os mini-stickers do cartão de nível.
  const minis = $derived([...new Map(todo.map(m => [m.placeId, places.find(p => p.id === m.placeId)] as const)).values()].filter((p): p is PlaceDef => !!p).slice(0, 4));
  // Cor da capa: a do lugar onde mais missões foram concluídas; sem histórico, o amarelo do app.
  const cover = $derived.by(() => {
    const n = new Map<string, number>();
    for (const m of missions) if (m.status === 'done' && !m.quit && m.placeId) n.set(m.placeId, (n.get(m.placeId) ?? 0) + 1);
    const top = [...n].sort((a, b) => b[1] - a[1])[0]?.[0];
    return places.find(p => p.id === top)?.color ?? '#ffd00d';
  });
  // Confirmação do e-mail: só depois de abrir o link enviado é que os lembretes ficam ativos.
  let ask = $state<'' | 'sending' | 'sent' | 'error'>('');
  let editing = $state(false);
  const focusIf = (el: HTMLInputElement, on: boolean) => { if (on) el.focus(); };
  async function confirm() { ask = 'sending'; const ok = await askConfirmation(email); ask = ok ? 'sent' : 'error'; return ok; }
  $effect(() => { void email; ask = ''; });   // mudou o endereço: o aviso de "enviado" já não vale
  const book = $derived(ledger(missions, now));
  const xp = $derived(book.total);
  const lv = $derived(levelOf(xp));
  const title = $derived(titleOf(lv.level));
  const TILT = [-7, 5, -3, 8, -6, 4];   // cada adesivo colado num ângulo
  // Tinta do cover: a cor do lugar, um pouco mais escura para o relevo não gritar.
  const inkOf = $derived(mixHex(cover, '#0c0c0c', 0.3));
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
  const dowFmt = new Intl.DateTimeFormat(getLocale(), { weekday: 'narrow' });
  const dow = (i: number) => dowFmt.format(new Date(now - (6 - i) * 864e5));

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
  <button class="back round" use:glass={{ tint: 0.2 }} onclick={oncompass} aria-label={msg.back_compass()}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
  </button>

  <!-- Cover: só uma textura de meio-tom na cor do seu lugar favorito, curta e esmaecida; não cobre nada e a foto fica só no avatar. -->
  <div class="cover" aria-hidden="true">
    <Halftone ink={inkOf} cell={2} />
  </div>

  <main>
    <header>
      <!-- O avatar abre um menu que cresce dele: trocar ou tirar a foto, rever a introdução. -->
      <GlassMenu label={msg.menu_label()} bind:open={menuOpen} items={[
        { label: avatar ? msg.change_photo() : msg.choose_photo(), icon: camIcon, run: () => file.click() },
        ...(avatar ? [{ label: msg.remove_photo(), icon: trashIcon, danger: true, run: () => onavatar('') }] : []),
        { label: msg.review_intro(), icon: compassIcon, run: onintro },
      ]}>
        {#snippet trigger({ toggle, open })}
          <button class="avatar" aria-label={msg.menu_label()} aria-haspopup="menu" aria-expanded={open} onclick={toggle}>
            <span class="face">
              {#if avatar}<Halftone ink="#f1f1f1" paper="#141414" src={avatar} cell={1} pitch={2} gain={1.3} />{:else if initials}<b>{initials}</b>{:else}<i class="anon"><Icon name="footprints" /></i>{/if}
            </span>
            <em class="stk"><Sticker id={st.current > 0 ? 'streak3' : 'compass'} size={54} tilt={10} /></em>
          </button>
        {/snippet}
      </GlassMenu>
      <input class="file" type="file" accept="image/*" bind:this={file} onchange={pick} aria-label={msg.photo_aria()} tabindex="-1" />
      {#snippet camIcon()}<Icon name="camera" />{/snippet}
      {#snippet trashIcon()}<Icon name="trash" />{/snippet}
      {#snippet compassIcon()}<Icon name="compass" />{/snippet}
      <input class="name" value={name} oninput={e => onname(e.currentTarget.value)} placeholder={msg.name_ph()} maxlength="40" aria-label={msg.name_ph()} />
      <div class="tags"><Badge text={title} /><Badge text={st.current > 0 ? msg.streak_days({ count: st.current }) : msg.starting()} /></div>
    </header>

    <section class="nums" aria-label={msg.numbers()}>
      <div><b><Counter value={count} /></b><small>{msg.n_missions()}</small></div>
      <div><b><Counter value={xp} /></b><small>{msg.xp_total()}</small></div>
      <div><b><Counter value={st.best} /></b><small>{msg.best_days()}</small></div>
    </section>

    <!-- Nível: barra tramada e a porta para as tarefas. -->
    <span class="glabel">{msg.level_line({ level: lv.level, title })}<span>{lv.into} / {lv.need} XP</span></span>
    <div class="bar" role="progressbar" aria-valuenow={lv.into} aria-valuemax={lv.need} aria-label={msg.level_aria()}><i style="width:{lv.progress * 100}%"></i></div>
    <!-- Prazo vencido tira metade da base da missão, uma vez; nunca abaixo do começo do nível. -->
    {#if book.lost}<p class="lost">{msg.lost_xp({ xp: book.lost })}</p>{/if}
    <div class="group tasks">
      <button class="row" onclick={ontasks}>
        <i><Icon name="check" /></i>
        <span><b>{todo.length ? msg.tasks_n({ count: todo.length }) : msg.no_tasks()}</b><small>{todo.length ? (panel ? msg.see_edit() : msg.see_follow()) : msg.create_one()}</small></span>
        <span class="end"><span class="minis">{#each minis as p (p.id)}<i style="--c:{p.color}"><Icon d={p.icon} /></i>{/each}</span><span class="chev"></span></span>
      </button>
    </div>

    <span class="glabel">{msg.achievements()}<span>{msg.x_of_y({ a: got, b: list.length })}</span></span>
    <div class="shelf" role="list">
      {#each list as b, i (b.id)}
        <div class="badge" class:got={b.got} role="listitem" title={b.hint} style="z-index:{list.length - i}">
          <Sticker id={b.id} size={82} locked={!b.got} tilt={TILT[i % TILT.length]} />
          <b>{b.name}</b>
          <small>{b.got ? msg.earned() : b.hint}</small>
        </div>
      {/each}
    </div>

    <div class="tabwrap"><GlassTabs label={msg.sections()} bind:value={tab} items={[{ id: 'diario', label: msg.tab_daily() }, { id: 'semana', label: msg.tab_week() }, { id: 'ajustes', label: msg.tab_settings() }]} /></div>

    {#if tab === 'diario'}
      {#each days as d, i (d.label)}
        <span class="glabel">{d.label}{#if i === 0 && st.best > 1}<span>recorde de {st.best} dias</span>{/if}</span>
        <div class="log">
          {#each d.items as it (it.id)}
            <div class="row"><time>{it.time}</time><span><b>{it.title}</b>{#if it.place || it.quit}<small>{it.quit ? msg.gave_up() : ''}{it.place && it.quit ? ' · ' : ''}{it.place}</small>{/if}</span><span class="end"></span></div>
          {/each}
        </div>
      {:else}
        <EmptyArt kind="journal" />
        <p class="empty">{msg.journal_empty()}</p>
      {/each}
      {#if !more && count > 12}<button class="btn more" onclick={() => (more = true)}>{msg.see_all({ count })}</button>{/if}
    {:else if tab === 'semana'}
      <span class="glabel">{msg.this_week()}<span>{wkTotal} XP</span></span>
      <section class="week" aria-label={msg.week_aria()}>
        {#each wk as v, i}
          <div class="col" class:today={i === 6}>
            <i style="height:{v ? Math.max(10, (v / peak) * 100) : 3}%"></i>
            <small>{dow(i)}</small>
          </div>
        {/each}
      </section>
    {:else}
      <!-- Opcional: com e-mail, o Cmovee avisa 1 h antes do prazo e quando ele vence. Fica só neste aparelho e no envio. -->
      <span class="glabel">{msg.email_h()}{#if email}<span>{confirmed ? msg.email_active() : validEmail(email) ? msg.email_confirm_needed() : msg.email_invalid()}</span>{/if}</span>
      <!-- Fechado quando há um e-mail válido: um esbarrão não muda o endereço. "Alterar" abre a edição de propósito. -->
      {#if email && validEmail(email) && !editing}
        <div class="field mail shut"><span>{email}</span><button class="alter" onclick={() => editing = true} aria-label={msg.change_email_aria()}>{msg.change()}</button></div>
      {:else}
        <input class="field mail" type="email" inputmode="email" autocomplete="email" value={email} oninput={e => onemail(e.currentTarget.value.trim())}
          onfocus={() => (editing = true)} onblur={() => { if (!email || validEmail(email)) editing = false; }} onkeydown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
          placeholder={msg.email_ph()} maxlength="120" aria-label={msg.email_aria()} use:focusIf={editing} />
      {/if}
      {#if email && !confirmed && validEmail(email)}
        <div class="mailbtn"><ActionButton label={msg.send_link()} pending={msg.sending()} done={msg.link_sent()} failed={msg.send_failed_btn()} onaction={confirm} resetKey={email} /></div>
        {#if ask === 'sent'}<p class="note">{msg.sent_note()}</p>
        {:else if ask === 'error'}<p class="note bad">{msg.send_fail()}</p>{/if}
      {:else}
        <p class="note">{msg.reminder_note()}</p>
      {/if}
      <span class="glabel">{msg.auto_title()}</span>
      <label class="autorow"><span>{msg.auto_aria()}</span><input class="switch" type="checkbox" role="switch" checked={auto} onchange={e => onauto(e.currentTarget.checked)} /></label>
      <p class="note">{msg.auto_note()}</p>
      <span class="glabel">{msg.appearance()}</span>
      <div class="tabwrap look"><GlassTabs label={msg.theme_aria()} bind:value={look} items={[{ id: 'auto', label: msg.theme_auto() }, { id: 'light', label: msg.theme_light() }, { id: 'dark', label: msg.theme_dark() }]} /></div>
      <p class="note">{msg.theme_note()}</p>
      <span class="glabel">{msg.language()}</span>
      <div class="tabwrap look"><GlassTabs label={msg.language_aria()} bind:value={lang} items={LANGS} /></div>
      <button class="btn quiet more" onclick={onintro}>{msg.review_intro()}</button>
    {/if}
  </main>
</div>

<style>
  .autorow { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 48px; font-size: 15px; color: var(--ink); }
  /* Pontos: a mesma trama (4 px) em barras, selos e colunas. */
  .profile { --dot: repeating-conic-gradient(rgb(var(--w) / 0.16) 0 25%, transparent 0 50%) 0 0 / 4px 4px;
    position: relative; z-index: 0; isolation: isolate; height: 100svh; overflow-y: auto; overflow-x: hidden; background: var(--bg); }
  .back { position: fixed; z-index: 3; top: calc(12px + env(safe-area-inset-top)); left: calc(14px + env(safe-area-inset-left)); }
  .back svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  /* Cover de ponta a ponta; o avatar sobe sobre a borda de baixo dele. */
  .cover { position: relative; height: calc(120px + env(safe-area-inset-top)); overflow: hidden; opacity: .35; pointer-events: none; }
  .cover::after { content: ''; position: absolute; inset: auto 0 0; height: 70%; background: linear-gradient(transparent, var(--bg)); pointer-events: none; }
  main { --side: clamp(20px, 5vw, 32px); position: relative; max-width: 34rem; margin: -62px auto 0;
    padding: 0 max(var(--side), env(safe-area-inset-right)) calc(48px + env(safe-area-inset-bottom)) max(var(--side), env(safe-area-inset-left)); }
  main :global(.glabel) { margin-top: 30px; }

  header { display: grid; justify-items: center; }
  .avatar { position: relative; width: 112px; height: 112px; display: grid; place-items: center; cursor: pointer; }
  .face { position: relative; width: 112px; height: 112px; border-radius: 50%; overflow: hidden; background: #141414; display: grid; place-items: center; box-shadow: 0 0 0 4px var(--bg); }
  .face b { font-size: 36px; font-weight: 600; color: #cfcfcf; }   /* o disco é escuro nos dois temas */
  .face .anon { width: 44px; height: 44px; color: #707070; }
  .file { position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none; }
  .avatar:focus-visible { outline: 2px solid rgb(var(--w) / .53); outline-offset: 4px; border-radius: 50%; }
  .avatar:active .face { transform: scale(.96); }
  .face { transition: transform .15s; }
  .stk { position: absolute; right: -22px; top: -10px; pointer-events: none; }
  .name { margin-top: 12px; width: 100%; text-align: center; font-family: inherit; font-size: 28px; font-weight: 700; line-height: 1.15; letter-spacing: -.035em; color: var(--ink); background: none; border: 0; padding: 0; border-radius: 0; text-overflow: ellipsis; }
  .name:focus { outline: 0; }
  .name::placeholder { color: var(--faint); }
  .tags { display: flex; gap: 8px; margin-top: 10px; flex-wrap: wrap; justify-content: center; }

  .nums { display: grid; grid-template-columns: repeat(3, 1fr); text-align: center; margin-top: 22px; }
  .nums > div + div { border-left: 1px dotted rgb(var(--w) / 0.19); }
  .nums b { display: block; font-size: 26px; font-weight: 700; letter-spacing: -.03em; line-height: 1; font-variant-numeric: tabular-nums; }
  .nums small { display: block; margin-top: 6px; font-size: 12px; color: var(--dim); }

  .glabel > span { color: var(--faint); font-weight: 400; }
  /* Barra tramada: trilho de pontos, preenchimento sólido com a ponta em pontos. */
  .bar { height: 10px; margin-top: 12px; border-radius: 2px; background: var(--dot); overflow: hidden; }
  .bar i { position: relative; display: block; height: 100%; background: var(--home); transition: width .9s cubic-bezier(.2,.8,.2,1); }
  .bar i::after { content: ''; position: absolute; top: 0; bottom: 0; right: 0; width: 10px; background: repeating-conic-gradient(var(--bg) 0 25%, transparent 0 50%) 0 0 / 4px 4px; }
  p.lost { margin: 8px 0 0; font-size: 12px; color: var(--bad); }
  .tasks { margin-top: 8px; }
  .tasks .row > i { color: var(--ink); }
  .minis { display: flex; gap: 6px; }
  .minis i { display: block; width: 18px; height: 18px; color: var(--c-ink, var(--c)); }

  /* Prateleira de adesivos: soltos e sobrepostos, como numa folha; rola de lado. */
  .shelf { display: flex; margin: 8px calc(-1 * var(--side)) 0; padding: 14px var(--side) 10px; overflow-x: auto; overflow-y: visible; scrollbar-width: none; scroll-snap-type: x proximity; scroll-padding-left: var(--side); }
  .shelf::-webkit-scrollbar { display: none; }
  .badge { position: relative; flex: none; width: 96px; margin-left: -12px; display: flex; flex-direction: column; align-items: center; text-align: center; gap: 1px; scroll-snap-align: start; }
  .badge:first-child { margin-left: 0; }
  .badge b { margin-top: 8px; font-size: 12px; font-weight: 600; letter-spacing: -.01em; line-height: 1.2; }
  .badge:not(.got) b { color: #7a7a7a; }
  .badge small { font-size: 10px; color: var(--faint); line-height: 1.25; max-width: 84px; }

  .tabwrap { margin-top: 30px; display: flex; justify-content: center; }
  .tabwrap.look { margin-top: 4px; }

  .mail { width: 100%; margin-top: 8px; }
  .mailbtn { width: 100%; margin-top: 8px; }
  .note.bad { color: var(--bad); }
  .note { margin-top: 8px; font-size: 12px; font-weight: 400; color: var(--faint); }

  .week { display: grid; grid-template-columns: repeat(7, 1fr); gap: 8px; height: 112px; padding-top: 10px; }
  .col { display: flex; flex-direction: column; align-items: center; justify-content: flex-end; gap: 8px; }
  .col i { width: 100%; max-width: 28px; border-radius: 3px; background: var(--dot); transition: height .6s cubic-bezier(.2,.8,.2,1); }
  .col.today i { background: var(--home); }
  .col small { font-size: 12px; color: var(--faint); }
  .col.today small { color: var(--ink); font-weight: 600; }

  .log { margin: 0 -10px; }
  .log .row { grid-template-columns: 44px 1fr 0; min-height: 48px; }
  .log time { font-size: 13px; color: var(--faint); font-variant-numeric: tabular-nums; }
  .empty { text-align: center; padding: 0 0 6px; color: var(--dim); font-weight: 400; font-size: 15px; }
  .more { width: 100%; margin-top: 12px; }
  .mail.shut { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
  .mail.shut span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .alter { flex: none; padding: 6px 14px; border-radius: 16px; background: rgb(var(--w) / 0.12); font-size: 14px; font-weight: 600; }
</style>
