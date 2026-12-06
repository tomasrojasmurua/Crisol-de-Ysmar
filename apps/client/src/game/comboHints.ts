import type { Combo, ComboStep } from '@crisol/content';
import { type ElementId, SPELL_WEAVES } from '@crisol/core';

/** Un paso de una huella, tal como se deja ver: entero, o solo su elemento. */
export type HintStep =
  | { readonly kind: 'step'; readonly step: ComboStep }
  | { readonly kind: 'element'; readonly element: ElementId; readonly ally?: true };

/**
 * Lo que deja ver una huella según sus pistas: con 0, el elemento de cada paso (un hechizo justo
 * se ve como "algo de Brasa"); con 1, además el primer hechizo justo entero; con 2, todo.
 * "Cualquiera de" y "cualquiera" se ven siempre enteros: no esconden nada.
 */
export function hintSteps(combo: Combo, level: number): HintStep[] {
  let revealed = level >= 2 ? Number.POSITIVE_INFINITY : level;
  return combo.steps.map((step): HintStep => {
    if (!('spell' in step)) return { kind: 'step', step };
    if (revealed > 0) {
      revealed--;
      return { kind: 'step', step };
    }
    const element = SPELL_WEAVES[step.spell][0] as ElementId;
    return step.ally ? { kind: 'element', element, ally: true } : { kind: 'element', element };
  });
}
