import type { ChainLink, ChainRules, ElementId, SpellId } from '@crisol/core';
import { COMBOS } from './combos';

/**
 * El premio de las seguidillas del Grimorio (ver `ChainRules`): el remate que pega a tiempo
 * hace más daño y deja sus estados más tiempo, más cuanto más difícil el combo.
 */
export const CHAIN_RULES: ChainRules = {
  // 4 s para rematar después de abrir (alcanza para que descanse un elemento que se repite), y
  // 3 s para que el remate pegue (lo que vuela, o una lluvia).
  windowTicks: 120,
  hitTicks: 90,
  // ★ 20% más de daño, ★★ 30%, ★★★ 45%.
  damageBonus: [0.2, 0.3, 0.45],
  // El primer golpe a cada rival suma al menos esto: ★ 4, ★★ 6, ★★★ 9 de vida.
  minDamage: [4, 6, 9],
  // Un remate que no ataca (moverse, curarse, protegerse): sus elementos descansan ★ 30% menos,
  // ★★ 40%, ★★★ 50%.
  restBonus: [0.3, 0.4, 0.5],
  // Sus estados duran ★ 25% más, ★★ 35%, ★★★ 50%.
  statusBonus: [0.25, 0.35, 0.5],
  links: chainLinks(),
};

/**
 * Cada par de pasos seguidos de un combo del Grimorio que pone el mismo mago: el primero abre y
 * el segundo (un hechizo o cualquiera de un elemento) remata, con el nivel del combo. Quedan
 * fuera las reacciones (ya tienen su premio), los de equipo y los sin confirmar.
 */
function chainLinks(): Partial<Record<SpellId, ChainLink[]>> {
  const links: Partial<Record<SpellId, ChainLink[]>> = {};
  for (const combo of COMBOS) {
    if (combo.reaction || combo.team || combo.unverified) continue;
    for (let i = 0; i + 1 < combo.steps.length; i++) {
      const a = combo.steps[i];
      const b = combo.steps[i + 1];
      if (!a || !b || !('spell' in a) || a.ally || b.ally) continue;
      let to: SpellId | ElementId;
      if ('spell' in b) to = b.spell;
      else if ('element' in b) to = b.element;
      else continue;
      const list = links[a.spell] ?? [];
      list.push({ to, level: combo.level, combo: combo.id });
      links[a.spell] = list;
    }
  }
  return links;
}
