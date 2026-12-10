import type { ElementId } from '../elements';
import { MAX_WEAVE_LENGTH, type Weave } from './weave';

/**
 * Lo que un mago sabe tejer: qué elementos y cuántos seguidos. Solo existe en la Historia, donde
 * el aprendiz empieza con el elemento de su Linaje y tejidos cortos y va aprendiendo el resto.
 * En las partidas normales nadie lo lleva y todo está libre.
 */
export interface Knowledge {
  readonly elements: readonly ElementId[];
  /** Cuántos elementos puede tener un tejido: de 1 a 3. */
  readonly maxWeave: number;
}

interface Learner {
  readonly knows?: Knowledge;
}

/** Cuántos elementos seguidos puede tejer. */
export function weaveLimit(wizard: Learner): number {
  const limit = wizard.knows?.maxWeave ?? MAX_WEAVE_LENGTH;
  return Math.max(1, Math.min(MAX_WEAVE_LENGTH, limit));
}

/** Si conoce el elemento. */
export function knowsElement(wizard: Learner, element: ElementId): boolean {
  return wizard.knows ? wizard.knows.elements.includes(element) : true;
}

/** Si sabe tejer el tejido entero: todos sus elementos y su largo. */
export function mayWeave(wizard: Learner, weave: Weave): boolean {
  return weave.length <= weaveLimit(wizard) && weave.every((e) => knowsElement(wizard, e));
}
