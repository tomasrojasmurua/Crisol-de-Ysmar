import {
  ELEMENT_GUIDES,
  ELEMENTS,
  SPELL_ANSWERS,
  SPELL_INTENTS,
  type SpellAnswer,
  STATUS_GUIDE,
} from '@crisol/content';
import {
  type GameRules,
  opposingOf,
  probeSpell,
  SPELL_WEAVES,
  type SpellId,
  type SpellProbe,
  type StatusId,
  spellOf,
  type Weave,
  weaveKey,
} from '@crisol/core';

/**
 * Lo que el Grimorio dice para enfrentar un hechizo o salir de un estado. No se escribe a
 * mano: cada hechizo se prueba con las reglas reales (`probeSpell`) y de lo que pasó sale la
 * frase. Así, si cambia un hechizo o un estado, el libro no miente.
 */

/** Desde cuántos metros un hechizo cuenta como que te mueve. */
const MOVES = 2;

const ZONE_KINDS = new Set([
  'zone',
  'field',
  'current',
  'fireRain',
  'tempest',
  'thornRing',
  'pyre',
  'drown',
]);
const TETHER_KINDS = new Set(['tether', 'shackle', 'bond']);

// Las pruebas se guardan: cada una son 2 s de partida simulada.
const probes = new Map<string, SpellProbe>();

function probe(rules: GameRules, weave: Weave, status: StatusId | null): SpellProbe {
  const key = `${weaveKey(weave)}|${status ?? ''}`;
  let found = probes.get(key);
  if (!found) {
    found = probeSpell(rules, weave, status);
    probes.set(key, found);
  }
  return found;
}

/** Qué clase de respuesta pide un hechizo, según lo que dejó en el campo al probarlo. */
export function answerKind(result: SpellProbe): SpellAnswer | null {
  const kinds = new Set(result.kinds);
  if (kinds.has('projectile')) return 'projectile';
  if (result.moved >= MOVES && result.hit) return 'charge';
  if (kinds.has('strike')) return 'strike';
  if (kinds.has('sweeper')) return 'sweeper';
  if (kinds.has('summon') || kinds.has('grownTree')) return 'summon';
  if (kinds.has('trap')) return 'trap';
  if ([...kinds].some((k) => TETHER_KINDS.has(k))) return 'tether';
  if (kinds.has('wall')) return 'wall';
  if ([...kinds].some((k) => ZONE_KINDS.has(k))) return 'zone';
  if (result.moved >= MOVES) return 'mobility';
  if (result.hit) return 'close';
  return null;
}

const elementName = (id: string): string => ELEMENTS.find((e) => e.id === id)?.name ?? id;

/** Qué trabajo hace un hechizo en el campo (proyectil, carga, muro…), según la prueba. */
export function spellJob(rules: GameRules, weave: Weave): string | null {
  return answerKind(probe(rules, weave, null));
}

/** Cómo responderle a un hechizo, en una frase (o nada si no hay qué esquivar). */
export function spellAnswer(rules: GameRules, weave: Weave): string | null {
  const first = weave[0];
  const kind = answerKind(probe(rules, weave, null));
  if (!kind || !first) return null;
  const [a, b] = opposingOf(first);
  return SPELL_ANSWERS[kind].replace('{a}', elementName(a)).replace('{b}', elementName(b));
}

/** Los estados que deja un hechizo en los rivales (los del compendio de su elemento). */
export function statusesLeftBy(spell: SpellId): StatusId[] {
  const out: StatusId[] = [];
  for (const guide of Object.values(ELEMENT_GUIDES)) {
    for (const entry of guide.statuses) {
      if (entry.spells.includes(spell) && !out.includes(entry.status)) out.push(entry.status);
    }
  }
  return out;
}

/** Cómo salir de un estado con lo que sabes: qué te deja hacer y qué hechizos tuyos sirven. */
export interface Escape {
  readonly mode: 'stuck' | 'silent' | 'rooted' | 'slowed' | 'free';
  /** Hechizos tuyos de movimiento que te sacan aun con el estado encima. */
  readonly escapes: readonly Weave[];
  /** Hechizos tuyos de movimiento que con este estado no salen. */
  readonly blocked: readonly Weave[];
  /** Hechizos tuyos que curan, si el estado quita vida. */
  readonly heals: readonly Weave[];
}

export function escapeFrom(rules: GameRules, status: StatusId, known: readonly Weave[]): Escape {
  const movers = known.filter((w) => {
    const id = spellOf(w);
    return id !== null && SPELL_INTENTS[id] === 'movement';
  });
  // Qué deja hacer el estado: la prueba lo mide antes de lanzar, así que vale cualquier hechizo.
  const { act, weave, walk } = probe(rules, SPELL_WEAVES.step, status);
  const mode: Escape['mode'] = !act
    ? 'stuck'
    : !weave
      ? 'silent'
      : walk === 0
        ? 'rooted'
        : walk < 1
          ? 'slowed'
          : 'free';
  const escapes: Weave[] = [];
  const blocked: Weave[] = [];
  if (mode !== 'stuck' && mode !== 'silent') {
    for (const w of movers) {
      // Solo cuenta lo que en un campo libre te mueve: así se ve qué cambia el estado.
      if (probe(rules, w, null).moved < MOVES) continue;
      const under = probe(rules, w, status);
      if (!under.released) blocked.push(w);
      else if (under.moved >= MOVES) escapes.push(w);
    }
  }
  const heals =
    STATUS_GUIDE[status]?.hurts && weave
      ? known.filter((w) => {
          const id = spellOf(w);
          return id !== null && SPELL_INTENTS[id] === 'heal';
        })
      : [];
  return { mode, escapes, blocked, heals };
}
