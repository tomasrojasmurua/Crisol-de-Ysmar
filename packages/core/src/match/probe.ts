import { applyStatus } from '../combat/hit';
import { canAct, canWeave, moveMultiplier } from '../combat/statuses';
import type { Intent } from '../controllers/intent';
import { distance, ZERO } from '../math/vec2';
import type { GameRules, StatusId } from '../rules';
import type { Weave } from '../weaving/weave';
import { createMatch } from './createMatch';
import type { MatchState } from './state';
import { stepMatch } from './step';

/** Lo que pasó al lanzar un hechizo en la prueba. */
export interface SpellProbe {
  /** Si el hechizo llegó a salir. */
  readonly released: boolean;
  /** Cuánto llegó a alejarse quien lo lanzó de donde estaba, en metros. */
  readonly moved: number;
  /** Las piezas que dejó en el campo (proyectil, golpe marcado, zona, invocación…). */
  readonly kinds: readonly string[];
  /** Si el rival de enfrente recibió un golpe. */
  readonly hit: boolean;
  /** Con el estado encima: si se puede actuar, tejer y a qué ritmo se camina (0 a 1). */
  readonly act: boolean;
  readonly weave: boolean;
  readonly walk: number;
}

/** Cuántos pasos dura la prueba: el tejido más largo, el salto y un poco más (2 s). */
const PROBE_TICKS = 60;
/** El rival de la prueba, enfrente, para que los hechizos que apuntan tengan a quién. */
const RIVAL_AT = { x: 0, z: 5 };

/**
 * Prueba un hechizo en un campo vacío, con las reglas reales: un mago en el centro lo teje
 * hacia un rival quieto y, si se pide, con un estado encima todo el rato (como si siguiera
 * dentro de lo que lo dejó). Sirve para que el Grimorio diga qué te saca de un estado y cómo
 * responderle a un hechizo sin escribirlo a mano: lo que dice, lo dice el juego.
 *
 * Sin Glifos ni Afinidad; el mapa se vacía (sin árboles, rocas ni bestias). Pura y
 * determinista: misma entrada, mismo resultado.
 */
export function probeSpell(
  rules: GameRules,
  weave: Weave,
  status: StatusId | null = null,
): SpellProbe {
  const field: GameRules = { ...rules, map: { obstacles: [], camps: [], guardianLair: null } };
  const state: MatchState = createMatch(
    {
      seed: 1,
      deathRule: 'out',
      wizards: [
        { team: 0, spawn: ZERO },
        { team: 1, spawn: RIVAL_AT },
      ],
    },
    field,
  );
  const caster = state.wizards[0];
  const rival = state.wizards[1];
  if (!caster || !rival) throw new Error('La prueba necesita dos magos');
  const start = caster.pos;
  const hold = (): void => {
    if (!status) return;
    applyStatus(state, caster, status, rival.id, field);
  };
  hold();
  const act = canAct(caster);
  const canTeje = canWeave(caster);
  const walk = moveMultiplier(caster, field);

  const first: Intent[] = [
    ...weave.map((element): Intent => ({ kind: 'weave', element })),
    { kind: 'cast', dirX: 0, dirZ: 1 },
  ];
  let released = false;
  let hit = false;
  let moved = 0;
  const kinds = new Set<string>();
  for (let tick = 0; tick < PROBE_TICKS; tick++) {
    stepMatch(
      state,
      new Map([
        [caster.id, tick === 0 ? first : []],
        [rival.id, []],
      ]),
      field,
    );
    hold();
    for (const event of state.events) {
      if (event.type === 'release' && event.wizardId === caster.id) released = true;
      if (event.type === 'hit' && event.targetId === rival.id && event.sourceId === caster.id) {
        hit = true;
      }
    }
    for (const spell of state.spells) {
      if ('ownerId' in spell && spell.ownerId === caster.id) kinds.add(spell.kind);
    }
    moved = Math.max(moved, distance(caster.pos, start));
  }
  return { released, moved, kinds: [...kinds], hit, act, weave: canTeje, walk };
}
