/**
 * La vibración del celular (solo Android: el iPhone no deja vibrar desde el navegador). Se
 * apaga entera en Pausa ("Vibración"): los toques de los botones y los golpes.
 */

const STORAGE_KEY = 'crisol.vibracion';
/** Lo mínimo entre dos vibraciones de golpe, para que una seguidilla de golpes sea una sola. */
const HIT_GAP_MS = 2000;

export const haptics = { on: readHaptics() };
let lastHit = Number.NEGATIVE_INFINITY;

function readHaptics(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== 'no';
  } catch {
    return true;
  }
}

export function saveHaptics(on: boolean): void {
  haptics.on = on;
  try {
    if (on) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, 'no');
  } catch {
    // Sin almacenamiento: vale solo por esta vez.
  }
}

/** Un toque corto en la mano, al tocar un botón. */
export function tap(ms: number): void {
  if (haptics.on) navigator.vibrate?.(ms);
}

/**
 * Un golpe que sientes en la mano: al recibir uno fuerte o al caer. Nunca dos en menos de 2 s.
 * Sin un toque previo el navegador no deja vibrar (y avisa en la consola): no se intenta.
 */
export function hitBuzz(ms: number): void {
  if (!haptics.on || navigator.userActivation?.hasBeenActive === false) return;
  const now = performance.now();
  if (now - lastHit < HIT_GAP_MS) return;
  lastHit = now;
  navigator.vibrate?.(ms);
}
