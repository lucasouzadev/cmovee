import { bearingTo, distTo, type Pos } from './geo';
import type { Located, Place } from './missions';

/** Onde estou antes do 1º sinal do GPS. */
export const start: Pos = { x: 0, y: 0 };

export const locate = (list: Place[], me: Pos): Located[] =>
  list.map(p => ({ ...p, bearing: bearingTo(me, p), distance: distTo(me, p) }));
