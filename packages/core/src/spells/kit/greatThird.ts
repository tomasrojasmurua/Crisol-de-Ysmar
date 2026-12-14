import { applyStatus } from '../../combat/hit';
import { MARKS } from '../../combat/statuses';
import { placeInArena } from '../../match/obstacles';
import type { GrownTree, Summon, SummonKind } from '../../match/state';
import { add, clampToCircle, distance, perpendicular, scale, type Vec2 } from '../../math/vec2';
import { type CastContext, nextId, payloadFor, placeZone, scorch, summon } from './context';
import { burnTreesAt } from './greatUpdates';
import { groundPoint, targetInCone } from './shared';

function fizzle(ctx: CastContext): void {
  ctx.state.events.push({ type: 'fizzle', wizardId: ctx.caster.id });
}

function pointAhead(ctx: CastContext, range: number) {
  const { state, caster, rules } = ctx;
  return clampToCircle(
    groundPoint(state, caster, ctx.aim, range, rules, ctx.reach),
    rules.arenaRadius - 1,
  );
}

// Mapa vivo.

/**
 * Incendio forestal: un muro de fuego cruzado a la línea de tiro. Quema a quien lo cruza y a los
 * árboles que toca (por el resto de la ronda). Es una hilera de brasas: Marea la apaga.
 */
export function castForestFire(ctx: CastContext): void {
  const { state, caster, rules } = ctx;
  const spell = rules.spells.forestFire;
  const center = pointAhead(ctx, spell.range);
  const side = perpendicular(ctx.aim);
  const count = Math.max(2, Math.ceil(spell.length / (spell.radius * 1.5)));
  for (let i = 0; i < count; i++) {
    const offset = -spell.length / 2 + (spell.length * i) / (count - 1);
    const pos = clampToCircle(add(center, scale(side, offset)), rules.arenaRadius - 1);
    scorch(state, caster.id, caster.team, pos, spell.radius, spell.durationTicks, ctx.weave);
    burnTreesAt(state, pos, spell.radius, rules);
  }
}

/**
 * Las invocaciones chicas y medianas, las que Domar puede quitarle al rival. Las grandes
 * (Gólem, Glaciar, Árbol ancestral, Hongo), el Muñeco vudú y la Planta carnívora (que puede
 * tener a alguien tragado) no se doman.
 */
const TAMEABLE: ReadonlySet<SummonKind> = new Set([
  'wisp',
  'lightningRod',
  'mossGuardian',
  'decoy',
  'wanderingSpark',
  'swarm',
  'shadowTwin',
  'mirage',
  'sentinel',
]);

/**
 * Domar: la invocación rival chica o mediana apuntada pelea para ti un rato y después se
 * deshace; si no hay, la bestia de la jungla apuntada (el Guardián no se doma).
 */
export function castTameBeast(ctx: CastContext): void {
  const { state, caster, rules } = ctx;
  const spell = rules.spells.tameBeast;
  const inCone = (pos: Vec2): boolean => {
    const d = distance(pos, caster.pos);
    if (d > spell.range) return false;
    if (d < 1e-6) return true;
    return (
      ((pos.x - caster.pos.x) * ctx.aim.x + (pos.z - caster.pos.z) * ctx.aim.z) / d >= spell.coneDot
    );
  };
  let pet: Summon | undefined;
  for (const s of state.spells) {
    if (s.kind !== 'summon' || s.team === caster.team || s.hp <= 0) continue;
    if (!TAMEABLE.has(s.summon) || !inCone(s.pos)) continue;
    if (!pet || distance(s.pos, caster.pos) < distance(pet.pos, caster.pos)) pet = s;
  }
  if (pet) {
    pet.ownerId = caster.id;
    pet.team = caster.team;
    pet.targetId = null;
    pet.ticksLeft = Math.min(pet.ticksLeft, spell.durationTicks);
    state.events.push({ type: 'burst', spell: 'tameBeast', pos: pet.pos, radius: 1.2 });
    return;
  }
  const beast = state.beasts.find((b) => !b.guardian && b.hp > 0 && inCone(b.pos));
  if (!beast) {
    fizzle(ctx);
    return;
  }
  beast.tamedBy = caster.id;
  beast.tamedTicks = spell.durationTicks;
  beast.targetId = null;
  beast.aggroTicks = 0;
  state.events.push({ type: 'burst', spell: 'tameBeast', pos: beast.pos, radius: 1.2 });
}

/** Brote de árbol: un árbol nuevo que tapa paso, hechizos y vista hasta el fin de la ronda. */
export function castTreeSprout(ctx: CastContext): void {
  const { state, caster, rules } = ctx;
  const spell = rules.spells.treeSprout;
  const own = state.spells.filter(
    (s): s is GrownTree => s.kind === 'grownTree' && s.ownerId === caster.id,
  );
  if (own.length >= spell.maxPerWizard) {
    const oldest = own[0];
    state.spells = state.spells.filter((s) => s !== oldest);
  }
  const pos = pointAhead(ctx, spell.range);
  state.spells.push({
    kind: 'grownTree',
    id: nextId(state),
    ownerId: caster.id,
    team: caster.team,
    pos,
    radius: spell.radius,
    age: 0,
  });
  state.events.push({ type: 'burst', spell: 'treeSprout', pos, radius: 1.2 });
}

/** Un árbol nuevo crece; si el fuego lo alcanza, se va. */
export function updateGrownTree(tree: GrownTree): boolean {
  if (tree.age < 0) return false;
  tree.age++;
  return true;
}

// Información.

/** Carga estática: el primer rival que te pegue en un rato queda aturdido. */
export function castBarometer(ctx: CastContext): void {
  applyStatus(ctx.state, ctx.caster, 'staticCharge', ctx.caster.id, ctx.rules);
  ctx.state.events.push({ type: 'burst', spell: 'barometer', pos: ctx.caster.pos, radius: 1 });
}

/**
 * Cazador: ves a todos los rivales del mapa y corres más. Además les arranca el Velo: es la
 * respuesta a quien se esconde.
 */
export function castHunter(ctx: CastContext): void {
  const { state, caster, rules } = ctx;
  applyStatus(state, caster, 'hunting', caster.id, rules);
  for (const rival of state.wizards) {
    if (rival.team === caster.team || rival.hp <= 0) continue;
    if (!rival.statuses.veiled && !rival.statuses.shrouded) continue;
    delete rival.statuses.veiled;
    delete rival.statuses.shrouded;
    state.events.push({ type: 'burst', spell: 'hunter', pos: rival.pos, radius: 1 });
  }
}

/** Raíz rastrera: si el rival marcado salta o se teletransporta, queda enraizado al llegar. */
export function castTrack(ctx: CastContext): void {
  const { state, caster, rules } = ctx;
  const spell = rules.spells.track;
  const target = targetInCone(state, caster, ctx.aim, spell.range, spell.coneDot, rules);
  if (target?.kind !== 'wizard') {
    fizzle(ctx);
    return;
  }
  applyStatus(state, target.wizard, 'creeping', caster.id, rules);
  state.events.push({ type: 'burst', spell: 'track', pos: target.wizard.pos, radius: 1 });
}

/** Centinela: un ojo de sombra que mira por tu equipo. */
export function castSentinel(ctx: CastContext): void {
  const { state, caster, rules } = ctx;
  const spell = rules.spells.sentinel;
  // Un solo ojo por mago.
  for (const s of state.spells) {
    if (s.kind === 'summon' && s.summon === 'sentinel' && s.ownerId === caster.id) s.hp = 0;
  }
  const pos = placeInArena(pointAhead(ctx, spell.range), spell.radius, rules);
  summon(ctx, 'sentinel', spell, pos, payloadFor(ctx, 0));
}

// Sigilo.

/** Niebla carmesí: los rivales dentro no ven y tus golpes te curan. */
export function castCrimsonMist(ctx: CastContext): void {
  const { state, caster, rules } = ctx;
  placeZone(ctx, 'crimsonMist', rules.spells.crimsonMist, caster.pos);
  applyStatus(state, caster, 'leeching', caster.id, rules, rules.spells.crimsonMist.durationTicks);
}

/**
 * Lluvia que borra: te quita todas las marcas y rastros, desapareces del minimapa rival y por un
 * rato no te pueden volver a marcar.
 */
export function castErasingRain(ctx: CastContext): void {
  const { state, caster, rules } = ctx;
  for (const id of MARKS) delete caster.statuses[id];
  // La Venganza y el Juramento que otros tienen contra ti se cortan.
  for (const other of state.wizards) {
    for (const id of ['vengeful', 'oath'] as const) {
      if (other.statuses[id]?.targetId === caster.id) delete other.statuses[id];
    }
  }
  // Las marcas que otros te pusieron (Pira, Ahogo, Rayo de enlace) se lavan.
  state.spells = state.spells.filter(
    (s) =>
      !(
        ((s.kind === 'pyre' || s.kind === 'drown') && s.targetId === caster.id) ||
        (s.kind === 'bond' && (s.aId === caster.id || s.bId === caster.id))
      ),
  );
  applyStatus(state, caster, 'unseen', caster.id, rules);
  state.events.push({ type: 'burst', spell: 'erasingRain', pos: caster.pos, radius: 1.5 });
}

/** Espejismo: tres copias tuyas que se mueven como tú. */
export function castMirage(ctx: CastContext): void {
  const { state, caster, rules } = ctx;
  const spell = rules.spells.mirage;
  for (const s of state.spells) {
    if (s.kind === 'summon' && s.summon === 'mirage' && s.ownerId === caster.id) s.hp = 0;
  }
  const forward = ctx.aim;
  const side = { x: -forward.z, z: forward.x };
  const offsets = [
    scale(side, spell.spread),
    scale(side, -spell.spread),
    scale(forward, -spell.spread),
  ];
  for (let slot = 0; slot < spell.count; slot++) {
    const offset = offsets[slot % offsets.length] ?? side;
    const pos = placeInArena(add(caster.pos, offset), rules.wizard.radius, rules);
    summon(ctx, 'mirage', spell, pos, payloadFor(ctx, 0), 0, slot);
  }
  state.events.push({ type: 'burst', spell: 'mirage', pos: caster.pos, radius: 2 });
}

/** Bosque maldito: un bosquecillo que esconde a tu equipo y debilita a los rivales. */
export function castCursedGrove(ctx: CastContext): void {
  const spell = ctx.rules.spells.cursedGrove;
  placeZone(ctx, 'grove', spell, pointAhead(ctx, spell.range));
}

/** Alfombra de musgo: tu equipo dentro se cura, y nadie adentro es invisible. */
export function castMossCarpet(ctx: CastContext): void {
  placeZone(ctx, 'moss', ctx.rules.spells.mossCarpet, ctx.caster.pos);
}

/** Tejido mudo: tu próximo hechizo no muestra tejido ni aviso al rival. */
export function castWeaveIllusion(ctx: CastContext): void {
  applyStatus(ctx.state, ctx.caster, 'disguised', ctx.caster.id, ctx.rules);
}

/** Sombra prestada: el rival apuntado deja de verte. */
export function castBorrowedShadow(ctx: CastContext): void {
  const { state, caster, rules } = ctx;
  const spell = rules.spells.borrowedShadow;
  const target = targetInCone(state, caster, ctx.aim, spell.range, spell.coneDot, rules);
  if (target?.kind !== 'wizard') {
    fizzle(ctx);
    return;
  }
  const victim = target.wizard;
  caster.statuses.shadowed = {
    ticks: rules.statuses.shadowed.ticks,
    sourceId: caster.id,
    targetId: victim.id,
  };
  // Si te tenía fijado, te pierde.
  if (victim.lockTarget === caster.id) victim.lockTarget = null;
}

// Transformaciones.

function transform(ctx: CastContext, form: 'magma' | 'surfing' | 'deepRooted' | 'panther'): void {
  const { state, caster, rules } = ctx;
  applyStatus(state, caster, form, caster.id, rules);
  caster.weave = [];
  if (form === 'deepRooted') {
    caster.leap = null;
    for (const id of ['root', 'slow', 'soaked', 'airborne', 'frozen', 'asleep'] as const) {
      delete caster.statuses[id];
    }
  }
  if (form === 'magma') {
    for (const id of ['root', 'slow', 'soaked'] as const) delete caster.statuses[id];
  }
  state.events.push({ type: 'burst', spell: ctx.spell, pos: caster.pos, radius: 1.3 });
}

/** Forma de magma. */
export function castMagmaForm(ctx: CastContext): void {
  transform(ctx, 'magma');
}

/** Surf. */
export function castSurf(ctx: CastContext): void {
  transform(ctx, 'surfing');
}

/** Raíces profundas. */
export function castDeepRoots(ctx: CastContext): void {
  transform(ctx, 'deepRooted');
}

/** Pantera de sombra. */
export function castShadowPanther(ctx: CastContext): void {
  transform(ctx, 'panther');
}
