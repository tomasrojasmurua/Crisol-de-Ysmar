import { HIGHLIGHT_RULES } from '@crisol/content';
import {
  createHighlightTracker,
  type GameEvent,
  type HighlightTracker,
  type MatchState,
  recordHighlights,
} from '@crisol/core';

/**
 * La Ráfaga: tus golpes seguidos a rivales, contados en vivo mientras los encadenas. Es la misma
 * cuenta de la mejor jugada (sin pausas de más de 2 s, de a lo más 5 s; ver
 * `packages/core/src/match/highlights.ts`), así la ráfaga que ves crecer es la que puede salir
 * como jugada de la ronda. Cuenta hechizos, no golpes: un Huracán que pega varias veces es uno.
 *
 * Solo lee los eventos que ya llegan a cada celular: no toca la partida ni la red.
 */

/** Desde cuántos hechizos se ve el contador en vivo. */
export const BURST_LIVE_SPELLS = 2;
/** Desde cuántos hechizos una ráfaga terminada se celebra en dorado. */
export const BURST_CELEBRATE_SPELLS = 3;
/** Desde cuánto daño la ráfaga de otro mago sale en los avisos de la partida. */
export const BURST_ANNOUNCE_DAMAGE = 100;

export interface BurstSnapshot {
  readonly wizardId: number;
  readonly spells: number;
  readonly damage: number;
}

export interface BurstStep {
  /** Tu ráfaga en curso, o null si no hay ninguna. */
  readonly live: BurstSnapshot | null;
  /** Ráfagas que terminaron en este paso (tuyas y de otros). */
  readonly finished: readonly BurstSnapshot[];
}

export class BurstMeter {
  private tracker: HighlightTracker = createHighlightTracker(HIGHLIGHT_RULES);
  /** Lo último visto de cada ráfaga abierta: cuando se cierra, eso es lo que hizo. */
  private readonly seen = new Map<number, BurstSnapshot & { readonly start: number }>();
  private round = -1;

  /** Una partida nueva, o una ronda nueva: lo abierto se olvida sin celebrarse. */
  reset(): void {
    this.tracker = createHighlightTracker(HIGHLIGHT_RULES);
    this.seen.clear();
  }

  onStep(
    events: readonly GameEvent[],
    state: MatchState,
    playerId: number,
    round: number,
  ): BurstStep {
    if (round !== this.round) {
      this.round = round;
      this.reset();
    }
    recordHighlights(this.tracker, { ...state, events: [...events] });
    const finished: BurstSnapshot[] = [];
    for (const [id, last] of this.seen) {
      // Se cerró, o pasó de 5 s y siguió como otra ráfaga (empezó en otro paso).
      if (this.tracker.open.get(id)?.startTick !== last.start) {
        this.seen.delete(id);
        finished.push({ wizardId: last.wizardId, spells: last.spells, damage: last.damage });
      }
    }
    let live: BurstSnapshot | null = null;
    for (const [id, play] of this.tracker.open) {
      // Los hechizos que salieron antes del último golpe (lo lanzado después no pegó todavía).
      const spells = play.releases.filter((r) => r.tick <= play.lastTick).length;
      const snapshot = {
        wizardId: id,
        spells: Math.max(1, spells),
        damage: Math.round(play.damage),
      };
      this.seen.set(id, { ...snapshot, start: play.startTick });
      if (id === playerId) live = snapshot;
    }
    return { live, finished };
  }
}
