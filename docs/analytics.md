# Analytics do Cmovee

Fonte única dos eventos enviados ao PostHog. Código: `src/lib/observability/events.ts` (lista fechada e tipada). Regras: `docs/specs/2026-12-20-observability.md`.

Nunca sai do aparelho: título ou nota de missão, nome de lugar, coordenadas, endereço, e-mail, nada digitado. A pessoa é só o id anônimo gerado pelo SDK (sem `identify`). Sem `VITE_POSTHOG_KEY` nada é enviado.

| Evento | Quando | Propriedades |
|---|---|---|
| `app_opened` | o app inicia | `standalone` (bool, PWA instalado), `native` (bool, Capacitor) |
| `$pageview` | troca de tela | `$current_url` / `$pathname` = `/bussola`, `/perfil` ou `/mapa`, mais o tipo da folha aberta (ex.: `/perfil/edit`) |
| `mission_created` | missão nova salva | `source`: `form` \| `quick`; `priority`: 1–3; `has_place`, `has_rules` (bool) |
| `mission_completed` | missão fechada | `quit` (desistiu), `by_arrival` (concluída ao chegar), `on_time` (antes do prazo) |
| `reminder_scheduled` | o app pediu lembretes ao servidor | `ok` (bool), `missions` (quantas) |
| `observability_test` | só fora de production, com `?obs-test=1` | — |

Todo evento leva `app` (`cmovee`), `app_env` (`production` \| `preview`) e `release` (`cmovee-web@<versão>+<sha>`). O PostHog é um projeto único para os 5 apps (o plano permite 1 projeto): filtre sempre por `app`.

## Sentry
- `cmovee-web`: erros não tratados do app, tracing (só `/api` recebe cabeçalho de trace) e logs.
- `cmovee-api` (`api/lembretes.ts`): crash da função e avisos por código das falhas do Resend, com o status HTTP. Nada do corpo do pedido.
