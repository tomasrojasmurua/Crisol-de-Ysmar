import type { ElementId } from '../elements';
import { distance, type Vec2 } from '../math/vec2';
import type { GameRules, MechanismSpec, Obstacle } from '../rules';
import { SPELL_WEAVES } from '../spells/catalog';
import type { Weave } from '../weaving/weave';
import type { MatchState, Mechanism } from './state';

/**
 * Los mecanismos de los mapas de la Historia: lo que la magia mueve en el mundo. Una enredadera
 * que se quema con Brasa, un brasero que se enciende, un cristal que se carga con Tormenta, un
 * puente que crece con Raíz, un velo que se abre con Umbra, una puerta que se abre cuando están
 * encendidos sus braseros. El mapa trae su ficha (`MechanismSpec`); la ronda, si está activo.
 *
 * Solo existen si el mapa los trae: en las partidas normales `state.mechanisms` no existe y nada
 * de esto corre.
 */

/** Los mecanismos con que empieza una ronda, o undefined si el mapa no tiene. */
export function createMechanisms(rules: GameRules): Mechanism[] | undefined {
  const specs = rules.map.mechanisms;
  if (!specs || specs.length === 0) return undefined;
  return specs.map((spec, id) => ({ id, on: spec.startsOn ?? false, ticksLeft: 0 }));
}

function specOf(rules: GameRules, mechanism: Mechanism): MechanismSpec | undefined {
  return rules.map.mechanisms?.[mechanism.id];
}

function has(weave: Weave, elements: readonly ElementId[] | undefined): boolean {
  return elements !== undefined && elements.length > 0 && elements.every((e) => weave.includes(e));
}

function turn(state: MatchState, mechanism: Mechanism, on: boolean, spec: MechanismSpec): void {
  if (mechanism.on === on) return;
  mechanism.on = on;
  mechanism.ticksLeft = on ? (spec.holdTicks ?? 0) : 0;
  state.events.push({ type: 'mechanism', id: mechanism.id, on });
}

/**
 * Un hechizo con este tejido toca un círculo del mapa: activa o apaga los mecanismos que pisa.
 * Lo llaman los proyectiles en vuelo, las explosiones y quien lanza junto a un mecanismo.
 */
export function touchMechanisms(
  state: MatchState,
  pos: Vec2,
  radius: number,
  weave: Weave,
  rules: GameRules,
): void {
  const mechanisms = state.mechanisms;
  if (!mechanisms) return;
  for (const mechanism of mechanisms) {
    const spec = specOf(rules, mechanism);
    if (!spec || distance(pos, spec) > radius + spec.radius) continue;
    if (!mechanism.on && has(weave, spec.turnOn)) {
      turn(state, mechanism, true, spec);
    } else if (mechanism.on && has(weave, spec.turnOff)) {
      turn(state, mechanism, false, spec);
    } else if (mechanism.on && spec.holdTicks && has(weave, spec.turnOn)) {
      // Volver a cargarlo le renueva el tiempo.
      mechanism.ticksLeft = spec.holdTicks;
    }
  }
}

/**
 * Un paso de los mecanismos: quien lanzó junto a uno lo toca con su tejido, los que se apagan
 * solos cuentan su tiempo y las puertas miran a sus braseros.
 */
export function updateMechanisms(state: MatchState, rules: GameRules): void {
  const mechanisms = state.mechanisms;
  if (!mechanisms) return;
  for (const event of state.events) {
    if (event.type !== 'release') continue;
    const caster = state.wizards.find((w) => w.id === event.wizardId);
    if (caster) {
      touchMechanisms(
        state,
        caster.pos,
        rules.mechanisms.touchReach,
        SPELL_WEAVES[event.spell],
        rules,
      );
    }
  }
  for (const mechanism of mechanisms) {
    const spec = specOf(rules, mechanism);
    if (!spec || !mechanism.on || mechanism.ticksLeft <= 0) continue;
    mechanism.ticksLeft--;
    if (mechanism.ticksLeft === 0) turn(state, mechanism, false, spec);
  }
  for (const mechanism of mechanisms) {
    const spec = specOf(rules, mechanism);
    const links = spec?.opensWith;
    if (!spec || !links || links.length === 0) continue;
    const open = links.every((id) => mechanisms[id]?.on === true);
    if (open) turn(state, mechanism, true, spec);
    else if (!spec.latch) turn(state, mechanism, false, spec);
  }
}

/** Si un mecanismo corta el paso ahora. */
export function isSolid(spec: MechanismSpec, on: boolean): boolean {
  switch (spec.solid) {
    case 'always':
      return true;
    case 'never':
      return false;
    case 'whileOn':
      return on;
    case 'whileOff':
      return !on;
  }
}

/** Los mecanismos que cortan el paso ahora, como obstáculos. */
export function solidMechanisms(state: MatchState, rules: GameRules): Obstacle[] {
  const found: Obstacle[] = [];
  for (const mechanism of state.mechanisms ?? []) {
    const spec = specOf(rules, mechanism);
    if (spec && isSolid(spec, mechanism.on)) {
      found.push({ x: spec.x, z: spec.z, radius: spec.radius, kind: spec.kind });
    }
  }
  return found;
}
