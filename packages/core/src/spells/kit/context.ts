import type {
  MatchState,
  SpellPayload,
  StrikeEffect,
  Summon,
  SummonKind,
  Wizard,
  ZoneEffect,
} from '../../match/state';
import type { Vec2 } from '../../math/vec2';
import type { GameRules, StatusId } from '../../rules';
import type { Weave } from '../../weaving/weave';
import type { SpellId } from '../catalog';
import { empowerPayload, spellPayload } from '../payload';

/** Todo lo que necesita un hechizo para salir. */
export interface CastContext {
  readonly state: MatchState;
  readonly caster: Wizard;
  readonly spell: SpellId;
  /** El tejido completo: un tejido de 3 sin Gran hechizo usa el de sus dos primeros. */
  readonly weave: Weave;
  /** Dirección ya resuelta (la elegida o hacia el objetivo). */
  readonly aim: Vec2;
  readonly rules: GameRules;
  /** Multiplicador extra de daño, como el de salir del Velo. */
  readonly bonus: number;
  /** Parte del daño base que lleva (la copia del Eco ardiente pega la mitad); sin esto, todo. */
  readonly damageScale?: number;
  /** Hasta dónde lo dejaste en el suelo, de 0 a 1 (arrastrando ✦); sin esto, como siempre. */
  readonly reach?: number;
}

/** Arma el paquete del hechizo con los Glifos, la Esencia y las bendiciones de quien lanza. */
export function payloadFor(
  ctx: CastContext,
  damage: number,
  statuses: readonly StatusId[] = [],
  blastRadius = 0,
): SpellPayload {
  const scaled = damage * (ctx.damageScale ?? 1);
  const base = spellPayload(ctx.spell, ctx.weave, scaled, statuses, blastRadius);
  return empowerPayload(base, ctx.caster, ctx.rules, ctx.bonus);
}

export function nextId(state: MatchState): number {
  return state.nextEntityId++;
}

/** Deja un efecto en el suelo, a cierta distancia en la dirección apuntada (0: a tus pies). */
export function placeZone(
  ctx: CastContext,
  effect: ZoneEffect,
  spell: { readonly range: number; readonly radius: number; readonly durationTicks: number },
  pos: Vec2,
): void {
  const { state, caster } = ctx;
  state.spells.push({
    kind: 'zone',
    id: nextId(state),
    ownerId: caster.id,
    team: caster.team,
    pos,
    radius: spell.radius,
    effect,
    weave: ctx.weave,
    durationTicks: spell.durationTicks,
    ticksLeft: spell.durationTicks,
  });
}

/** Invoca algo que vive un rato y se puede destruir a golpes. */
export function summon(
  ctx: CastContext,
  kind: SummonKind,
  spell: { readonly hp: number; readonly radius: number; readonly durationTicks: number },
  pos: Vec2,
  payload: SpellPayload,
  cooldown = 0,
  slot = 0,
): Summon {
  const { state, caster } = ctx;
  const created: Summon = {
    kind: 'summon',
    summon: kind,
    id: nextId(state),
    ownerId: caster.id,
    team: caster.team,
    pos,
    facing: ctx.aim,
    hp: spell.hp,
    maxHp: spell.hp,
    radius: spell.radius,
    durationTicks: spell.durationTicks,
    ticksLeft: spell.durationTicks,
    cooldown,
    targetId: null,
    slot,
    payload,
  };
  state.spells.push(created);
  return created;
}

/** Marca un golpe con aviso: un círculo, o una línea si se da `line`. */
export function placeStrike(
  ctx: CastContext,
  pos: Vec2,
  spell: { readonly radius: number; readonly delayTicks: number },
  effect: StrikeEffect,
  payload: SpellPayload,
  line: { readonly dir: Vec2; readonly length: number } | null = null,
): void {
  const { state, caster } = ctx;
  state.spells.push({
    kind: 'strike',
    id: nextId(state),
    ownerId: caster.id,
    team: caster.team,
    pos,
    radius: spell.radius,
    line,
    delayTicks: spell.delayTicks,
    ticksLeft: spell.delayTicks,
    effect,
    payload,
  });
}

/** Deja el suelo ardiendo un rato: lo pisa el Paso de ascuas y quema a los rivales. */
export function scorch(
  state: MatchState,
  ownerId: number,
  team: number,
  pos: Vec2,
  radius: number,
  ticks: number,
  weave: Weave,
): void {
  state.spells.push({
    kind: 'zone',
    id: nextId(state),
    ownerId,
    team,
    pos,
    radius,
    effect: 'burn',
    weave,
    durationTicks: ticks,
    ticksLeft: ticks,
  });
}
