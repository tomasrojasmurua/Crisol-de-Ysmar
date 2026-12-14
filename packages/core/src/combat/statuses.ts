import { wizardById } from '../match/queries';
import type { MatchState, Wizard } from '../match/state';
import { distance } from '../math/vec2';
import { type GameRules, STATUS_IDS, type StatusId } from '../rules';
import { TICK_RATE } from '../sim/fixedStep';
import { applyStatus, dealDamage, healWizard } from './hit';

/**
 * Los estados que hacen daño o estorban: el Ataúd helado y la Purificación los quitan,
 * y no entran mientras dura la Purificación.
 */
export const HARMFUL_STATUSES: readonly StatusId[] = [
  'burn',
  'slow',
  'root',
  'curse',
  'airborne',
  'frozen',
  'asleep',
  'soaked',
  'silenced',
  'weak',
  'blind',
  'sluggish',
  'exposed',
  'combusting',
  'plague',
  'tracked',
  'stunned',
  'scalded',
  'brambled',
  'dazzled',
  'grounded',
  'ashHunger',
  'hexed',
  'rotting',
  'robbed',
  'forgetful',
  'muted',
  'tapped',
  'creeping',
];

/**
 * Lo que el Sifón le roba a un rival sin Esencia, del más valioso al menos: refuerzos que lleva
 * encima y le sirven igual a quien se los quita. Quedan fuera los que dependen de dónde se está
 * (Hoguera, Fuente termal), las formas y lo que ataja proyectiles (el dardo ni llegaría).
 */
export const STEALABLE_STATUSES: readonly StatusId[] = [
  'rebirth',
  'forged',
  'echoing',
  'empowered',
  'thorny',
  'emberSeed',
  'depth',
  'regen',
  'warded',
  'staticCharge',
  'dewy',
  'propelled',
  'leeching',
  'hunting',
];

/**
 * Limpiarse se teje (regla 4 del combate): el agua del Manantial le quita a quien está dentro los
 * estados que molestan pero no desarman. Lo que desarma (aturdir, dormir, silenciar, congelar)
 * no se limpia: mientras dura no se teje nada.
 */
export const SPRING_CLEANSES: readonly StatusId[] = [
  'burn',
  'slow',
  'root',
  'curse',
  'soaked',
  'weak',
  'blind',
  'exposed',
  'combusting',
  'plague',
  'rotting',
  'hexed',
  'tapped',
  'creeping',
];

/**
 * El control duro: aturdido, dormido, congelado o detenido en el tiempo. Al salir de uno queda un
 * respiro (`steadfast`, regla 5 del combate) en que no entra otro.
 */
export const HARD_CONTROL: readonly StatusId[] = ['stunned', 'asleep', 'frozen', 'halted'];

/** Las marcas que un rival te pone encima: la Lluvia que borra las lava y no deja que vuelvan. */
export const MARKS: readonly StatusId[] = ['tracked', 'ashHunger', 'oath', 'hexed', 'creeping'];

/** Lo que desarma: el Mal de ojo no lo alarga. */
export const DISARMING: readonly StatusId[] = ['stunned', 'asleep', 'silenced', 'frozen'];

/** Raíz rastrera: quien la tiene y llega de un salto o un teletransporte queda enraizado. */
export function snareOnArrival(state: MatchState, wizard: Wizard, rules: GameRules): void {
  const mark = wizard.statuses.creeping;
  if (!mark || wizard.hp <= 0) return;
  delete wizard.statuses.creeping;
  applyStatus(state, wizard, 'root', mark.sourceId, rules, rules.statuses.creeping.rootTicks);
  state.events.push({ type: 'burst', spell: 'track', pos: wizard.pos, radius: 1.2 });
}

/** Da el respiro a quien acaba de salir de un control duro. */
export function grantRespite(wizard: Wizard, rules: GameRules): void {
  wizard.statuses.steadfast = { ticks: rules.statuses.steadfast.ticks, sourceId: wizard.id };
}

/**
 * Lo que no le entra a una forma: el magma no se frena ni se enraíza. Las Raíces profundas ya
 * están quietas, pero un control duro sí les entra y las arranca.
 */
const IMMUNE: Partial<Record<StatusId, readonly StatusId[]>> = {
  magma: ['slow', 'root', 'soaked'],
  deepRooted: ['root', 'slow', 'soaked'],
};

export function immuneTo(wizard: Wizard, status: StatusId): boolean {
  for (const [form, list] of Object.entries(IMMUNE) as [StatusId, readonly StatusId[]][]) {
    if (wizard.statuses[form] && list.includes(status)) return true;
  }
  return false;
}

/** Avanza un paso los estados de un mago: quemadura y maldición hacen daño en el tiempo. */
export function tickStatuses(state: MatchState, wizard: Wizard, rules: GameRules): void {
  const burn = wizard.statuses.burn;
  if (burn) {
    const before = wizard.hp;
    dealDamage(
      state,
      wizard,
      burn.sourceId,
      rules.statuses.burn.damagePerSecond / TICK_RATE,
      'projectile',
    );
    // Hambre de ceniza: lo que quema cura a quien lo marcó.
    const hunter =
      wizard.statuses.ashHunger && wizardById(state, wizard.statuses.ashHunger.sourceId);
    if (hunter && hunter.hp > 0) healWizard(state, hunter, before - wizard.hp);
  }
  const curse = wizard.statuses.curse;
  if (curse) {
    const amount = Math.min(wizard.hp, rules.statuses.curse.damagePerSecond / TICK_RATE);
    dealDamage(state, wizard, curse.sourceId, amount, 'mark');
    const caster = wizardById(state, curse.sourceId);
    if (caster && caster.hp > 0) {
      healWizard(state, caster, amount * rules.statuses.curse.lifesteal);
    }
  }
  const plague = wizard.statuses.plague;
  if (plague) {
    const spec = rules.statuses.plague;
    dealDamage(state, wizard, plague.sourceId, spec.damagePerSecond / TICK_RATE, 'mark');
    spreadPlague(state, wizard, plague.sourceId, plague.ticks, spec.spreadRadius);
  }
  if (wizard.statuses.regen && wizard.hp > 0) {
    healWizard(state, wizard, rules.statuses.regen.healPerSecond / TICK_RATE);
  }
  // Escaldado, ningún escudo le dura.
  if (wizard.statuses.scalded) wizard.shield = 0;
  for (const id of STATUS_IDS) {
    const status = wizard.statuses[id];
    if (status && --status.ticks <= 0) {
      delete wizard.statuses[id];
      if (HARD_CONTROL.includes(id)) grantRespite(wizard, rules);
    }
  }
}

/**
 * Por los aires, en el Ataúd helado, congelado, dormido, aturdido o detenido en el tiempo,
 * un mago no se mueve ni teje.
 */
export function canAct(wizard: Wizard): boolean {
  const s = wizard.statuses;
  return !s.airborne && !s.stasis && !s.frozen && !s.asleep && !s.stunned && !s.halted;
}

/**
 * Concentración (regla 2 del combate): lo que sigue atado a un mago después de lanzarlo (Lluvia
 * de fuego, Drenaje, Ahogo, Inmolación, Relámpago guiado) se corta si lo aturden, lo duermen, lo
 * congelan, lo levantan por los aires o lo detienen en el tiempo. Silenciar o empujar no lo corta.
 */
export function concentrationBroken(wizard: Wizard): boolean {
  const s = wizard.statuses;
  return !!(s.stunned || s.asleep || s.frozen || s.airborne || s.halted);
}

/** Corta lo que un mago mantenía y avisa que se apagó. */
export function breakConcentration(state: MatchState, wizard: Wizard): false {
  state.events.push({ type: 'fizzle', wizardId: wizard.id });
  return false;
}

/** Silenciado, se puede mover pero no tejer ni lanzar. */
export function canWeave(wizard: Wizard): boolean {
  const s = wizard.statuses;
  // Hecho ola o pantera, no se teje.
  return canAct(wizard) && !s.silenced && !s.surfing && !s.panther;
}

export function moveMultiplier(wizard: Wizard, rules: GameRules): number {
  const s = wizard.statuses;
  // Quien dirige el Relámpago guiado se queda quieto.
  if (s.root || s.deepRooted || s.steering || !canAct(wizard)) {
    return 0;
  }
  let multiplier = wizard.statuses.slow ? rules.statuses.slow.moveMultiplier : 1;
  if (wizard.statuses.soaked) {
    multiplier = Math.min(multiplier, rules.statuses.soaked.moveMultiplier);
  }
  if (wizard.statuses.haste) {
    multiplier *= rules.statuses.haste.moveMultiplier;
  }
  if (s.hunting) multiplier *= rules.statuses.hunting.moveMultiplier;
  if (s.magma) multiplier *= rules.statuses.magma.moveMultiplier;
  if (s.surfing) multiplier *= rules.statuses.surfing.moveMultiplier;
  if (s.panther) multiplier *= rules.statuses.panther.moveMultiplier;
  if (s.streaming) multiplier *= rules.statuses.streaming.moveMultiplier;
  if (wizard.channel) {
    multiplier *= rules.wizard.channelMoveMultiplier;
  }
  return multiplier;
}

/**
 * La Plaga salta a los rivales de quien la lanzó que se acerquen al enfermo, con el tiempo
 * que a este le queda: así se apaga sola y no rebota para siempre entre dos.
 */
function spreadPlague(
  state: MatchState,
  carrier: Wizard,
  sourceId: number,
  ticksLeft: number,
  radius: number,
): void {
  const source = wizardById(state, sourceId);
  const team = source ? source.team : -1;
  for (const other of state.wizards) {
    if (other === carrier || other.hp <= 0 || other.team === team) continue;
    if (other.statuses.plague || other.statuses.stasis || other.statuses.warded) continue;
    if (distance(other.pos, carrier.pos) > radius) continue;
    other.statuses.plague = { ticks: ticksLeft, sourceId };
  }
}
