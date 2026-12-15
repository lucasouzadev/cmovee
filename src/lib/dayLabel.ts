import { m as msg } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';

const DAY = 864e5;
const midnight = (t: number) => new Date(t).setHours(0, 0, 0, 0);

/** Nome do dia de `t` como o app mostra em todo lugar: "Hoje", "Amanhã", "Ontem" ou "dom, 20 de dez".
 *  O rolo de prazo e o resumo do formulário usam esta função, para o mesmo dia nunca aparecer escrito de dois jeitos. */
export function dayLabel(t: number, now = Date.now(), locale: string = getLocale()): string {
  const n = Math.round((midnight(t) - midnight(now)) / DAY);
  const o = { locale } as { locale: 'pt-BR' | 'en' | 'es' };
  if (n === 0) return msg.today({}, o);
  if (n === 1) return msg.tomorrow({}, o);
  if (n === -1) return msg.yesterday({}, o);
  // Abreviações vêm com ponto em pt-BR/es ("sáb.", "dez."); sem ele o rótulo cabe na roda.
  return new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'short' }).format(t).replace(/\./g, '');
}
