import { applyHit } from '../../combat/hit';
import { HARMFUL_STATUSES } from '../../combat/statuses';
import { beastStats, damageBeast } from '../../match/beasts';
import {
  add,
  clampToCircle,
  dot,
  length,
  normalize,
  perpendicular,
  scale,
  sub,
} from '../../math/vec2';
import { type CastContext, nextId, payloadFor, placeStrike, placeZone } from './context';
import { groundPoint, placedAt } from './shared';

/** Salpicón: un abanico de agua que moja y frena a todo lo que hay delante. */
export function castSplash(ctx: CastContext): void {
  const { state, caster, aim, rules } = ctx;
  const spell = rules.spells.splash;
  const payload = payloadFor(ctx, spell.damage, ['slow']);
  const inCone = (pos: { x: number; z: number }, reach: number): boolean => {
    const offset = sub(pos, caster.pos);
    const d = length(offset);
    return d <= spell.range + reach && (d < 0.01 || dot(normalize(offset), aim) >= spell.coneDot);
  };
  state.events.push({
    type: 'burst',
    spell: 'splash',
    pos: add(caster.pos, scale(aim, spell.range / 2)),
    radius: spell.range / 2,
  });
  for (const wizard of state.wizards) {
    if (wizard.team === caster.team || wizard.hp <= 0) continue;
    if (inCone(wizard.pos, rules.wizard.radius)) applyHit(state, wizard, caster.id, payload, rules);
  }
  for (const beast of state.beasts) {
    if (inCone(beast.pos, beastStats(beast, rules).radius)) {
      damageBeast(state, beast, caster.id, payload.damage, rules);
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
