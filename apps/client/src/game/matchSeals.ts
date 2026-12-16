import { SEALS, type SealData, type SealId } from '@crisol/content';

/** Lo que cuenta para los sellos de un mago, sacado de su cuadro del resultado. */
export interface SealStats {
  readonly interrupts: number;
  readonly reactions: number;
  /** Hechizos distintos que lanzó. */
  readonly variety: number;
  /** Segundos que tuvo atados a sus rivales. */
  readonly control: number;
  readonly beasts: number;
}

const VALUE: Readonly<Record<SealId, (s: SealStats) => number>> = {
  reader: (s) => s.interrupts,
  alchemist: (s) => s.reactions,
  weaver: (s) => s.variety,
  anchor: (s) => s.control,
  hunter: (s) => s.beasts,
};

/**
 * Reparte los sellos de la partida: cada uno a quien tuvo la cifra más alta (los empatados lo
 * comparten), si llegó al mínimo. Con un solo mago no hay con quién compararse: no hay sellos.
 * Devuelve, para cada mago en el mismo orden, sus sellos.
 */
export function matchSeals(players: readonly SealStats[]): SealData[][] {
  const seals: SealData[][] = players.map(() => []);
  if (players.length < 2) return seals;
  for (const seal of SEALS) {
    const value = VALUE[seal.id];
    const top = Math.max(...players.map(value));
    if (top < seal.min) continue;
    players.forEach((player, i) => {
      if (value(player) === top) seals[i]?.push(seal);
    });
  }
  return seals;
}
