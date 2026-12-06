import {
  ELEMENTS,
  FAMILY_NAMES,
  SPELL_DESCRIPTIONS,
  SPELL_FAMILIES,
  SPELL_NAMES,
} from '@crisol/content';
import { type GameRules, SPELL_WEAVES, type SpellId, TICK_RATE, type Weave } from '@crisol/core';
import { el } from './dom';
import { intentTag } from './intentTag';

export const seconds = (ticks: number): string =>
  `${(ticks / TICK_RATE).toLocaleString('es-CL', { maximumFractionDigits: 1 })} s`;
export const meters = (m: number): string =>
  `${m.toLocaleString('es-CL', { maximumFractionDigits: 1 })} m`;

/** Los números de un hechizo que se comparan entre sí (los que tiene). */
export interface SpellNumbers {
  readonly damage: number | null;
  readonly range: number | null;
  readonly radius: number | null;
  readonly duration: number | null;
  /** Cuánto tarda en salir, en ticks. */
  readonly cast: number | null;
}

/** Los números de un hechizo leídos de las reglas: nunca quedan desactualizados. */
export function spellNumbers(spell: SpellId, rules: GameRules): SpellNumbers {
  const values = (rules.spells as unknown as Record<string, Record<string, unknown>>)[spell] ?? {};
  const num = (key: string): number | null =>
    typeof values[key] === 'number' ? (values[key] as number) : null;
  const radius = num('radius');
  return {
    damage: num('damage') || null,
    range: num('range') ?? num('distance') ?? num('length'),
    radius: radius && radius >= 1 ? radius : null,
    duration: num('durationTicks') || null,
    cast: rules.weave.castTicksByLength[SPELL_WEAVES[spell].length - 1] ?? null,
  };
}

/**
 * Los datos de un hechizo leídos de las reglas: así nunca quedan desactualizados si se ajusta el
 * balance. Solo lo que el hechizo tiene: daño, alcance, radio, duración y cuánto tarda en salir.
 */
export function spellFacts(spell: SpellId, rules: GameRules): string[] {
  const n = spellNumbers(spell, rules);
  const facts: string[] = [];
  if (n.damage) facts.push(`Daño ${n.damage}`);
  if (n.range) facts.push(`Alcance ${meters(n.range)}`);
  if (n.radius) facts.push(`Radio ${meters(n.radius)}`);
  if (n.duration) facts.push(`Dura ${seconds(n.duration)}`);
  if (n.cast) facts.push(`Sale en ${seconds(n.cast)}`);
  return facts;
}

/** El nombre de un elemento, para leer un tejido en voz alta: "Brasa → Marea". */
function weaveText(weave: Weave): string {
  return weave.map((e) => ELEMENTS.find((x) => x.id === e)?.name ?? e).join(' → ');
}

/** Una ficha de hechizo: nombre con para qué sirve, tejido, qué hace y sus datos. */
export function spellCard(spell: SpellId, rules: GameRules): HTMLElement {
  const card = el('div', 'spell-card');
  const name = el('strong', 'spell-card-name', SPELL_NAMES[spell]);
  name.append(intentTag(spell));
  card.append(
    name,
    el(
      'span',
      'spell-card-weave',
      `${weaveText(SPELL_WEAVES[spell])} · ${FAMILY_NAMES[SPELL_FAMILIES[spell]]}`,
    ),
    el('p', 'spell-card-text', SPELL_DESCRIPTIONS[spell]),
  );
  const facts = el('div', 'spell-card-facts');
  for (const fact of spellFacts(spell, rules)) facts.append(el('span', '', fact));
  card.append(facts);
  return card;
}
