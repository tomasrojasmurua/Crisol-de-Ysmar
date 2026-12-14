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
import { type CastContext, nextId, payloadFor } from './context';
import { groundPoint } from './shared';

/** Catapulta de raíz: una raíz te lanza en arco por encima de todo; al caer, enraízas. */
export function castRootCatapult(ctx: CastContext): void {
  const spell = ctx.rules.spells.rootCatapult;
  ctx.caster.leap = {
    ticksLeft: spell.durationTicks,
    step: scale(ctx.aim, spell.distance / spell.durationTicks),
    trail: null,
    landing: payloadFor(ctx, spell.damage),
  };
}

/** Siembra: seis trampas al instante, una al centro y las demás alrededor. */
export function castSowing(ctx: CastContext): void {
  const { state, caster, rules } = ctx;
  const spell = rules.spells.sowing;
  // Una sola siembra por mago: la nueva reemplaza a la anterior.
  state.spells = state.spells.filter(
    (s) => !(s.kind === 'trap' && s.ownerId === caster.id && !s.friendly),
  );
  const center = clampToCircle(
    groundPoint(state, caster, ctx.aim, spell.range, rules, ctx.reach),
    rules.arenaRadius - 1,
  );
  const payload = payloadFor(ctx, spell.damage);
  const around = spell.count - 1;
  // Las de alrededor giran con la puntería, así se ven igual en todos los celulares.
  const forward = ctx.aim;
  const side = { x: -forward.z, z: forward.x };
  for (let i = 0; i < spell.count; i++) {
    let pos = center;
    if (i > 0) {
      const angle = ((i - 1) / around) * Math.PI * 2;
      const offset = add(
        scale(forward, Math.cos(angle) * spell.spread),
        scale(side, Math.sin(angle) * spell.spread),
      );
      pos = clampToCircle(add(center, offset), rules.arenaRadius - 1);
    }
    state.spells.push({
      kind: 'trap',
      id: nextId(state),
      ownerId: caster.id,
      team: caster.team,
      pos,
      radius: spell.radius,
      armTicks: spell.armTicks,
      friendly: false,
      ticksLeft: spell.durationTicks,
      payload,
    });
  }
}

/** Anillo de zarzas: un círculo de espinas ardientes; nadie entra ni sale caminando. */
export function castThornRing(ctx: CastContext): void {
  const { state, caster, rules } = ctx;
  const spell = rules.spells.thornRing;
  const pos = clampToCircle(
    groundPoint(state, caster, ctx.aim, spell.range, rules, ctx.reach),
    rules.arenaRadius,
  );
  state.spells.push({
    kind: 'thornRing',
    id: nextId(state),
    ownerId: caster.id,
    team: caster.team,
    pos,
    radius: spell.radius,
    durationTicks: spell.durationTicks,
    ticksLeft: spell.durationTicks,
    payload: payloadFor(ctx, 0, ['burn']),
  });
}

/** Un árbol o una creación de Raíz tuya por donde se puede entrar o salir. */
interface Gate {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
}

/** Los árboles del mapa y tus creaciones de Raíz: Muralla, Guardián, Hongo, Árbol, Brote. */
function gates(ctx: CastContext): Gate[] {
  const { state, caster, rules } = ctx;
  const found: Gate[] = rules.map.obstacles.filter((o) => o.kind === 'tree');
  for (const s of state.spells) {
    if (s.ownerId !== caster.id) continue;
    if (s.kind === 'wall' && s.solid) {
      found.push({ x: s.center.x, z: s.center.z, radius: s.thickness });
    } else if (s.kind === 'summon' && s.payload.weave[0] === 'raiz') {
      found.push({ x: s.pos.x, z: s.pos.z, radius: s.radius });
    } else if (s.kind === 'grownTree') {
      found.push({ x: s.pos.x, z: s.pos.z, radius: s.radius });
    }
  }
  return found;
}

/**
 * Paso entre árboles: entras en un árbol o en una creación de Raíz tuya y sales por otra, la más
 * alineada con la puntería. Si no hay por dónde, avanzas 8 m bajo tierra.
 */
export function castTreeStride(ctx: CastContext): void {
  const { state, caster, rules } = ctx;
  const spell = rules.spells.treeStride;
  const all = gates(ctx);
  const entry = nearestGate(all, caster.pos, spell.entryRange);
  let exit: Gate | null = null;
  let bestScore = spell.coneDot;
  if (entry) {
    for (const gate of all) {
      if (gate === entry) continue;
      const d = distance(gate, caster.pos);
      if (d > spell.range || d < entry.radius + 1) continue;
      // La más alineada con la puntería; a igual dirección, la más lejana.
      const score = dot(normalize(sub(gate, caster.pos)), ctx.aim) + d / 1000;
      if (score > bestScore) {
        exit = gate;
        bestScore = score;
      }
    }
  }
  const from = caster.pos;
  // Sales del lado que da hacia donde ibas.
  const out = exit
    ? add(exit, scale(ctx.aim, exit.radius + rules.wizard.radius + 0.1))
    : add(from, scale(ctx.aim, spell.fallbackDistance));
  caster.pos = placeInArena(out, rules.wizard.radius, rules);
  caster.leap = null;
  state.events.push({
    type: 'blink',
    spell: 'treeStride',
    wizardId: caster.id,
    from,
    to: caster.pos,
  });
}

function nearestGate(all: readonly Gate[], pos: Vec2, reach: number): Gate | null {
  let best: Gate | null = null;
  let bestGap = reach;
  for (const gate of all) {
    const gap = distance(gate, pos) - gate.radius;
    if (gap <= bestGap) {
      best = gate;
      bestGap = gap;
    }
  }
  return best;
}
