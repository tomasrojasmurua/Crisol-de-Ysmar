import type { ElementId } from '@crisol/core';
import { el } from './dom';

/**
 * Lo que el Grimorio pinta como libro: el sello de cada elemento, la cinta de cada pestaña y los
 * nombres borrados. Es el libro que el maestro abre en la Historia, donde los nombres se borran:
 * lo que descubriste está escrito en tinta y lo que te falta son nombres que ya no se leen.
 */

/** Cuántos nombres borrados distintos trae la lámina (`public/grimorio/nombres-borrados.webp`). */
const ERASED_KINDS = 8;

/** El sello de cera de un elemento, para la cinta y el encabezado de su hoja. */
export function sealHtml(element: ElementId): string {
  return `<img class="grimoire-seal" src="/grimorio/sello-${element}.webp" alt="" draggable="false" />`;
}

/** La cinta de una pestaña: la de cada elemento y la dorada de los combos. */
export function ribbonUrl(tab: ElementId | 'combos' | 'plan'): string {
  return `url("/grimorio/cinta-${tab}.webp")`;
}

/** Un nombre borrado: tinta que ya no se lee, distinta según `seed`. */
export function erasedName(seed: number): HTMLElement {
  const name = el('span', 'grimoire-erased');
  name.style.setProperty('--erased', String(((seed % ERASED_KINDS) + ERASED_KINDS) % ERASED_KINDS));
  name.setAttribute('aria-hidden', 'true');
  return name;
}

/**
 * Lo que falta en un grupo: un nombre borrado y, encima, cuántos son. No dice cuáles: el nombre
 * vuelve a escribirse cuando lanzas el hechizo.
 */
export function missingLine(left: number, seed: number): HTMLElement {
  const line = el('p', 'grimoire-missing');
  line.append(
    erasedName(seed),
    el('span', '', left === 1 ? 'Un nombre por descubrir' : `${left} nombres por descubrir`),
  );
  return line;
}
