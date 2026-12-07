import type { ExamLines } from '@crisol/content';
import type { GameEvent } from '@crisol/core';

/** En qué está la partida del examen, visto desde el maestro. */
type Stage = 'playing' | 'intermission' | 'choosing' | 'waiting' | 'finished';

/**
 * El maestro en el examen del tutorial, tu primera partida de verdad: dice algo la primera vez
 * que pasa cada cosa nueva (empezar, elegir un Glifo, la muerte súbita), una sola vez cada una.
 * Solo decide qué decir; mostrarlo es de la interfaz.
 */
export class ExamCoach {
  private readonly said = new Set<keyof ExamLines>();

  constructor(private readonly lines: ExamLines) {}

  /** Cada paso de la partida: al empezar a jugar y cuando llega la muerte súbita. */
  onStep(events: readonly GameEvent[], stage: Stage): string | null {
    if (stage === 'playing' && this.once('start')) return this.lines.start;
    for (const event of events) {
      if (event.type === 'phase' && event.phase === 'sudden' && this.once('sudden')) {
        return this.lines.sudden;
      }
    }
    return null;
  }

  /** Cada cuadro: la primera vez que se abre la elección de Glifo entre rondas. */
  onFrame(stage: Stage): string | null {
    if (stage === 'choosing' && this.once('glyph')) return this.lines.glyph;
    return null;
  }

  /** Si no se dijo todavía; desde ahora, sí. */
  private once(key: keyof ExamLines): boolean {
    if (this.said.has(key)) return false;
    this.said.add(key);
    return true;
  }
}
