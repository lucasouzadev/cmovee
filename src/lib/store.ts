import type { Fix } from './geo';
import type { Mission, PlaceDef } from './missions';
import { BASIC } from './iconsBasic';

const KEY = 'bussola.lugares.v1';

/** Lugares salvos (id → latitude/longitude). Ficam só neste aparelho. */
export function loadPlaces(): Record<string, Fix> {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    const out: Record<string, Fix> = {};
    for (const [id, v] of Object.entries(raw as Record<string, Fix>))
      if (Number.isFinite(v?.lat) && Number.isFinite(v?.lon)) out[id] = { lat: v.lat, lon: v.lon };
    return out;
  } catch { return {}; }
}

export function savePlaces(p: Record<string, Fix>) {
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* modo privado: segue sem salvar */ }
}

function read<T>(key: string): T | null {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null') as T | null; } catch { return null; }
}
function write(key: string, v: unknown) {
  try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* modo privado: segue sem salvar */ }
}

const STATUS = new Set(['open', 'active', 'done']);
// Lugares da versão anterior tinham só um tipo fixo; viram ícone + cor equivalentes.
const LEGACY: Record<string, string> = { home: 'house', work: 'briefcase', gym: 'barbell', market: 'basket', bar: 'martini', custom: 'map-pin' };
const HEX = /^#[0-9a-f]{6}$/i;

/** Lê e descarta o que estiver estragado, em vez de travar o app. null = nunca salvou. */
export function loadMissions(): Mission[] | null {
  const raw = read<Mission[]>('bussola.missoes.v1');
  if (!Array.isArray(raw)) return null;
  return raw.filter(m => m && typeof m.id === 'string' && typeof m.title === 'string'
    && Number.isFinite(m.due) && STATUS.has(m.status) && Array.isArray(m.conditions))
    .map(m => ({ ...m, notes: typeof m.notes === 'string' ? m.notes : '', placeId: m.placeId ?? null,
      priority: m.priority === 1 || m.priority === 3 ? m.priority : 2 }));
}
export const saveMissions = (m: Mission[]) => write('bussola.missoes.v1', m);

export function loadDefs(): PlaceDef[] | null {
  const raw = read<PlaceDef[]>('bussola.lugares-defs.v1');
  if (!Array.isArray(raw)) return null;
  const out: PlaceDef[] = [];
  for (const p of raw as (PlaceDef & { type?: string })[]) {
    if (!p || typeof p.id !== 'string' || typeof p.name !== 'string') continue;
    if (typeof p.icon === 'string' && p.icon && HEX.test(p.color)) { out.push(p); continue; }
    const b = BASIC.find(x => x.icon === LEGACY[p.type ?? '']);
    if (!b) continue;   // nem ícone novo nem tipo antigo conhecido: descarta
    out.push({ id: p.id, name: p.name, iconName: b.icon, icon: b.path, color: b.color, ...(p.address ? { address: p.address } : {}) });
  }
  return out;
}
export const saveDefs = (p: PlaceDef[]) => write('bussola.lugares-defs.v1', p);

/** Vista escolhida à mão; sem escolha, o aparelho decide (ver compassCapable). */
export const loadView = (): 'bussola' | 'perfil' | null => {
  const v = read<string>('bussola.vista.v1');
  return v === 'bussola' || v === 'perfil' ? v : null;
};
export const saveView = (v: 'bussola' | 'perfil') => write('bussola.vista.v1', v);

export const loadName = (): string => {
  const v = read<string>('bussola.nome.v1');
  return typeof v === 'string' ? v.slice(0, 40) : '';
};
export const saveName = (v: string) => write('bussola.nome.v1', v);

/** Foto do perfil (data URL pequena, ~256 px). Vazia = iniciais. */
export const loadAvatar = (): string => {
  const v = read<string>('bussola.avatar.v1');
  return typeof v === 'string' && v.startsWith('data:image/') ? v : '';
};
export const saveAvatar = (v: string) => write('bussola.avatar.v1', v);

/** E-mail para lembretes de prazo (opcional) e a prova de que o dono confirmou, ligada àquele endereço. Ficam só neste aparelho. */
export type Mail = { email: string; proof: string; proofEmail: string };
export const loadMail = (): Mail => {
  const v = read<Partial<Mail>>('bussola.email.v2');
  const t = (x: unknown, n: number) => (typeof x === 'string' ? x.slice(0, n) : '');
  return { email: t(v?.email, 120), proof: t(v?.proof, 100), proofEmail: t(v?.proofEmail, 120) };
};
export const saveMail = (m: Mail) => write('bussola.email.v2', m);
/** Lembretes só valem com a prova daquele mesmo endereço. */
export const mailActive = (m: Mail) => !!m.proof && !!m.email && m.proofEmail.toLowerCase() === m.email.toLowerCase();
/** "Concluir ao chegar" (desligado por padrão): a missão com lugar fecha sozinha quando você chega. */
export const loadAuto = (): boolean => read<boolean>('bussola.autoconcluir.v1') === true;
export const saveAuto = (v: boolean) => write('bussola.autoconcluir.v1', v);
export const loadBooked = (): Record<string, { due: number; ids: string[] }> => {
  const v = read<Record<string, { due: number; ids: string[] }>>('bussola.lembretes.v1');
  return v && typeof v === 'object' ? v : {};
};
/** Cancelamentos que o Resend recusou: tentamos de novo na próxima sincronização. */
export const loadOwed = (): string[] => { const v = read<string[]>('bussola.lembretes.devidos.v1'); return Array.isArray(v) ? v.filter(x => typeof x === 'string') : []; };
export const saveOwed = (v: string[]) => write('bussola.lembretes.devidos.v1', v);
export const saveBooked = (v: Record<string, { due: number; ids: string[] }>) => write('bussola.lembretes.v1', v);

/** Já viu as boas-vindas? */
export const loadSeen = (): boolean => read<boolean>('bussola.intro.v1') === true;
export const saveSeen = () => write('bussola.intro.v1', true);
