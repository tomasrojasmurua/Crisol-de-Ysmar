import type { Outcome } from '../ui/ResultScreen';
import { type MatchRead, READ_EXTRAS } from './MatchReading';
import type { Counsel } from './mentorAdvice';

/**
 * Lo que tu maestro recuerda de tus últimas partidas: cómo terminaron y lo que vio en cada una
 * (`MatchRead`), y el último consejo que te dio (vale hasta la próxima partida). Con eso distingue
 * una mala tarde de una estrategia que te gana una y otra vez.
 * Se guarda en `crisol.maestro` (viaja en el respaldo como toda clave `crisol.*`).
 */
const STORAGE_KEY = 'crisol.maestro';

/** Cuántas partidas recuerda. */
export const REMEMBERED_MATCHES = 5;
/** Desde qué parte del daño que recibiste una clase de hechizo es "lo que te ganó". */
export const THREAT_SHARE = 1 / 3;
/** Menos daño que esto en una partida no dice nada de cómo te ganaron. */
const THREAT_MIN_TAKEN = 30;
/** Cuántas derrotas por lo mismo ya son un patrón, no casualidad. */
export const PATTERN_LOSSES = 2;

export interface RememberedMatch {
  readonly outcome: Outcome;
  readonly read: MatchRead;
}

/** La clase de hechizo que más daño te hizo, si pasa de un tercio (y hubo daño de verdad). */
export function mainThreat(
  read: MatchRead,
): { readonly job: string; readonly share: number } | null {
  if (read.taken < THREAT_MIN_TAKEN) return null;
  const [job, amount] = Object.entries(read.byJob)
    .filter(([j]) => j !== 'other')
    .sort((a, b) => b[1] - a[1])[0] ?? ['', 0];
  const share = amount / read.taken;
  return job && share > THREAT_SHARE ? { job, share } : null;
}

/**
 * Una clase de hechizo que te ganó en varias de tus últimas derrotas: ahí el maestro deja de
 * hablar de una partida y habla de una estrategia que no sabes responder.
 */
export function repeatedThreat(matches: readonly RememberedMatch[]): string | null {
  const counts = new Map<string, number>();
  for (const match of matches) {
    if (match.outcome !== 'loss') continue;
    const threat = mainThreat(match.read);
    if (threat) counts.set(threat.job, (counts.get(threat.job) ?? 0) + 1);
  }
  const [job, times] = [...counts].sort((a, b) => b[1] - a[1])[0] ?? ['', 0];
  return job && times >= PATTERN_LOSSES ? job : null;
}

export class MentorMemory {
  private list: RememberedMatch[];
  private last: Counsel | null;

  constructor() {
    const saved = load();
    this.list = saved.matches;
    this.last = saved.counsel;
  }

  /** El consejo de tu última partida (el que se ve en el resultado y en el libro). */
  get counsel(): Counsel | null {
    return this.last;
  }

  /** Las últimas partidas, de la más vieja a la más nueva. */
  get recent(): readonly RememberedMatch[] {
    return this.list;
  }

  /** Suma una partida terminada (el entrenamiento no cuenta) y su consejo. */
  add(outcome: Outcome, read: MatchRead, counsel: Counsel | null = null): void {
    this.list = [...this.list, { outcome, read }].slice(-REMEMBERED_MATCHES);
    this.last = counsel;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ matches: this.list, counsel: this.last }));
    } catch {
      // Sin almacenamiento: el maestro recuerda solo esta visita.
    }
  }
}

function load(): { matches: RememberedMatch[]; counsel: Counsel | null } {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
    const box = (saved && typeof saved === 'object' ? saved : {}) as Record<string, unknown>;
    const raw = Array.isArray(saved) ? saved : box.matches;
    const c = box.counsel as Counsel | null | undefined;
    const counsel =
      c && typeof c === 'object' && typeof c.key === 'string' && typeof c.line === 'string'
        ? c
        : null;
    if (!Array.isArray(raw)) return { matches: [], counsel };
    const matches = raw
      .filter(
        (m): m is RememberedMatch =>
          !!m &&
          typeof m === 'object' &&
          ['win', 'loss', 'draw'].includes((m as RememberedMatch).outcome) &&
          typeof (m as RememberedMatch).read?.taken === 'number' &&
          typeof (m as RememberedMatch).read?.byJob === 'object',
      )
      .slice(-REMEMBERED_MATCHES)
      // Las partidas guardadas antes de que el maestro mirara el daño hecho, los escudos y las
      // seguidillas traen ceros ahí.
      .map((m) => ({ ...m, read: { ...READ_EXTRAS, ...m.read } }));
    return { matches, counsel };
  } catch {
    return { matches: [], counsel: null };
  }
}
