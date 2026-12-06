import { COMBOS, type Combo, ELEMENTS, SPELL_INTENTS, spellName } from '@crisol/content';
import {
  type ElementId,
  type GameRules,
  SPELL_WEAVES,
  type SpellId,
  spellOf,
  TICK_RATE,
  type Weave,
} from '@crisol/core';
import {
  MOMENT_INTENTS,
  MOMENT_NAMES,
  PLAN_MOMENTS,
  type Plan,
  type PlanMoment,
} from './BattlePlan';

/**
 * Una nota del libro sobre tu plan: una línea, y a dónde lleva tocarla para arreglarla (el
 * momento a cambiar o la seguidilla a leer). Sin `moment` ni `combo` es solo para leer.
 */
export interface PlanNote {
  readonly kind: 'empty' | 'mismatch' | 'tired' | 'synergy' | 'hidden' | 'ready';
  readonly text: string;
  readonly moment?: PlanMoment;
  readonly combo?: Combo;
}

/** Cuántas notas escribe el libro como mucho: apoyo, no un sermón. */
export const MAX_PLAN_NOTES = 3;

const EMPTY_TEXT: Readonly<Record<PlanMoment, string>> = {
  attack: 'Sin Ataque: elige con qué abres el intercambio.',
  defense: 'Sin Defensa: ¿qué usas cuando te encima o te queda poca vida?',
  finish: 'Sin Remate: elige con qué cierras la ronda.',
};

const MISMATCH_TEXT: Readonly<Record<PlanMoment, string>> = {
  attack: '{spell} no daña ni frena: en Ataque va algo que pegue o controle.',
  defense: '{spell} no te saca de apuros: en Defensa va algo que te mueva, te cubra o te cure.',
  finish: '{spell} no cierra: en Remate va algo que pegue o controle.',
};

/** Lo que la mano teje primero en un momento: el hechizo, o el primer paso de la seguidilla. */
function firstSpell(plan: Plan, moment: PlanMoment): SpellId | null {
  const slot = plan[moment];
  if (!slot) return null;
  if (slot.kind === 'spell') return spellOf(slot.weave);
  const step = slot.combo.steps[0];
  return step && 'spell' in step ? step.spell : null;
}

function weaveOf(plan: Plan, moment: PlanMoment): Weave | null {
  const slot = plan[moment];
  return slot?.kind === 'spell' ? slot.weave : null;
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
function pairCombo(first: SpellId, second: SpellId): Combo | null {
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
 * El libro lee tu plan: hasta tres notas de una línea, de la más urgente a la menos (huecos,
 * hechizos en un momento que no les calza, elementos que se cansan entre sí y sinergias). Si no
 * hay nada que arreglar, dice que el plan está listo. Una sinergia que todavía no descubriste se
 * insinúa sin nombrarla.
 */
export function readPlan(
  plan: Plan,
  rules: GameRules,
  discovered: (combo: Combo) => boolean,
): PlanNote[] {
  const notes: PlanNote[] = [];
  if (PLAN_MOMENTS.every((m) => plan[m] === null)) {
    return [
      { kind: 'empty', text: 'Tu plan está en blanco: empieza por el Ataque.', moment: 'attack' },
    ];
  }
  for (const moment of PLAN_MOMENTS) {
    if (!plan[moment]) notes.push({ kind: 'empty', text: EMPTY_TEXT[moment], moment });
  }
  for (const moment of PLAN_MOMENTS) {
    const weave = weaveOf(plan, moment);
    const id = weave ? spellOf(weave) : null;
    if (!weave || !id || MOMENT_INTENTS[moment].includes(SPELL_INTENTS[id])) continue;
    const text = MISMATCH_TEXT[moment].replace('{spell}', spellName(weave));
    notes.push({ kind: 'mismatch', text, moment });
  }
  const tired = tiredNote(plan, rules);
  if (tired) notes.push(tired);
  const synergy = synergyNote(plan, discovered);
  const problems = notes.length;
  if (problems === 0) {
    notes.push({ kind: 'ready', text: 'Plan listo: cubre los tres momentos.' });
  }
  if (synergy) notes.push(synergy);
  return notes.slice(0, MAX_PLAN_NOTES);
}

/**
 * La Defensa no puede quedar cansada justo después de atacar: si comparte elemento con el Ataque
 * o el Remate, avisa. Si no, avisa si el Remate espera al Ataque.
 */
function tiredNote(plan: Plan, rules: GameRules): PlanNote | null {
  const defense = weaveOf(plan, 'defense');
  for (const moment of ['attack', 'finish'] as const) {
    const other = weaveOf(plan, moment);
    if (!defense || !other) continue;
    const element = sharedElement(other, defense);
    if (!element) continue;
    const seconds = restSeconds(rules, other, element);
    return {
      kind: 'tired',
      text: `Tu ${MOMENT_NAMES[moment]} y tu Defensa piden ${elementName(element)}: tras ${spellName(other)}, no te defiendes por ${seconds} s.`,
      moment: 'defense',
    };
  }
  const attack = weaveOf(plan, 'attack');
  const finish = weaveOf(plan, 'finish');
  if (!attack || !finish) return null;
  const element = sharedElement(attack, finish);
  if (!element) return null;
  // Si juntos son una seguidilla, el diseño ya cuenta con el descanso: no es un error.
  const attackId = spellOf(attack);
  const finishId = spellOf(finish);
  if (attackId && finishId && pairCombo(attackId, finishId)) return null;
  return {
    kind: 'tired',
    text: `Tu Ataque y tu Remate piden ${elementName(element)}: el Remate espera ${restSeconds(rules, attack, element)} s tras atacar.`,
    moment: 'finish',
  };
}

/** Lo que tu plan ya hace bien junto: un par que es seguidilla, o un Ataque que abre el Remate. */
function synergyNote(plan: Plan, discovered: (combo: Combo) => boolean): PlanNote | null {
  const finish = plan.finish;
  const attack = firstSpell(plan, 'attack');
  if (finish?.kind === 'combo' && attack && plan.attack?.kind === 'spell') {
    const first = finish.combo.steps[0];
    if (first && stepFits(first, attack)) {
      return {
        kind: 'synergy',
        text: `Tu Ataque abre tu Remate: es el primer paso de ${finish.combo.name}.`,
        combo: finish.combo,
      };
    }
  }
  const pairs: readonly [PlanMoment, PlanMoment][] = [
    ['attack', 'finish'],
    ['defense', 'attack'],
    ['defense', 'finish'],
    ['finish', 'attack'],
  ];
  for (const [a, b] of pairs) {
    const first = plan[a]?.kind === 'spell' ? firstSpell(plan, a) : null;
    const second = plan[b]?.kind === 'spell' ? firstSpell(plan, b) : null;
    if (!first || !second) continue;
    const combo = pairCombo(first, second);
    if (!combo) continue;
    if (discovered(combo)) {
      return {
        kind: 'synergy',
        text: `Tu ${MOMENT_NAMES[a]} y tu ${MOMENT_NAMES[b]}, uno tras otro, son ${combo.name}.`,
        combo,
      };
    }
    return {
      kind: 'hidden',
      text: `Tu ${MOMENT_NAMES[a]} y tu ${MOMENT_NAMES[b]} esconden algo juntos: lánzalos seguidos.`,
    };
  }
  return null;
}
