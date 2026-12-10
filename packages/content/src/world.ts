import type { MechanismSpec, Obstacle } from '@crisol/core';

/**
 * Las piezas con que se arman las zonas de la aventura (la Historia): los mecanismos que la
 * magia mueve y los muros. Cada zona las pone en su lugar; aquí viven sus números.
 *
 * Qué hace cada elemento en el mundo:
 * - Brasa quema enredaderas y enciende braseros (Marea los apaga).
 * - Tormenta carga cristales por un rato.
 * - Raíz hace crecer puentes sobre los barrancos.
 * - Marea con Tormenta congela el agua para cruzarla, hasta que se derrite.
 * - Umbra abre los velos.
 * Una puerta se abre cuando están activos los mecanismos que la mueven.
 */

const SECONDS = 30;

/** Las piezas que se pueden poner, sin su lugar. */
export const MECHANISM_KINDS = {
  /** Una enredadera que tapa un paso; la quema cualquier hechizo con Brasa. */
  vine: { radius: 1.2, turnOn: ['brasa'], solid: 'whileOff' },
  /** Un brasero; se enciende con Brasa y se apaga con Marea. */
  brazier: { radius: 0.5, turnOn: ['brasa'], turnOff: ['marea'], solid: 'always' },
  /** Un cristal que guarda la carga de Tormenta 8 segundos. */
  crystal: { radius: 0.6, turnOn: ['tormenta'], holdTicks: 8 * SECONDS, solid: 'always' },
  /** Un barranco: Raíz hace crecer un puente que queda. */
  rootBridge: { radius: 1.6, turnOn: ['raiz'], solid: 'whileOff' },
  /** Agua que corta el paso: Marea con Tormenta la congela 12 segundos. */
  iceBridge: {
    radius: 1.6,
    turnOn: ['marea', 'tormenta'],
    holdTicks: 12 * SECONDS,
    solid: 'whileOff',
  },
  /** Un velo de sombra; Umbra lo abre y queda abierto. */
  veil: { radius: 1.2, turnOn: ['umbra'], solid: 'whileOff' },
} as const satisfies Record<string, Omit<MechanismSpec, 'x' | 'z' | 'kind'>>;

export type MechanismKind = keyof typeof MECHANISM_KINDS;

/** Un mecanismo en su lugar. */
export function mechanism(kind: MechanismKind, x: number, z: number): MechanismSpec {
  return { ...MECHANISM_KINDS[kind], kind, x, z };
}

/**
 * Una puerta que se abre cuando están activos los mecanismos `opensWith` (por su lugar en la
 * lista de la zona) y queda abierta.
 */
export function gate(x: number, z: number, opensWith: readonly number[]): MechanismSpec {
  return { x, z, radius: 1.6, kind: 'gate', turnOn: [], opensWith, latch: true, solid: 'whileOff' };
}

/** Grosor de un muro y cada cuánto va un tramo (los tramos se tocan: no queda hueco). */
const WALL_RADIUS = 0.6;
const WALL_SPACING = 0.9;

/**
 * Un muro recto de `a` a `b`, hecho de tramos redondos que se tocan: el núcleo solo sabe de
 * obstáculos redondos, y así el muro frena el paso, los hechizos y la vista sin nada nuevo.
 */
export function wall(
  a: { readonly x: number; readonly z: number },
  b: { readonly x: number; readonly z: number },
  kind = 'wall',
): Obstacle[] {
  const length = Math.hypot(b.x - a.x, b.z - a.z);
  const pieces = Math.max(1, Math.ceil(length / WALL_SPACING));
  const out: Obstacle[] = [];
  for (let i = 0; i <= pieces; i++) {
    const t = i / pieces;
    out.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, radius: WALL_RADIUS, kind });
  }
  return out;
}
