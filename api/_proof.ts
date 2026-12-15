// Prova de que o dono do e-mail aceitou receber lembretes. Sem banco: tudo é assinado com HMAC.
// A chave de assinatura é derivada de RESEND_API_KEY (que já é segredo do servidor), com um rótulo por uso,
// então um token de confirmação nunca serve como prova, nem o contrário.
import { createHmac, timingSafeEqual } from 'node:crypto';

const b64 = (b: Buffer | string) => Buffer.from(b).toString('base64url');
const mac = (secret: string, label: string, data: string) => createHmac('sha256', `${label}:${secret}`).update(data).digest();
const same = (a: Buffer, b: Buffer) => a.length === b.length && timingSafeEqual(a, b);

export const CONFIRM_TTL = 48 * 3600e3;

const DAY = 864e5;

/** Token do link de confirmação: e-mail + validade + assinatura.
 *  A validade conta do fim do dia (UTC), então o token é o mesmo o dia todo: dois pedidos no mesmo dia geram o
 *  mesmo e-mail, e a chave de idempotência do Resend não recusa o segundo (409). Vale de 48 a 72 h. */
export function confirmToken(secret: string, email: string, now = Date.now()) {
  const body = `${b64(email.toLowerCase())}.${Math.floor(now / DAY) * DAY + DAY + CONFIRM_TTL}`;
  return `${body}.${b64(mac(secret, 'confirm', body))}`;
}

/** E-mail do token, ou null se a assinatura não bate ou já venceu. */
export function readConfirmToken(secret: string, token: string, now = Date.now()): string | null {
  const [e, exp, sig] = String(token).split('.');
  if (!e || !exp || !sig || !/^\d+$/.test(exp) || Number(exp) < now) return null;
  if (!same(mac(secret, 'confirm', `${e}.${exp}`), Buffer.from(sig, 'base64url'))) return null;
  return Buffer.from(e, 'base64url').toString();
}

/** Prova guardada no aparelho depois de confirmar; vale para aquele e-mail, sem prazo. */
export const proofFor = (secret: string, email: string) => b64(mac(secret, 'proof', email.toLowerCase()));
export const proofOk = (secret: string, email: string, proof: string) => same(mac(secret, 'proof', email.toLowerCase()), Buffer.from(String(proof), 'base64url'));
