import { applyHit, applyStatus } from '../../combat/hit';
import { breakConcentration, concentrationBroken, HARMFUL_STATUSES } from '../../combat/statuses';
import { beastStats, damageBeast } from '../../match/beasts';
import { placeInArena } from '../../match/obstacles';
import { wizardById } from '../../match/queries';
import type { MatchState, Stream, Wizard } from '../../match/state';
import {
  add,
  clampToCircle,
  dot,
  length,
  normalize,
  perpendicular,
  scale,
  sub,
  type Vec2,
} from '../../math/vec2';
import type { GameRules } from '../../rules';
import { dismantleInArea } from '../clash';
import { wallBetween } from '../sight';
import { undoInArea } from '../undo';
import { type CastContext, nextId, payloadFor, placeStrike, placeZone } from './context';
import { groundPoint, placedAt } from './shared';

/**
 * Chorro: el agua sale hacia donde miras mientras dura, y puedes girarla. Empuja, moja y apaga lo
 * de Brasa que toca (regla 3: Marea empuja). Mientras sale vas lento, y si te aturden se corta.
 */
export function castSplash(ctx: CastContext): void {
  const { state, caster, aim, rules } = ctx;
  const spell = rules.spells.splash;
  state.spells = state.spells.filter((s) => !(s.kind === 'stream' && s.ownerId === caster.id));
  state.spells.push({
    kind: 'stream',
    id: nextId(state),
    ownerId: caster.id,
    team: caster.team,
    dir: aim,
    durationTicks: spell.durationTicks,
    ticksLeft: spell.durationTicks,
    cooldown: spell.intervalTicks,
    touched: [],
    payload: payloadFor(ctx, spell.damage),
  });
  const stream = state.spells[state.spells.length - 1];
  applyStatus(state, caster, 'streaming', caster.id, rules, spell.durationTicks);
  // El primer pulso sale enseguida.
  if (stream?.kind === 'stream') pulse(state, stream, caster, rules);
}

/** Avanza el Chorro: sigue a donde mira quien lo lanza y pega en cada pulso. */
export function updateStream(state: MatchState, stream: Stream, rules: GameRules): boolean {
  const owner = wizardById(state, stream.ownerId);
  if (!owner || owner.hp <= 0) return false;
  if (concentrationBroken(owner)) {
    delete owner.statuses.streaming;
    return breakConcentration(state, owner);
  }
  stream.dir = owner.facing;
  if (--stream.cooldown <= 0) {
    stream.cooldown = rules.spells.splash.intervalTicks;
    pulse(state, stream, owner, rules);
  }
  if (--stream.ticksLeft > 0) return true;
  delete owner.statuses.streaming;
  return false;
}

function pulse(state: MatchState, stream: Stream, owner: Wizard, rules: GameRules): void {
  const spell = rules.spells.splash;
  const from = owner.pos;
  const to = add(from, scale(stream.dir, spell.range));
  const inCone = (pos: Vec2, reach: number): boolean => {
    const offset = sub(pos, from);
    const d = length(offset);
    if (d > spell.range + reach) return false;
    return d < 0.01 || dot(normalize(offset), stream.dir) >= spell.coneDot;
  };
  // Lo de Brasa que toca se apaga (o se debilita, si tiene más elementos), una vez cada cosa. A
  // los proyectiles los alcanza también un poco antes de que lleguen.
  const half = spell.range / 2;
  const middle = add(from, scale(stream.dir, half));
  const weave = stream.payload.weave;
  dismantleInArea(state, stream.team, weave, middle, half, rules, stream.touched);
  undoInArea(state, stream.team, weave, from, to, 0.8, rules, stream.touched);
  for (const wizard of state.wizards) {
    if (wizard.team === stream.team || wizard.hp <= 0 || wizard.statuses.stasis) continue;
    if (!inCone(wizard.pos, rules.wizard.radius)) continue;
    if (wallBetween(state, from, wizard.pos, stream.team)) continue;
    applyHit(state, wizard, owner.id, stream.payload, rules);
    applyStatus(state, wizard, 'soaked', owner.id, rules, spell.soakTicks);
    // Empujar no corta lo que esté canalizando; solo lo aleja.
    const away = normalize(sub(wizard.pos, from), stream.dir);
    wizard.pos = placeInArena(add(wizard.pos, scale(away, spell.push)), rules.wizard.radius, rules);
  }
  for (const beast of state.beasts) {
    if (inCone(beast.pos, beastStats(beast, rules).radius)) {
      damageBeast(state, beast, owner.id, stream.payload.damage, rules);
    }
  }
}

/** Géiser: marca un punto; tras el aviso, brota y levanta por los aires a quien siga encima. */
export function castGeyser(ctx: CastContext): void {
  const { state, caster, rules } = ctx;
  const spell = rules.spells.geyser;
  const pos = groundPoint(state, caster, ctx.aim, spell.range, rules, ctx.reach);
  placeStrike(
    ctx,
    clampToCircle(pos, rules.arenaRadius),
    spell,
    'lift',
    payloadFor(ctx, spell.damage),
  );
}

/** Ataúd helado: te encierras en hielo; nada te daña ni te afecta, y sales limpio. */
export function castIceCoffin(ctx: CastContext): void {
  const { caster, rules } = ctx;
  for (const id of HARMFUL_STATUSES) {
    // La bendición, la Savia y el Velo se quedan; el silencio también, que el hielo no lo cura.
    if (id !== 'silenced') delete caster.statuses[id];
  }
  caster.leap = null;
  caster.statuses.stasis = { ticks: rules.statuses.stasis.ticks, sourceId: caster.id };
}

/** Corriente: un río que sale de tus pies hacia donde apuntas. */
export function castCurrent(ctx: CastContext): void {
  const { state, caster, rules } = ctx;
  const spell = rules.spells.current;
  state.spells.push({
    kind: 'current',
    id: nextId(state),
    ownerId: caster.id,
    team: caster.team,
    origin: caster.pos,
    dir: ctx.aim,
    length: spell.length,
    halfWidth: spell.halfWidth,
    weave: ctx.weave,
    durationTicks: spell.durationTicks,
    ticksLeft: spell.durationTicks,
  });
}

/** Muro de hielo: un muro corto delante tuyo que solo frena a los rivales y sus proyectiles. */
export function castIceWall(ctx: CastContext): void {
  const { state, caster, rules } = ctx;
  const spell = rules.spells.iceWall;
  state.spells.push({
    kind: 'wall',
    id: nextId(state),
    ownerId: caster.id,
    team: caster.team,
    center:
      ctx.reach === undefined
        ? add(caster.pos, scale(ctx.aim, spell.autoDistance))
        : placedAt(ctx, spell.distance),
    along: perpendicular(ctx.aim),
    halfLength: spell.halfLength,
    thickness: spell.thickness,
    solid: false,
    passable: false,
    durationTicks: spell.durationTicks,
    ticksLeft: spell.durationTicks,
    payload: payloadFor(ctx, 0),
  });
}

/** Manantial: una fuente a tus pies que cura a ti y a tus aliados mientras estén dentro. */
export function castSpring(ctx: CastContext): void {
  const { rules } = ctx;
  const spell = rules.spells.spring;
  placeZone(ctx, 'spring', spell, placedAt(ctx, spell.range));
}
