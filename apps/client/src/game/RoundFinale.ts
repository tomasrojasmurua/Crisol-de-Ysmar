import type { EntityId, GameEvent } from '@crisol/core';

/** Lo que dura el cierre de una ronda, en segundos, antes de la pausa o del resultado. */
export const FINALE_SECONDS = 1.8;
/** La velocidad de lo que se ve en lo más lento del cierre (un cuarto). */
export const FINALE_SLOWEST = 0.25;
/** Hasta cuándo dura lo más lento, en segundos desde el último golpe. */
const SLOW_UNTIL = 0.7;
/** Cuándo vuelve del todo a la velocidad normal. */
const NORMAL_FROM = 1.3;

/**
 * La velocidad de lo que se ve a `seconds` del último golpe: un cuarto al principio y de vuelta
 * a la normal, de a poco, antes de que termine el cierre.
 */
export function finaleTimeScale(seconds: number): number {
  if (seconds <= SLOW_UNTIL) return FINALE_SLOWEST;
  if (seconds >= NORMAL_FROM) return 1;
  const t = (seconds - SLOW_UNTIL) / (NORMAL_FROM - SLOW_UNTIL);
  const eased = t * t * (3 - 2 * t);
  return FINALE_SLOWEST + (1 - FINALE_SLOWEST) * eased;
}

/**
 * El cierre de una ronda: un momento corto tras el último golpe para entender qué pasó antes de
 * la pausa o del resultado. Lo que se ve va en cámara lenta, la cámara mira al que cayó y el
 * letrero dice quién se llevó la ronda.
 *
 * Es solo de este celular: la simulación y la Sala ya terminaron la ronda; aquí solo se decide
 * cuánto esperar y a qué velocidad dibujar.
 */
export class RoundFinale {
  /** Quién pegó último a cada uno en la ronda. */
  private readonly lastHitBy = new Map<EntityId, EntityId>();
  private fallen: { readonly id: EntityId; readonly by: EntityId | null } | null = null;
  /** Segundos desde que empezó el cierre; null si no hay cierre en curso ni terminado. */
  private seconds: number | null = null;

  /** Una ronda nueva: se olvida quién cayó y no hay cierre. */
  reset(): void {
    this.lastHitBy.clear();
    this.fallen = null;
    this.seconds = null;
  }

  /** Anota quién pegó a quién y quién cayó último. */
  onStep(events: readonly GameEvent[]): void {
    for (const event of events) {
      if (event.type === 'hit') this.lastHitBy.set(event.targetId, event.sourceId);
      else if (event.type === 'defeated') {
        const by = this.lastHitBy.get(event.wizardId);
        this.fallen = {
          id: event.wizardId,
          by: by !== undefined && by !== event.wizardId ? by : null,
        };
      }
    }
  }

  /** Empieza el cierre (si ya empezó, no vuelve a empezar). */
  start(): void {
    this.seconds ??= 0;
  }

  get started(): boolean {
    return this.seconds !== null;
  }

  /** El cierre está en curso: todavía no toca la pausa ni el resultado. */
  get running(): boolean {
    return this.seconds !== null && this.seconds < FINALE_SECONDS;
  }

  /** Avanza el cierre con el tiempo real (no el lento). */
  advance(deltaSeconds: number): void {
    if (this.seconds !== null) this.seconds += deltaSeconds;
  }

  /** A qué velocidad se dibuja: 1 fuera del cierre. */
  get timeScale(): number {
    return this.running ? finaleTimeScale(this.seconds ?? 0) : 1;
  }

  /**
   * A quién mira la cámara durante el cierre, siguiendo a `subjectId`: al último que cayó o, si
   * el que cayó es el mismo que sigue la cámara, a quien lo derribó. Null fuera del cierre.
   */
  focusFor(subjectId: EntityId): EntityId | null {
    if (!this.running || !this.fallen) return null;
    return this.fallen.id === subjectId ? this.fallen.by : this.fallen.id;
  }
}
