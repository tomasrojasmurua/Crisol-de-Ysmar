import { wizardById } from '../match/queries';
import type { GameEvent, MatchState, SpellPayload, Wizard } from '../match/state';
import type { ElementCombo, GameRules, StatusId } from '../rules';
import { DISARMING, HARD_CONTROL, HARMFUL_STATUSES, immuneTo, MARKS } from './statuses';

type HitForm = Extract<GameEvent, { type: 'hit' }>['form'];

/**
 * Aplica un impacto: daño, interacciones entre elementos, robo de vida y estados. Devuelve si
 * llegó (no lo atajó el Ataúd, el Instante, el Cortocircuito ni el Espejo de agua).
 */
export function applyHit(
  state: MatchState,
  target: Wizard,
  sourceId: number,
  payload: SpellPayload,
  rules: GameRules,
  damageScale = 1,
): boolean {
  if (target.hp <= 0) return false;
  if (target.statuses.stasis || target.statuses.halted) {
    state.events.push({ type: 'attacked', targetId: target.id, sourceId });
    return false;
  }
  if (parry(state, target, sourceId, rules)) return false;
  // Espejo de agua: el hechizo rival que te toca vuelve a quien lo lanzó (los proyectiles ya
  // vuelven al tocarte). Un golpe devuelto no rebota otra vez.
  const thrower = target.statuses.mirroring ? wizardById(state, sourceId) : undefined;
  if (thrower && thrower.team !== target.team && thrower.hp > 0) {
    state.events.push({ type: 'attacked', targetId: target.id, sourceId });
    state.events.push({ type: 'zap', from: target.pos, to: thrower.pos });
    if (!thrower.statuses.mirroring) {
      applyHit(state, thrower, target.id, payload, rules, damageScale);
    }
    return false;
  }
  // Carga estática: el primer rival que te pega queda aturdido.
  const charge = target.statuses.staticCharge;
  const striker = charge ? wizardById(state, sourceId) : undefined;
  if (striker && striker.team !== target.team && striker.hp > 0) {
    delete target.statuses.staticCharge;
    applyStatus(state, striker, 'stunned', target.id, rules, rules.statuses.staticCharge.stunTicks);
    striker.channel = null;
    state.events.push({ type: 'zap', from: target.pos, to: striker.pos });
  }
  const combo = comboFor(target, payload, rules);
  // El mejor bono gana (regla 9): si el golpe ya trae Velo o Forja y el blanco tiene Ácido, vale
  // solo el mayor de los dos. El Ácido se multiplica después, así que aquí se compensa.
  const exposed = target.statuses.exposed?.power ?? 1;
  const boost = payload.boost ?? 1;
  const best = exposed > 1 && boost > 1 ? Math.max(exposed, boost) / (exposed * boost) : 1;
  const { level: chain, first } = chainStrike(state, target, sourceId, payload, rules);
  const multiplier = (combo ? combo.damageMultiplier : 1) * best;
  const base = payload.damage * damageScale * multiplier;
  const before = target.hp;
  dealDamage(
    state,
    target,
    sourceId,
    base + chainExtra(base, chain, first, rules),
    payload.form,
    payload.pierce,
  );
  const dealt = before - target.hp;
  const caster = wizardById(state, sourceId);
  if (caster && caster.hp > 0 && caster.mods.lifesteal > 0) {
    healWizard(state, caster, dealt * caster.mods.lifesteal);
  }
  // El remate de una seguidilla deja sus estados más tiempo.
  for (const status of payload.statuses) {
    applyStatus(state, target, status, sourceId, rules, rules.statuses[status].ticks, chain);
  }
  if (combo && target.hp > 0) react(state, target, sourceId, combo, rules);
  // Mojar la Forma de magma la enfría y la termina.
  if (target.statuses.magma && payload.weave[0] === 'marea') {
    delete target.statuses.magma;
    state.events.push({ type: 'burst', spell: 'magmaForm', pos: target.pos, radius: 1.2 });
  }
  return true;
}

/**
 * El nivel del remate de seguidilla que trae este golpe (ver `GameRules.chains`), o 0: es el
 * hechizo que quedó armado, a tiempo y contra un rival. La primera vez que pega a cada rival,
 * lo avisa.
 */
function chainStrike(
  state: MatchState,
  target: Wizard,
  sourceId: number,
  payload: SpellPayload,
  rules: GameRules,
): { readonly level: 0 | 1 | 2 | 3; readonly first: boolean } {
  const none = { level: 0, first: false } as const;
  const caster = wizardById(state, sourceId);
  const chain = caster?.chain;
  if (!caster || !chain || chain.spell !== payload.spell) return none;
  if (caster.team === target.team) return none;
  if (state.tick - chain.tick > rules.chains.hitTicks) return none;
  if (chain.struck.includes(target.id)) return { level: chain.level, first: false };
  chain.struck.push(target.id);
  state.events.push({
    type: 'finisher',
    combo: chain.combo,
    level: chain.level,
    targetId: target.id,
    sourceId,
  });
  return { level: chain.level, first: true };
}

/**
 * El nivel del remate que acaba de lanzar `source` en este mismo paso, si es un rival de
 * `target` (los hechizos que ponen su estado al salir, sin golpe). Lo avisa una vez por rival.
 */
function castChainLevel(
  state: MatchState,
  target: Wizard,
  source: Wizard | undefined,
  rules: GameRules,
): 0 | 1 | 2 | 3 {
  const chain = source?.chain;
  if (!source || !chain || chain.tick !== state.tick || source.team === target.team) return 0;
  if (state.tick - chain.tick > rules.chains.hitTicks) return 0;
  if (!chain.struck.includes(target.id)) {
    chain.struck.push(target.id);
    state.events.push({
      type: 'finisher',
      combo: chain.combo,
      level: chain.level,
      targetId: target.id,
      sourceId: source.id,
    });
  }
  return chain.level;
}

/**
 * El daño de un golpe que no pasa por `applyHit` (el hilo del Drenaje), con el premio si es el
 * remate armado de una seguidilla.
 */
export function withChainBonus(
  state: MatchState,
  target: Wizard,
  sourceId: number,
  payload: SpellPayload,
  damage: number,
  rules: GameRules,
): number {
  const { level, first } = chainStrike(state, target, sourceId, payload, rules);
  return damage + chainExtra(damage, level, first, rules);
}

/**
 * El daño extra de un remate: `damageBonus` del golpe y, en el primero a cada rival, al menos
 * `minDamage` (así también rinde un remate que pega poco). Un golpe sin daño (dormir, atar)
 * no suma: su premio es que el estado dure más.
 */
function chainExtra(base: number, level: 0 | 1 | 2 | 3, first: boolean, rules: GameRules): number {
  if (level === 0 || base <= 0) return 0;
  const extra = base * (rules.chains.damageBonus[level - 1] ?? 0);
  return first ? Math.max(extra, rules.chains.minDamage[level - 1] ?? 0) : extra;
}

/**
 * La reacción que provoca este golpe, si hay: el primer elemento del tejido contra un estado que
 * ya tiene el blanco (empapado + Tormenta, enraizado + Brasa…). Solo una por golpe.
 */
function comboFor(target: Wizard, payload: SpellPayload, rules: GameRules): ElementCombo | null {
  const element = payload.weave[0];
  if (!element) return null;
  for (const combo of rules.interactions.combos) {
    if (combo.element === element && target.statuses[combo.status]) return combo;
  }
  return null;
}

function react(
  state: MatchState,
  target: Wizard,
  sourceId: number,
  combo: ElementCombo,
  rules: GameRules,
): void {
  // Encadenar paga (regla 8): el estado nuevo suma lo que le quedaba al que se consumió. El
  // control duro no: un aturdir de la Conducción dura lo suyo, no lo que quedaba de agua.
  const left = combo.consume ? (target.statuses[combo.status]?.ticks ?? 0) : 0;
  if (combo.consume) delete target.statuses[combo.status];
  for (const effect of combo.applies) {
    const extra = HARD_CONTROL.includes(effect.status) ? 0 : left;
    applyStatus(state, target, effect.status, sourceId, rules, effect.ticks + extra);
  }
  state.events.push({ type: 'combo', combo: combo.id, targetId: target.id, sourceId });
}

export function dealDamage(
  state: MatchState,
  target: Wizard,
  sourceId: number,
  damage: number,
  form: HitForm,
  /** La Llama negra no se detiene en escudos. */
  pierce = false,
  /** Un golpe que ya pasó por la Profundidad o el Injerto: no se vuelve a desviar. */
  settled = false,
): void {
  let amount = damage;
  const s = target.statuses;
  if (amount <= 0 || target.hp <= 0) return;
  if (s.stasis || s.halted || s.untouchable) {
    state.events.push({ type: 'attacked', targetId: target.id, sourceId });
    return;
  }
  if (sworn(state, target, sourceId)) return;
  if (!settled) {
    // El Ácido hace que todo pegue más (una sola vez, aunque el golpe se reparta).
    amount *= s.exposed?.power ?? 1;
    if (divert(state, target, sourceId, amount, form, pierce)) return;
  }
  // Recibir daño rompe el Velo, aunque lo ataje la coraza, y despierta de la Pesadilla.
  delete target.statuses.veiled;
  // Despierta en este paso: el sueño se acaba al avanzar los estados y deja el respiro. El golpe
  // que lo despierta pega más; con Ácido encima, vale solo el mayor de los dos (regla 9).
  if (s.asleep && s.asleep.ticks > 1) {
    const exposed = s.exposed?.power ?? 1;
    amount *= Math.max(exposed, s.asleep.power ?? 1) / exposed;
  }
  if (s.asleep) s.asleep.ticks = 1;
  if (target.shield > 0 && !pierce) {
    const absorbed = Math.min(target.shield, amount);
    target.shield -= absorbed;
    amount -= absorbed;
    if (amount <= 0) {
      state.events.push({ type: 'attacked', targetId: target.id, sourceId });
      return;
    }
  }
  target.damageTaken += amount;
  const before = target.hp;
  target.hp = Math.max(0, target.hp - amount);
  shareWithLink(state, sourceId, before - target.hp);
  leech(state, sourceId, before - target.hp);
  state.events.push({ type: 'hit', targetId: target.id, sourceId, amount, form });
  if (target.hp === 0) {
    target.weave = [];
    target.channel = null;
    target.leap = null;
    state.events.push({ type: 'defeated', wizardId: target.id });
  }
}

/**
 * Cortocircuito: quien está en guardia ataja el primer hechizo rival que lo golpea (no le hace
 * daño ni le pone estados) y deja aturdido a quien lo lanzó. Devuelve si lo atajó.
 */
export function parry(
  state: MatchState,
  target: Wizard,
  sourceId: number,
  rules: GameRules,
): boolean {
  if (!target.statuses.primed) return false;
  const striker = wizardById(state, sourceId);
  if (!striker || striker.team === target.team || striker.hp <= 0) return false;
  delete target.statuses.primed;
  applyStatus(state, striker, 'stunned', target.id, rules, rules.spells.shortCircuit.stunTicks);
  state.events.push({ type: 'attacked', targetId: target.id, sourceId });
  state.events.push({ type: 'zap', from: target.pos, to: striker.pos });
  state.events.push({ type: 'burst', spell: 'shortCircuit', pos: striker.pos, radius: 1 });
  return true;
}

/**
 * Aplica un estado; dura más o menos según los Glifos de quien lo lanzó.
 * `ticks` reemplaza la duración de las reglas, para hechizos con un tiempo propio.
 */
export function applyStatus(
  state: MatchState,
  target: Wizard,
  status: StatusId,
  sourceId: number,
  rules: GameRules,
  ticks: number = rules.statuses[status].ticks,
  /** El nivel del remate de seguidilla que lo pone (lo sabe `applyHit`); 0 si no es uno. */
  chain: 0 | 1 | 2 | 3 = 0,
): void {
  // Dentro del Ataúd helado o detenido en el tiempo no entra ningún estado; con la Purificación
  // o los Mil pasos no entra ninguno dañino.
  if (target.statuses.stasis || target.statuses.halted) {
    return;
  }
  const shielded = target.statuses.warded || target.statuses.untouchable;
  if (shielded && HARMFUL_STATUSES.includes(status)) {
    return;
  }
  if (immuneTo(target, status)) {
    return;
  }
  // Tras la Lluvia que borra, no te pueden volver a marcar.
  if (target.statuses.unseen && MARKS.includes(status) && sourceId !== target.id) {
    return;
  }
  // Recién salido de un control duro, no entra otro (regla 5).
  if (target.statuses.steadfast && HARD_CONTROL.includes(status)) {
    return;
  }
  if (status === 'slow' && rules.interactions.tideExtinguishesBurn) {
    delete target.statuses.burn;
  }
  const source = wizardById(state, sourceId);
  // Con el Hambre de ceniza, las quemaduras duran más.
  const hunger =
    status === 'burn' && target.statuses.ashHunger ? rules.statuses.ashHunger.burnMultiplier : 1;
  // Mal de ojo: el próximo estado dañino que le pone quien lo maldijo dura el doble (salvo los
  // que desarman), y la maldición se gasta.
  const hex = target.statuses.hexed;
  const cursed =
    hex !== undefined &&
    hex.sourceId === sourceId &&
    status !== 'hexed' &&
    HARMFUL_STATUSES.includes(status) &&
    !DISARMING.includes(status);
  if (cursed) delete target.statuses.hexed;
  // El remate de una seguidilla deja sus estados dañinos más tiempo: el que pega (`chain`) o el
  // que lo pone al lanzarse, en el mismo paso (la Pesadilla).
  const level = HARMFUL_STATUSES.includes(status)
    ? chain || castChainLevel(state, target, source, rules)
    : 0;
  const longer = level ? 1 + (rules.chains.statusBonus[level - 1] ?? 0) : 1;
  const duration =
    (source ? source.mods.statusDuration[status] : 1) * hunger * (cursed ? 2 : 1) * longer;
  target.statuses[status] = {
    ticks: Math.max(1, Math.round(ticks * duration)),
    sourceId,
    ...(status === 'exposed' ? { power: rules.statuses.exposed.damageMultiplier } : {}),
    ...(status === 'leeching' ? { power: rules.statuses.leeching.lifesteal } : {}),
    ...(status === 'depth' ? { power: rules.statuses.depth.spreadTicks } : {}),
    ...(status === 'grafted' ? { power: rules.statuses.grafted.share } : {}),
    ...(status === 'burn' ? { power: rules.statuses.burn.healMultiplier } : {}),
    ...(status === 'asleep' ? { power: rules.statuses.asleep.wakeMultiplier } : {}),
    ...(status === 'linked' ? { power: rules.statuses.linked.selfShare } : {}),
  };
}

/** Niebla carmesí: quien la lanzó se cura con parte de lo que pega. */
function leech(state: MatchState, sourceId: number, dealt: number): void {
  if (dealt <= 0) return;
  const source = wizardById(state, sourceId);
  const share = source?.statuses.leeching?.power;
  if (!source || source.hp <= 0 || share === undefined) return;
  healWizard(state, source, dealt * share);
}

/** Vínculo vital: lo que pega quien está vinculado cura lo mismo a su aliado vivo más cercano. */
function shareWithLink(state: MatchState, sourceId: number, dealt: number): void {
  if (dealt <= 0) return;
  const source = wizardById(state, sourceId);
  if (!source?.statuses.linked) return;
  let best: Wizard | undefined;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const ally of state.wizards) {
    if (ally === source || ally.team !== source.team || ally.hp <= 0) continue;
    const d = Math.hypot(ally.pos.x - source.pos.x, ally.pos.z - source.pos.z);
    if (d < bestDistance) {
      best = ally;
      bestDistance = d;
    }
  }
  if (best) healWizard(state, best, dealt);
  else healWizard(state, source, dealt * (source.statuses.linked.power ?? 0));
}

/**
 * Cura a un mago hasta su máximo. Con la Podredumbre, la curación le hace daño en su lugar.
 * Toda curación pasa por aquí.
 */
export function healWizard(
  state: MatchState,
  wizard: Wizard,
  amount: number,
  /** Una cura que ya viene de un Injerto: no se vuelve a pasar. */
  tapped = false,
): void {
  if (amount <= 0 || wizard.hp <= 0) return;
  const rot = wizard.statuses.rotting;
  if (rot) {
    dealDamage(state, wizard, rot.sourceId, amount, 'mark', true, true);
    return;
  }
  // Quien arde se cura menos (regla 8): la respuesta básica de Brasa a la curación.
  const burning = wizard.statuses.burn?.power;
  const before = wizard.hp;
  wizard.hp = Math.min(wizard.maxHp, wizard.hp + amount * (burning ?? 1));
  // Con el Injerto de un rival encima, lo que te curas lo cura también a él.
  const tap = wizard.statuses.tapped;
  const tapper = tap && !tapped ? wizardById(state, tap.sourceId) : undefined;
  if (tapper) healWizard(state, tapper, wizard.hp - before, true);
}

/** Juramento: quien juró y su marcado no se pueden hacer daño. */
function sworn(state: MatchState, target: Wizard, sourceId: number): boolean {
  if (target.statuses.oath?.targetId === sourceId) return true;
  const source = wizardById(state, sourceId);
  return source?.statuses.oath?.targetId === target.id;
}

/**
 * La Profundidad reparte el golpe en el tiempo y el Injerto lo divide con el aliado unido.
 * Devuelve true si el golpe ya se resolvió por otro camino.
 */
function divert(
  state: MatchState,
  target: Wizard,
  sourceId: number,
  amount: number,
  form: HitForm,
  pierce: boolean,
): boolean {
  const depth = target.statuses.depth;
  if (depth?.power) {
    const ticks = Math.max(1, Math.round(depth.power));
    state.spells.push({
      kind: 'deferred',
      id: state.nextEntityId++,
      ownerId: sourceId,
      team: wizardById(state, sourceId)?.team ?? -1,
      targetId: target.id,
      perTick: amount / ticks,
      ticksLeft: ticks,
    });
    return true;
  }
  const graft = target.statuses.grafted;
  const partner = graft ? wizardById(state, graft.targetId ?? null) : undefined;
  if (graft && partner && partner.hp > 0 && partner.statuses.grafted?.targetId === target.id) {
    const share = graft.power ?? 0.5;
    dealDamage(state, partner, sourceId, amount * share, form, pierce, true);
    dealDamage(state, target, sourceId, amount * (1 - share), form, pierce, true);
    return true;
  }
  return false;
}
