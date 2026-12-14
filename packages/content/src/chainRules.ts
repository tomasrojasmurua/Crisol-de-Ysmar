import {
  type ChainLink,
  type ChainRules,
  type ElementId,
  type SpellId,
  TICK_RATE,
} from '@crisol/core';
import { COMBOS, type Combo } from './combos';

/**
 * El premio de las seguidillas del Grimorio (ver `ChainRules`): el remate que pega a tiempo
 * hace más daño y deja sus estados más tiempo, más cuanto más difícil el combo.
 */
export const CHAIN_RULES: ChainRules = {
  // 2 s para rematar después de abrir: el remate usa otros elementos, así que sale enseguida.
  // Y 3 s para que el remate pegue (lo que vuela, o una lluvia).
  windowTicks: 60,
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

const percent = (fraction: number): string => `${Math.round(fraction * 100)}%`;
const seconds = (ticks: number): string => `${String(ticks / TICK_RATE).replace('.', ',')} s`;

/**
 * El premio de una seguidilla como lo cuenta el Grimorio, con los números de las reglas. null si
 * no tiene: las reacciones (tienen el suyo), las de equipo y las sin confirmar.
 */
export function chainRewardText(combo: Combo, rules: ChainRules = CHAIN_RULES): string | null {
  const rewarded = Object.values(rules.links).some((list) =>
    list?.some((link) => link.combo === combo.id),
  );
  if (!rewarded) return null;
  const i = combo.level - 1;
  const damage = rules.damageBonus[i] ?? 0;
  const least = rules.minDamage[i] ?? 0;
  const status = rules.statusBonus[i] ?? 0;
  const rest = rules.restBonus[i] ?? 0;
  return (
    `Remate a tiempo (${seconds(rules.windowTicks)}): pega ${percent(damage)} más (al menos ${least}) ` +
    `y sus estados duran ${percent(status)} más. Si no ataca, sus elementos descansan ${percent(rest)} menos.`
  );
}
