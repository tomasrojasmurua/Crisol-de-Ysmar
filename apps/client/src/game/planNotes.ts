import {
  COMBOS,
  type Combo,
  ELEMENTS,
  SPELL_INTENTS,
  type SpellIntent,
  spellName,
} from '@crisol/content';
import {
  type ElementId,
  type GameRules,
  SPELL_WEAVES,
  type SpellId,
  spellOf,
  TICK_RATE,
  type Weave,
} from '@crisol/core';
import { PLAN_MOMENTS, type Plan, type PlanMoment, type PlanSlot } from './BattlePlan';

/**
 * Una nota del libro sobre tu tríada: una línea, y a dónde lleva tocarla para arreglarla (la
 * casilla a cambiar o la seguidilla a leer). Sin `moment` ni `combo` es solo para leer.
 */
export interface PlanNote {
  readonly kind: 'empty' | 'gap' | 'tired' | 'synergy' | 'hidden' | 'ready';
  readonly text: string;
  readonly moment?: PlanMoment;
  readonly combo?: Combo;
}

/** Cuántas notas escribe el libro como mucho: apoyo, no un sermón. */
export const MAX_PLAN_NOTES = 3;

/** Lo que la mano teje primero en una casilla: el hechizo, o el primer paso de la seguidilla. */
function firstSpell(slot: PlanSlot | null): SpellId | null {
  if (!slot) return null;
  if (slot.kind === 'spell') return spellOf(slot.weave);
  const step = slot.combo.steps[0];
  return step && 'spell' in step ? step.spell : null;
}

/** Los usos de lo que llevas: el de cada hechizo y el de cada paso de las seguidillas. */
function intentsOf(plan: Plan): SpellIntent[] {
  return PLAN_MOMENTS.flatMap((moment) => {
    const slot = plan[moment];
    if (!slot) return [];
    if (slot.kind === 'spell') {
      const id = spellOf(slot.weave);
      return id ? [SPELL_INTENTS[id]] : [];
    }
    return slot.combo.steps.flatMap((step) => ('spell' in step ? [SPELL_INTENTS[step.spell]] : []));
  });
}

/** El nombre de lo que se lee en una casilla. */
function slotName(slot: PlanSlot): string {
  return slot.kind === 'spell' ? spellName(slot.weave) : slot.combo.name;
}

/**
 * El estilo que el libro lee en tu tríada, en pocas palabras: sale de para qué sirve lo que
 * llevas (y lo que hacen los pasos de tus seguidillas). Sin nada puesto, null.
 */
export function triadStyle(plan: Plan): string | null {
  const intents = intentsOf(plan);
  if (intents.length === 0) return null;
  const count = (intent: SpellIntent): number => intents.filter((i) => i === intent).length;
  const damage = count('damage');
  const control = count('control');
  const move = count('movement');
  const keep = count('heal') + count('support');
  if (damage === 0 && control === 0) return 'Aguantar sin atacar';
  if (control > 0 && damage > 0 && move === 0 && keep === 0) return 'Atar y castigar';
  if (control >= 2 && damage === 0) return 'Dominar el campo';
  if (keep > 0 && damage > 0) return 'Aguantar y responder';
  if (move > 0 && damage > 0) return control > 0 ? 'Entrar, atar y salir' : 'Golpear y moverse';
  if (move > 0) return 'Escurridizo y molesto';
  if (keep > 0) return 'Frenar y aguantar';
  return 'Pegar primero y fuerte';
}

/** Cuántos segundos descansa un elemento después de tejer este hechizo (sin el linaje). */
function restSeconds(rules: GameRules, weave: Weave, element: ElementId): string {
  const uses = weave.filter((e) => e === element).length;
  const ticks = rules.weave.fatigueTicks + (uses - 1) * rules.weave.repeatFatigueTicks;
  return (ticks / TICK_RATE).toLocaleString('es', { maximumFractionDigits: 1 });
}

const elementName = (id: ElementId): string => ELEMENTS.find((e) => e.id === id)?.name ?? id;

/** Si dos hechizos comparten elemento: el segundo espera a que descanse. */
function sharedElement(a: Weave, b: Weave): ElementId | null {
  return a.find((e) => b.includes(e)) ?? null;
}

/** Si un par de hechizos, en ese orden, es una seguidilla o reacción de dos pasos. */
export function pairCombo(first: SpellId, second: SpellId): Combo | null {
  return (
    COMBOS.find((combo) => {
      if (combo.team || combo.steps.length !== 2) return false;
      const [a, b] = combo.steps;
      return !!a && !!b && stepFits(a, first) && stepFits(b, second);
    }) ?? null
  );
}

function stepFits(step: Combo['steps'][number], spell: SpellId): boolean {
  if ('spell' in step) return step.spell === spell;
  if ('element' in step) {
    // Cualquiera de un elemento: el hechizo que empieza con él (como lo cuenta el detector).
    return SPELL_WEAVES[spell][0] === step.element;
  }
  return false;
}

/**
 * El libro lee tu tríada: hasta tres notas de una línea, de la más urgente a la menos (casillas
 * libres, lo que le falta, elementos que se cansan entre sí y sinergias). Las casillas no tienen
 * rol: lo que importa es qué puedes hacer con las tres juntas. Si no hay nada que arreglar, dice
 * que la tríada está lista. Una sinergia que todavía no descubriste se insinúa sin nombrarla.
 */
export function readPlan(
  plan: Plan,
  rules: GameRules,
  discovered: (combo: Combo) => boolean,
): PlanNote[] {
  const notes: PlanNote[] = [];
  const free = PLAN_MOMENTS.filter((m) => !plan[m]);
  const first = free[0];
  if (free.length === PLAN_MOMENTS.length && first) {
    return [
      {
        kind: 'empty',
        text: 'Tu tríada está en blanco: elige tres hechizos o seguidillas.',
        moment: first,
      },
    ];
  }
  if (first) {
    const text =
      free.length === 1
        ? 'Te queda una casilla libre.'
        : `Te quedan ${free.length} casillas libres.`;
    notes.push({ kind: 'empty', text, moment: first });
  }
  const gap = gapNote(plan);
  if (gap) notes.push(gap);
  const tired = tiredNote(plan, rules);
  if (tired) notes.push(tired);
  const synergy = synergyNote(plan, discovered);
  if (notes.length === 0) notes.push({ kind: 'ready', text: 'Tríada lista.' });
  if (synergy) notes.push(synergy);
  return notes.slice(0, MAX_PLAN_NOTES);
}

/**
 * Lo que le falta a la tríada entera (no a una casilla): algo que dañe para cerrar una ronda, o
 * algo que te saque de apuros. Con casillas libres todavía no se dice.
 */
function gapNote(plan: Plan): PlanNote | null {
  if (PLAN_MOMENTS.some((m) => !plan[m])) return null;
  const intents = intentsOf(plan);
  if (!intents.includes('damage') && !intents.includes('control')) {
    return {
      kind: 'gap',
      text: 'Nada en tu tríada daña ni frena: te va a costar cerrar una ronda.',
    };
  }
  if (!intents.some((i) => i === 'movement' || i === 'support' || i === 'heal')) {
    return {
      kind: 'gap',
      text: 'Nada en tu tríada te mueve, te cubre ni te cura: si te encima, no tienes salida.',
    };
  }
  return null;
}

/**
 * Dos hechizos de la tríada que piden el mismo elemento: tras uno, el otro espera. Si juntos son
 * una seguidilla, el diseño ya cuenta con el descanso y no es un error.
 */
function tiredNote(plan: Plan, rules: GameRules): PlanNote | null {
  for (const [i, a] of PLAN_MOMENTS.entries()) {
    for (const b of PLAN_MOMENTS.slice(i + 1)) {
      const x = plan[a];
      const y = plan[b];
      if (x?.kind !== 'spell' || y?.kind !== 'spell') continue;
      const element = sharedElement(x.weave, y.weave);
      if (!element) continue;
      const xId = spellOf(x.weave);
      const yId = spellOf(y.weave);
      if (xId && yId && (pairCombo(xId, yId) || pairCombo(yId, xId))) continue;
      return {
        kind: 'tired',
        text: `${spellName(x.weave)} y ${spellName(y.weave)} piden ${elementName(element)}: tras uno, el otro espera ${restSeconds(rules, x.weave, element)} s.`,
        moment: b,
      };
    }
  }
  return null;
}

/** Lo que tu tríada ya hace bien junto: un hechizo que abre tu seguidilla, o un par que es una. */
function synergyNote(plan: Plan, discovered: (combo: Combo) => boolean): PlanNote | null {
  for (const a of PLAN_MOMENTS) {
    const combo = plan[a];
    if (combo?.kind !== 'combo') continue;
    const opening = combo.combo.steps[0];
    for (const b of PLAN_MOMENTS) {
      const slot = plan[b];
      const spell = slot?.kind === 'spell' ? firstSpell(slot) : null;
      if (slot && spell && opening && stepFits(opening, spell)) {
        return {
          kind: 'synergy',
          text: `${slotName(slot)} abre ${combo.combo.name}: es su primer paso.`,
          combo: combo.combo,
        };
      }
    }
  }
  for (const a of PLAN_MOMENTS) {
    for (const b of PLAN_MOMENTS) {
      const x = plan[a];
      const y = plan[b];
      if (a === b || x?.kind !== 'spell' || y?.kind !== 'spell') continue;
      const first = firstSpell(x);
      const second = firstSpell(y);
      if (!first || !second) continue;
      const combo = pairCombo(first, second);
      if (!combo) continue;
      if (discovered(combo)) {
        return {
          kind: 'synergy',
          text: `${slotName(x)} y luego ${slotName(y)} son ${combo.name}.`,
          combo,
        };
      }
      return {
        kind: 'hidden',
        text: `${slotName(x)} y ${slotName(y)} esconden algo juntos: lánzalos seguidos.`,
      };
    }
  }
  return null;
}
