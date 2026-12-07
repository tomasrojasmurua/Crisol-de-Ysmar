import { ELEMENT_GUIDES, STATUS_GUIDE, spellName } from '@crisol/content';
import {
  type ElementId,
  SPELL_WEAVES,
  type SpellId,
  type StatusId,
  TICK_RATE,
  weaveKey,
} from '@crisol/core';
import { PLAN_MOMENTS, type Plan } from './BattlePlan';

/** Desde qué parte del daño que recibiste un hechizo es "lo que más te dolió". */
export const HURT_SHARE = 1 / 3;
/** Menos daño que esto en toda la partida no deja lección de daño. */
const HURT_MIN = 30;
/** Desde cuántos segundos bajo un estado vale contarlo. */
export const STATUS_SECONDS = 8;

/** A qué página del Grimorio lleva la lección. */
export type LessonPage =
  | { readonly kind: 'rival'; readonly spell: SpellId }
  | { readonly kind: 'status'; readonly status: StatusId; readonly element: ElementId }
  | { readonly kind: 'plan' };

/** Lo que la partida te devuelve al libro: una sola cosa, en una línea. */
export interface MatchLesson {
  readonly kicker: string;
  readonly text: string;
  readonly page: LessonPage;
}

/** Lo que se juntó durante la partida (solo lo tuyo). */
export interface LessonInput {
  /** Daño que te hizo cada hechizo rival, y el total. */
  readonly hurt: ReadonlyMap<SpellId, number>;
  readonly taken: number;
  /** Pasos que pasaste bajo cada estado de un rival. */
  readonly statusTicks: ReadonlyMap<StatusId, number>;
  /** Tu tríada al terminar, y cuántas veces lanzaste cada tejido (por su clave). */
  readonly plan: Plan;
  readonly casts: ReadonlyMap<string, number>;
  /** Cuántas veces entró cada seguidilla (por id). */
  readonly comboHits: ReadonlyMap<string, number>;
}

/** El elemento en cuya pestaña está la página de un estado (null si ninguna lo explica). */
export function statusElement(status: StatusId): ElementId | null {
  for (const [element, guide] of Object.entries(ELEMENT_GUIDES)) {
    if (guide.statuses.some((s) => s.status === status)) return element as ElementId;
  }
  return null;
}

/**
 * La lección de la partida, en orden: lo que más te dolió (lleva a "Cómo responderle"), algo de
 * tu tríada que no usaste, el estado que más te tuvo (lleva a "Cómo salir") y, si no,
 * lo que te salió bien. Sin nada que decir, null.
 */
export function chooseLesson(input: LessonInput): MatchLesson | null {
  const hurt = [...input.hurt].sort((a, b) => b[1] - a[1])[0];
  if (hurt && input.taken >= HURT_MIN && hurt[1] > input.taken * HURT_SHARE) {
    const [spell, amount] = hurt;
    const share = Math.round((amount / input.taken) * 100);
    return {
      kicker: 'Lo que más te dolió',
      text: `${spellName(SPELL_WEAVES[spell])} · ${share}% del daño`,
      page: { kind: 'rival', spell },
    };
  }

  const used = (moment: (typeof PLAN_MOMENTS)[number]): number => {
    const slot = input.plan[moment];
    if (!slot) return -1;
    return slot.kind === 'spell'
      ? (input.casts.get(weaveKey(slot.weave)) ?? 0)
      : (input.comboHits.get(slot.combo.id) ?? 0);
  };
  const anyCast = [...input.casts.values()].some((n) => n > 0);
  if (anyCast) {
    for (const moment of PLAN_MOMENTS) {
      const slot = input.plan[moment];
      if (!slot || used(moment) > 0) continue;
      const name = slot.kind === 'spell' ? spellName(slot.weave) : slot.combo.name;
      return {
        kicker: 'Tu tríada',
        text: `No usaste ${name}`,
        page: { kind: 'plan' },
      };
    }
  }

  const held = [...input.statusTicks].sort((a, b) => b[1] - a[1])[0];
  if (held && held[1] >= STATUS_SECONDS * TICK_RATE) {
    const [status, ticks] = held;
    const element = statusElement(status);
    const name = STATUS_GUIDE[status]?.name;
    if (element && name) {
      return {
        kicker: 'El estado que más te duró',
        text: `${Math.round(ticks / TICK_RATE)} s ${name}`,
        page: { kind: 'status', status, element },
      };
    }
  }

  const best = PLAN_MOMENTS.map((moment) => ({ moment, times: used(moment) })).sort(
    (a, b) => b.times - a.times,
  )[0];
  if (best && best.times >= 2) {
    const slot = input.plan[best.moment];
    const word = slot?.kind === 'combo' ? 'entró' : 'salió';
    const name = !slot ? '' : slot.kind === 'spell' ? spellName(slot.weave) : slot.combo.name;
    return {
      kicker: 'Bien hecho',
      text: `${name} ${word} ${best.times} veces`,
      page: { kind: 'plan' },
    };
  }
  return null;
}
