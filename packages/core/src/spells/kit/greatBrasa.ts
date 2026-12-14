import { placeInArena } from '../../match/obstacles';
import {
  add,
  clampToCircle,
  distance,
  dot,
  normalize,
  scale,
  sub,
  type Vec2,
} from '../../math/vec2';
import { launch } from './brasa';
import { type CastContext, nextId, payloadFor, placeStrike, scorch } from './context';
import { groundPoint } from './shared';

/** Meteoro: tras un aviso largo cae del cielo; pega muy fuerte y el cráter queda ardiendo. */
export function castMeteor(ctx: CastContext): void {
  const { state, caster, rules } = ctx;
  const spell = rules.spells.meteor;
  const pos = clampToCircle(
    groundPoint(state, caster, ctx.aim, spell.range, rules, ctx.reach),
    rules.arenaRadius,
  );
  placeStrike(ctx, pos, spell, 'scorch', payloadFor(ctx, spell.damage, ['burn']));
}

/** Lluvia de fuego: por un rato, cae fuego sobre cada rival cercano que se mueva. */
export function castFireRain(ctx: CastContext): void {
  const { state, caster, rules } = ctx;
  const spell = rules.spells.fireRain;
  // Una sola lluvia por mago: la nueva reemplaza a la anterior.
  state.spells = state.spells.filter((s) => !(s.kind === 'fireRain' && s.ownerId === caster.id));
  state.spells.push({
    kind: 'fireRain',
    id: nextId(state),
    ownerId: caster.id,
    team: caster.team,
    ticksLeft: spell.durationTicks,
    // La primera andanada cae enseguida.
    cooldown: 1,
    payload: payloadFor(ctx, spell.damage),
  });
}

/** Llama negra: un proyectil que atraviesa muros, escudos, invocaciones y árboles. */
export function castBlackFlame(ctx: CastContext): void {
  const spell = ctx.rules.spells.blackFlame;
  launch(ctx, spell, { ...payloadFor(ctx, spell.damage), pierce: true }, 'pierce');
}

/**
 * Paso de ascuas: vas a cualquier fuego tuyo a 15 m (suelo ardiendo, Hoguera o Chispas errantes),
 * el más alineado con la puntería. Si no hay ninguno, saltas 6 m y dejas fuego en los dos lados.
 */
export function castEmberStride(ctx: CastContext): void {
  const { state, caster, rules } = ctx;
  const spell = rules.spells.emberStride;
  let best: { pos: Vec2; score: number } | null = null;
  for (const s of state.spells) {
    const fire =
      (s.kind === 'zone' && s.effect === 'burn') ||
      (s.kind === 'field' && s.mode === 'bonfire') ||
      (s.kind === 'summon' && s.summon === 'wanderingSpark');
    if (!fire || s.ownerId !== caster.id) continue;
    const d = distance(s.pos, caster.pos);
    if (d > spell.range || d < 1) continue;
    // Gana el fuego más alineado con la puntería; a igual dirección, el más lejano.
    const score = dot(normalize(sub(s.pos, caster.pos)), ctx.aim) + d / 1000;
    if (!best || score > best.score) best = { pos: s.pos, score };
  }
  const from = caster.pos;
  const to = best ? best.pos : add(from, scale(ctx.aim, spell.fallbackDistance));
  caster.pos = placeInArena(to, rules.wizard.radius, rules);
  caster.leap = null;
  if (!best) {
    const { scorchRadius, scorchTicks } = spell;
    scorch(state, caster.id, caster.team, from, scorchRadius, scorchTicks, ctx.weave);
    scorch(state, caster.id, caster.team, caster.pos, scorchRadius, scorchTicks, ctx.weave);
  }
  state.events.push({
    type: 'blink',
    spell: 'emberStride',
    wizardId: caster.id,
    from,
    to: caster.pos,
  });
}

/** Cometa negro: si el proyectil acierta, te lleva junto al rival y lo silencia. */
export function castDarkComet(ctx: CastContext): void {
  const spell = ctx.rules.spells.darkComet;
  launch(ctx, spell, payloadFor(ctx, spell.damage, ['silenced']), 'pull');
}
