import {
  ALL_WEAVES,
  ELEMENTS,
  SPELL_INTENTS,
  type SpellIntent,
  spellName,
  weaveKey,
} from '@crisol/content';
import { type GameRules, type SpellId, spellOf, type Weave } from '@crisol/core';
import { meters, seconds, spellNumbers } from '../ui/spellFacts';
import { PLAN_MOMENTS, type Plan, type PlanMoment } from './BattlePlan';

/**
 * Una propuesta del libro para tu tríada: probar un hechizo que ya conoces en una casilla. Dice la
 * diferencia concreta y lo que cuesta, nunca "mejor": decide el jugador.
 */
export interface PlanAdvice {
  /** Distingue la propuesta: con "No, gracias" no vuelve. */
  readonly key: string;
  readonly moment: PlanMoment;
  /** Lo que propone probar. */
  readonly weave: Weave;
  /** Lo que está ahora en ese momento. */
  readonly instead: Weave;
  readonly text: string;
}

/** Lo que necesita el libro para proponer, sin tocar el almacenamiento ni el DOM. */
export interface AdviceInput {
  readonly plan: Plan;
  /** Los hechizos que conoces. */
  readonly known: readonly Weave[];
  /** Qué trabajo hace un hechizo en el campo (proyectil, carga, muro…), según la prueba. */
  readonly jobOf: (weave: Weave) => string | null;
  /** Cuántas veces lanzaste cada hechizo en partidas. */
  readonly casts: Readonly<Partial<Record<SpellId, number>>>;
  readonly dismissed: (key: string) => boolean;
  /**
   * Si lo sacaste de tu tríada hace poco: no se te propone de vuelta (así no hay ida y vuelta
   * entre dos hechizos que hacen lo mismo).
   */
  readonly takenOut: (weave: Weave) => boolean;
  readonly rules: GameRules;
}

/** Desde cuántos lanzamientos de lo mismo el libro te invita a probar otra cosa. */
export const REPEAT_CASTS = 15;

/** Qué hace cada uso, para decir "también te mueve, como Paso". */
const INTENT_VERBS: Readonly<Record<SpellIntent, string>> = {
  damage: 'pega',
  control: 'frena al rival',
  movement: 'te mueve',
  support: 'te cubre',
  heal: 'te cura',
};

const elementName = (id: string): string => ELEMENTS.find((e) => e.id === id)?.name ?? id;

/**
 * En qué se diferencia `next` de `now`, en palabras: primero lo que cambia (daño, alcance,
 * radio, duración), después lo que cuesta (cuánto tarda y qué elemento nuevo cansa).
 */
export function spellDifference(now: Weave, next: Weave, rules: GameRules): string[] {
  const a = spellOf(now);
  const b = spellOf(next);
  if (!a || !b) return [];
  const x = spellNumbers(a, rules);
  const y = spellNumbers(b, rules);
  const gains: string[] = [];
  if (x.damage && y.damage && x.damage !== y.damage) {
    gains.push(`daño ${y.damage} en vez de ${x.damage}`);
  } else if (!x.damage && y.damage) gains.push(`además daña ${y.damage}`);
  if (x.range && y.range && Math.abs(x.range - y.range) >= 1) {
    gains.push(`alcance ${meters(y.range)} en vez de ${meters(x.range)}`);
  }
  if (x.radius && y.radius && x.radius !== y.radius) {
    gains.push(`radio ${meters(y.radius)} en vez de ${meters(x.radius)}`);
  }
  if (x.duration && y.duration && x.duration !== y.duration) {
    gains.push(`dura ${seconds(y.duration)} en vez de ${seconds(x.duration)}`);
  }
  const out = gains.slice(0, 2);
  if (x.cast && y.cast && x.cast !== y.cast) {
    out.push(
      `${y.cast > x.cast ? 'pero ' : ''}sale en ${seconds(y.cast)} en vez de ${seconds(x.cast)}`,
    );
  }
  const restNow = rest(now, rules);
  const restNext = rest(next, rules);
  if (restNow !== restNext) {
    out.push(`descansa ${seconds(restNext)} en vez de ${seconds(restNow)}`);
  }
  const tired = [...new Set(next.filter((e) => !now.includes(e)))];
  if (tired.length > 0) out.push(`y cansa ${tired.map(elementName).join(' y ')}`);
  return out;
}

/** Lo más que descansa un elemento tras tejer esto (sin lo del linaje). */
function rest(weave: Weave, rules: GameRules): number {
  const uses = Math.max(...weave.map((e) => weave.filter((x) => x === e).length));
  return rules.weave.fatigueTicks + (uses - 1) * rules.weave.repeatFatigueTicks;
}

const adviceKey = (now: Weave, next: Weave): string => `${weaveKey(now)}>${weaveKey(next)}`;

function inPlan(plan: Plan, weave: Weave): boolean {
  const key = weaveKey(weave);
  return PLAN_MOMENTS.some((m) => {
    const slot = plan[m];
    return slot?.kind === 'spell' && weaveKey(slot.weave) === key;
  });
}

/**
 * La propuesta del libro, una a la vez: primero un hechizo que conoces y nunca lanzaste que hace
 * el mismo trabajo que uno de tu tríada; después cualquiera que haga ese trabajo; y si repites
 * mucho un hechizo, uno del mismo uso que nunca lanzaste. Sin nada que proponer, `null`.
 */
export function adviseOne(input: AdviceInput): PlanAdvice | null {
  const { plan, known, jobOf, casts, dismissed, takenOut, rules } = input;
  const order = new Map(ALL_WEAVES.map((w, i) => [weaveKey(w), i]));
  const pool = known
    .filter((w) => spellOf(w) !== null && !inPlan(plan, w) && !takenOut(w))
    .sort((p, q) => (order.get(weaveKey(p)) ?? 0) - (order.get(weaveKey(q)) ?? 0));
  const neverCast = (w: Weave): boolean => {
    const id = spellOf(w);
    return id !== null && !casts[id];
  };
  const slots = PLAN_MOMENTS.flatMap((moment) => {
    const slot = plan[moment];
    const id = slot?.kind === 'spell' ? spellOf(slot.weave) : null;
    return slot?.kind === 'spell' && id ? [{ moment, now: slot.weave, id }] : [];
  });

  const sameJob = (fresh: boolean): PlanAdvice | null => {
    for (const { moment, now, id } of slots) {
      const job = jobOf(now);
      if (!job) continue;
      const intent = SPELL_INTENTS[id];
      for (const next of pool) {
        const other = spellOf(next);
        if (!other || SPELL_INTENTS[other] !== intent || (fresh && !neverCast(next))) continue;
        if (dismissed(adviceKey(now, next)) || jobOf(next) !== job) continue;
        const diff = spellDifference(now, next, rules);
        const how = diff.length > 0 ? `: ${diff.join(', ')}` : ', con otro tejido';
        const text = `${spellName(next)} también ${INTENT_VERBS[intent]}, como ${spellName(now)}${how}.`;
        return { key: adviceKey(now, next), moment, weave: next, instead: now, text };
      }
    }
    return null;
  };

  const found = sameJob(true) ?? sameJob(false);
  if (found) return found;

  for (const { moment, now, id } of slots) {
    const times = casts[id] ?? 0;
    if (times < REPEAT_CASTS) continue;
    for (const next of pool) {
      const other = spellOf(next);
      if (!other || !neverCast(next) || dismissed(adviceKey(now, next))) continue;
      const intent = SPELL_INTENTS[other];
      if (intent !== SPELL_INTENTS[id]) continue;
      const diff = spellDifference(now, next, rules);
      const how = diff.length > 0 ? `: ${diff.join(', ')}` : '';
      const text = `Llevas ${times} ${spellName(now)} y nunca lanzaste ${spellName(next)}, que ${INTENT_VERBS[intent]}${how}.`;
      return { key: adviceKey(now, next), moment, weave: next, instead: now, text };
    }
  }
  return null;
}
