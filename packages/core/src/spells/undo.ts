import { opposingOf } from '../elements';
import type { EntityId, MatchState, SpellEntity } from '../match/state';
import {
  add,
  distanceToSegment,
  normalize,
  perpendicular,
  scale,
  segmentDistance,
  type Vec2,
} from '../math/vec2';
import type { GameRules } from '../rules';
import type { Weave } from '../weaving/weave';

/**
 * Los opuestos se apagan, en todo (regla 1 del combate). Lo que un hechizo deja en el campo
 * (proyectiles, olas, zonas, ríos, trampas, muros y lo que la cuarta tanda deja en el suelo) se
 * deshace cuando lo toca un hechizo rival cuyo primer elemento es opuesto al suyo: con igual o
 * más elementos lo deshace; con menos, lo debilita (le quita la mitad de lo que le queda).
 *
 * Lo tocan las áreas: un cono o una explosión al lanzarse, la explosión de un proyectil, un golpe
 * que cae del cielo y las olas que avanzan. Un proyectil en vuelo no toca el suelo: solo deshace
 * otros proyectiles (`clash.ts`) y el muro en que choca.
 */
export type UndoableEntity = Extract<
  SpellEntity,
  { kind: 'projectile' | 'sweeper' | 'wall' | 'zone' | 'current' | 'trap' | 'field' | 'thornRing' }
>;

const UNDOABLE = new Set<SpellEntity['kind']>([
  'projectile',
  'sweeper',
  'wall',
  'zone',
  'current',
  'trap',
  'field',
  'thornRing',
]);

export function isUndoable(spell: SpellEntity): spell is UndoableEntity {
  return UNDOABLE.has(spell.kind);
}

/** Si algo ya fue deshecho y debe salir del campo en este paso. */
export function wasUndone(spell: UndoableEntity): boolean {
  switch (spell.kind) {
    case 'projectile':
      return spell.power === 0;
    case 'sweeper':
      return spell.travelled >= spell.maxRange;
    default:
      return spell.ticksLeft <= 0;
  }
}

/**
 * Lo que toca un área con forma de cápsula (el segmento a-b engordado en `reach`; un círculo si
 * a y b son el mismo punto) y es de un equipo rival con primer elemento opuesto: lo deshace o lo
 * debilita. `done` guarda lo que ya tocó esta misma área (una ola que avanza), para no debilitar
 * dos veces lo mismo. Devuelve cuántas cosas deshizo o debilitó.
 */
export function undoInArea(
  state: MatchState,
  team: number,
  weave: Weave,
  a: Vec2,
  b: Vec2,
  reach: number,
  rules: GameRules,
  done?: EntityId[],
): number {
  const first = weave[0];
  if (first === undefined) return 0;
  const opposites = opposingOf(first);
  const margin = rules.interactions.clash.margin;
  let touched = 0;
  for (const spell of state.spells) {
    if (!isUndoable(spell) || spell.team === team || wasUndone(spell)) continue;
    if (done?.includes(spell.id)) continue;
    const theirs = weaveOf(spell);
    const element = theirs[0];
    if (element === undefined || !opposites.includes(element)) continue;
    if (gapTo(spell, a, b) > reach + margin) continue;
    done?.push(spell.id);
    touched++;
    const undone = weave.length >= theirs.length;
    if (undone) end(spell);
    else weaken(spell);
    state.events.push({
      type: 'clash',
      pos: centerOf(spell),
      elements: [first, element],
      survivorId: undone ? null : spell.id,
    });
  }
  return touched;
}

function weaveOf(spell: UndoableEntity): Weave {
  return spell.kind === 'zone' || spell.kind === 'current' ? spell.weave : spell.payload.weave;
}

/** Lo deshace: sale del campo en este mismo paso. */
function end(spell: UndoableEntity): void {
  switch (spell.kind) {
    case 'projectile':
      spell.power = 0;
      return;
    case 'sweeper':
      spell.travelled = spell.maxRange;
      return;
    default:
      spell.ticksLeft = 0;
  }
}

/** Lo debilita: le quita la mitad de lo que le queda (de daño, de camino o de tiempo). */
function weaken(spell: UndoableEntity): void {
  switch (spell.kind) {
    case 'projectile':
      spell.power = (spell.power ?? 1) * 0.5;
      spell.payload = { ...spell.payload, damage: spell.payload.damage * 0.5 };
      return;
    case 'sweeper':
      spell.travelled += (spell.maxRange - spell.travelled) / 2;
      return;
    default:
      spell.ticksLeft = Math.ceil(spell.ticksLeft / 2);
  }
}

/** Distancia del segmento a-b al borde de lo que ocupa el hechizo en el suelo. */
function gapTo(spell: UndoableEntity, a: Vec2, b: Vec2): number {
  switch (spell.kind) {
    case 'projectile':
      return distanceToSegment(spell.pos, a, b) - spell.radius;
    case 'sweeper': {
      const half = scale(perpendicular(normalize(spell.velocity)), spell.halfWidth);
      const front = segmentDistance(add(spell.pos, scale(half, -1)), add(spell.pos, half), a, b);
      return front - spell.radius;
    }
    case 'wall': {
      const half = scale(spell.along, spell.halfLength);
      return (
        segmentDistance(add(spell.center, scale(half, -1)), add(spell.center, half), a, b) -
        spell.thickness
      );
    }
    case 'current': {
      const end = add(spell.origin, scale(spell.dir, spell.length));
      return segmentDistance(spell.origin, end, a, b) - spell.halfWidth;
    }
    case 'field': {
      // Una línea (Pista de hielo, Tirolesa) se toca en cualquier punto de su largo.
      const [p, q] = spell.points;
      if ((spell.mode === 'iceTrack' || spell.mode === 'zipline') && p && q) {
        return segmentDistance(p, q, a, b);
      }
      return distanceToSegment(spell.pos, a, b) - spell.radius;
    }
    default:
      return distanceToSegment(spell.pos, a, b) - spell.radius;
  }
}

function centerOf(spell: UndoableEntity): Vec2 {
  switch (spell.kind) {
    case 'wall':
      return spell.center;
    case 'current':
      return add(spell.origin, scale(spell.dir, spell.length / 2));
    default:
      return spell.pos;
  }
}
