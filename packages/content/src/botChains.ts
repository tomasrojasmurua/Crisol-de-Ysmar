import type { ElementId, SpellId } from '@crisol/core';
import { BOT_COMBOS } from './botCombos';
import { COMBOS } from './combos';

/**
 * Las seguidillas que sabe preparar el Maestro: después de cada hechizo, qué lo remata (un
 * hechizo justo, o cualquiera de un elemento). Salen de los combos del Grimorio (cada par de
 * pasos seguidos que pone el mismo mago, sin los de equipo ni los sin confirmar) y de las
 * combinaciones que encontró el autojuego (`BOT_COMBOS`). La IA las prueba en su copia del
 * duelo y solo las usa si le resultan.
 */
export const BOT_CHAINS: Readonly<Partial<Record<SpellId, readonly (SpellId | ElementId)[]>>> =
  buildChains();

function buildChains(): Partial<Record<SpellId, (SpellId | ElementId)[]>> {
  const chains: Partial<Record<SpellId, (SpellId | ElementId)[]>> = {};
  const add = (from: SpellId, to: SpellId | ElementId): void => {
    const list = chains[from] ?? [];
    if (!list.includes(to)) list.push(to);
    chains[from] = list;
  };
  for (const combo of COMBOS) {
    if (combo.team || combo.unverified) continue;
    for (let i = 0; i + 1 < combo.steps.length; i++) {
      const a = combo.steps[i];
      const b = combo.steps[i + 1];
      if (!a || !b || !('spell' in a) || a.ally || b.ally) continue;
      if ('spell' in b) add(a.spell, b.spell);
      else if ('element' in b) add(a.spell, b.element);
    }
  }
  for (const [from, list] of Object.entries(BOT_COMBOS)) {
    for (const to of list ?? []) add(from as SpellId, to);
  }
  return chains;
}
