import { applyStatus, dealDamage, healWizard, withChainBonus } from '../../combat/hit';
import {
  breakConcentration,
  concentrationBroken,
  HARMFUL_STATUSES,
  SPRING_CLEANSES,
} from '../../combat/statuses';
import { wizardById } from '../../match/queries';
import type { Current, MatchState, Obsidian, Tether, ThornRush, Zone } from '../../match/state';
import { add, distance, dot, length, scale, sub } from '../../math/vec2';
import type { GameRules } from '../../rules';
import { TICK_RATE } from '../../sim/fixedStep';
import { sightBlocked } from '../sight';
import { hitArea } from './shared';

/**
 * Suelo encantado: el fuego quema y la Ventisca frena a los rivales que lo pisan, las Esporas
 * los debilitan y el Vaho les traba el tejido. El Manantial y la Lluvia de vida curan a los
 * aliados (la Lluvia además los limpia) y la Fuente termal les apura el tejido.
 * Devuelve false cuando se apaga.
 */
export function updateZone(state: MatchState, zone: Zone, rules: GameRules): boolean {
  for (const wizard of state.wizards) {
    if (wizard.hp <= 0 || wizard.leap) continue;
    if (distance(wizard.pos, zone.pos) > zone.radius + rules.wizard.radius) continue;
    const ally = wizard.team === zone.team;
    switch (zone.effect) {
      case 'spring':
        if (ally) {
          // Primero limpia (también la quemadura, que corta la cura), después cura.
          for (const id of SPRING_CLEANSES) delete wizard.statuses[id];
          healWizard(state, wizard, rules.spells.spring.healPerSecond / TICK_RATE);
        }
        break;
      case 'healingRain':
        if (ally) {
          healWizard(state, wizard, rules.spells.healingRain.healPerSecond / TICK_RATE);
          for (const id of HARMFUL_STATUSES) delete wizard.statuses[id];
        }
        break;
      case 'hotSpring':
        if (ally) applyStatus(state, wizard, 'quickened', zone.ownerId, rules);
        break;
      case 'crimsonMist':
        // Los rivales dentro de la niebla no ven más que lo que tienen pegado.
        if (!ally) applyStatus(state, wizard, 'blind', zone.ownerId, rules, 6);
        break;
      case 'grove':
        if (ally) applyStatus(state, wizard, 'shrouded', zone.ownerId, rules);
        else applyStatus(state, wizard, 'weak', zone.ownerId, rules);
        break;
      case 'moss':
        // La Alfombra de musgo cura a tu equipo y no deja a nadie invisible adentro.
        if (ally) healWizard(state, wizard, rules.spells.mossCarpet.healPerSecond / TICK_RATE);
        delete wizard.statuses.veiled;
        delete wizard.statuses.shrouded;
        break;
      case 'mist':
        // El Vaho frena a los rivales y apaga las quemaduras de tu equipo.
        if (ally) delete wizard.statuses.burn;
        else applyStatus(state, wizard, 'sluggish', zone.ownerId, rules);
        break;
      default:
        if (!ally) applyStatus(state, wizard, ZONE_STATUS[zone.effect], zone.ownerId, rules);
    }
  }
  return --zone.ticksLeft > 0;
}

const ZONE_STATUS = { burn: 'burn', blizzard: 'slow', spores: 'weak', mist: 'sluggish' } as const;

/**
 * La Corriente: apura a los aliados que van a favor del río y empapa a los rivales dentro (muy
 * lentos, y Tormenta o Raíz encima reaccionan: Conducción y Lodazal).
 */
export function updateCurrent(state: MatchState, current: Current, rules: GameRules): boolean {
  for (const wizard of state.wizards) {
    if (wizard.hp <= 0 || wizard.leap) continue;
    const offset = sub(wizard.pos, current.origin);
    const along = dot(offset, current.dir);
    const across = Math.abs(offset.x * current.dir.z - offset.z * current.dir.x);
    if (along < 0 || along > current.length || across > current.halfWidth) continue;
    if (wizard.team !== current.team) {
      applyStatus(state, wizard, 'soaked', current.ownerId, rules, rules.spells.current.soakTicks);
    } else if (dot(wizard.moveInput, current.dir) > 0.3) {
      applyStatus(state, wizard, 'haste', current.ownerId, rules);
    }
  }
  return --current.ticksLeft > 0;
}

/** Un brote de espinas por intervalo, cada uno más lejos en la línea. */
export function updateThornRush(state: MatchState, rush: ThornRush, rules: GameRules): boolean {
  if (--rush.ticksToNext > 0) return true;
  const spell = rules.spells.thornRush;
  rush.bursts++;
  const pos = add(rush.origin, scale(rush.dir, spell.spacing * rush.bursts));
  if (length(pos) > rules.arenaRadius) return false;
  hitArea(state, rush.ownerId, rush.team, pos, spell.radius, rush.payload, 'thornRush', rules);
  rush.ticksToNext = spell.intervalTicks;
  return rush.bursts < spell.bursts;
}

/** El hilo del Drenaje: roba vida cada paso hasta cortarse por distancia, vista o tiempo. */
export function updateTether(state: MatchState, tether: Tether, rules: GameRules): boolean {
  const caster = wizardById(state, tether.ownerId);
  const target = wizardById(state, tether.targetId);
  if (!caster || !target || caster.hp <= 0 || target.hp <= 0) return false;
  if (concentrationBroken(caster)) return breakConcentration(state, caster);
  if (distance(caster.pos, target.pos) > rules.spells.drain.breakRange) return false;
  if (sightBlocked(state, caster.pos, target.pos, caster.team, rules)) return false;
  const before = target.hp;
  const damage = tether.payload.damage / TICK_RATE;
  const amount = withChainBonus(state, target, caster.id, tether.payload, damage, rules);
  dealDamage(state, target, caster.id, amount, tether.payload.form);
  healWizard(state, caster, (before - target.hp) * rules.spells.drain.lifesteal);
  return --tether.ticksLeft > 0;
}

/** Obsidiana: la coraza estalla cuando se rompe o cuando se acaba el tiempo. */
export function updateObsidian(state: MatchState, obsidian: Obsidian, rules: GameRules): boolean {
  const wearer = wizardById(state, obsidian.ownerId);
  if (!wearer || wearer.hp <= 0) return false;
  if (wearer.shield > 0 && --obsidian.ticksLeft > 0) return true;
  wearer.shield = 0;
  const radius = rules.spells.obsidian.blastRadius;
  hitArea(state, wearer.id, wearer.team, wearer.pos, radius, obsidian.payload, 'obsidian', rules);
  return false;
}
