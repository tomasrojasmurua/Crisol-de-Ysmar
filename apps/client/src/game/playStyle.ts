import { SPELL_INTENTS, type SpellIntent } from '@crisol/content';
import type { SpellId } from '@crisol/core';

/**
 * Tu estilo de juego, leído de todo lo que lanzaste: qué parte va a cada uso (Daño, Control,
 * Cura, Apoyo, Movimiento) y una frase con el mismo vocabulario que el Grimorio usa para la
 * tríada ("Atar y castigar").
 */

export const STYLE_INTENTS: readonly SpellIntent[] = [
  'damage',
  'control',
  'heal',
  'support',
  'movement',
];

/** Desde qué parte de tus lanzamientos un uso cuenta como parte de tu estilo. */
const PRESENT = 0.12;
/** Desde qué parte el control manda aunque no pegues. */
const DOMINANT = 0.35;

export interface PlayStyle {
  /** La parte de tus lanzamientos que va a cada uso (suman 1). */
  readonly shares: Readonly<Record<SpellIntent, number>>;
  readonly phrase: string;
}

export function playStyle(spells: Readonly<Partial<Record<SpellId, number>>>): PlayStyle | null {
  const totals: Record<SpellIntent, number> = {
    damage: 0,
    control: 0,
    heal: 0,
    support: 0,
    movement: 0,
  };
  let all = 0;
  for (const [spell, n] of Object.entries(spells) as [SpellId, number][]) {
    const intent = SPELL_INTENTS[spell];
    if (!intent || !(n > 0)) continue;
    totals[intent] += n;
    all += n;
  }
  if (all === 0) return null;
  const shares = Object.fromEntries(
    STYLE_INTENTS.map((intent) => [intent, totals[intent] / all]),
  ) as Record<SpellIntent, number>;
  const has = (share: number): boolean => share >= PRESENT;
  const damage = has(shares.damage);
  const control = has(shares.control);
  const move = has(shares.movement);
  const keep = has(shares.heal + shares.support);
  let phrase: string;
  if (!damage && !control) phrase = 'Aguantar sin atacar';
  else if (control && damage && !move && !keep) phrase = 'Atar y castigar';
  else if (shares.control >= DOMINANT && !damage) phrase = 'Dominar el campo';
  else if (keep && damage) phrase = 'Aguantar y responder';
  else if (move && damage) phrase = control ? 'Entrar, atar y salir' : 'Golpear y moverse';
  else if (move) phrase = 'Escurridizo y molesto';
  else if (keep) phrase = 'Frenar y aguantar';
  else phrase = 'Pegar primero y fuerte';
  return { shares, phrase };
}
