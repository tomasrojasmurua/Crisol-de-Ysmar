/**
 * El impacto al pegar (versión de prueba): cuánto pesa un golpe en lo que se ve, se oye y se
 * siente en la mano. Todo es solo de este celular: la simulación, la Sala y el movimiento de
 * cada mago siguen igual, así que nadie se frena ni pierde el control.
 *
 * Se prende y apaga en Pausa ("Impacto nuevo") para comparar antes y después.
 */

const STORAGE_KEY = 'crisol.impactoNuevo';

/** Desde cuánto daño un golpe cuenta como mediano: chispas hacia el lado del golpe. */
export const IMPACT_MEDIUM = 12;
/** Desde cuánto daño un golpe es grande (la Bola ígnea hace 32): congelado y capa grave. */
export const IMPACT_HEAVY = 25;
/** Lo que dura el congelado del golpeado en un golpe grande, en segundos (50 ms). */
export const IMPACT_FREEZE_SECONDS = 0.05;
/** Lo que se agrega al congelado en los golpes enormes, como máximo (un Meteoro). */
export const IMPACT_FREEZE_EXTRA = 0.03;

/** Qué tan grande es un golpe, de 0 (mediano) a 1 (de 60 o más). */
export function impactWeight(amount: number): number {
  return Math.max(0, Math.min(1, (amount - IMPACT_MEDIUM) / (60 - IMPACT_MEDIUM)));
}

/** Lo que dura el congelado de un golpe: 0 si no es grande. */
export function freezeFor(amount: number): number {
  if (amount < IMPACT_HEAVY) return 0;
  return IMPACT_FREEZE_SECONDS + IMPACT_FREEZE_EXTRA * Math.min(1, (amount - IMPACT_HEAVY) / 35);
}

/** Si el impacto nuevo está prendido. Lo leen el dibujo, el sonido y los números de daño. */
export const impact = { on: readImpact() };

function readImpact(): boolean {
  try {
    // Prendido por defecto mientras se prueba: se apaga en Pausa para ver el de antes.
    return localStorage.getItem(STORAGE_KEY) !== 'no';
  } catch {
    return true;
  }
}

export function saveImpact(on: boolean): void {
  impact.on = on;
  try {
    if (on) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, 'no');
  } catch {
    // Sin almacenamiento: vale solo por esta vez.
  }
}

/** Vibra en Android (el iPhone no deja vibrar desde el navegador). */
export function buzz(ms: number): void {
  // Sin un toque previo el navegador no deja vibrar (y avisa en la consola): no se intenta.
  if (impact.on && navigator.userActivation?.hasBeenActive !== false) navigator.vibrate?.(ms);
}
