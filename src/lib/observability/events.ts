// The closed list of product events (docs/analytics.md). Properties are enums, numbers or booleans:
// never a mission title, note, place name, coordinate, e-mail or anything the person typed.

export interface EventProps {
  app_opened: { standalone: boolean; native: boolean };
  mission_created: { source: 'form' | 'quick'; priority: 1 | 2 | 3; has_place: boolean; has_rules: boolean };
  mission_completed: { quit: boolean; by_arrival: boolean; on_time: boolean };
  reminder_scheduled: { ok: boolean; missions: number };
  observability_test: Record<string, never>;
}

export type EventName = keyof EventProps;

/** The screen as a path of fixed words: view, map and the top sheet kind. Never an id. */
export function screenPath(view: string, mapOpen: boolean, sheet: string | undefined): string {
  return `/${mapOpen ? 'mapa' : view}${sheet ? `/${sheet}` : ''}`;
}
