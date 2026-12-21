/**
 * "Ahorro de batería" (en Pausa): la partida se dibuja a 30 cuadros por segundo en vez de 60.
 * Se ve un poco menos suave, pero la tarjeta gráfica trabaja la mitad y el celular se calienta
 * mucho menos en partidas largas. Apagado por defecto; queda guardado.
 */

const STORAGE_KEY = 'crisol.ahorro';

/** Cuadros por segundo en partida con el ahorro encendido. */
export const SAVER_FPS = 30;

export const batterySaver = { on: readSaver() };

function readSaver(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'si';
  } catch {
    return false;
  }
}

export function saveBatterySaver(on: boolean): void {
  batterySaver.on = on;
  try {
    if (on) localStorage.setItem(STORAGE_KEY, 'si');
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Sin almacenamiento: vale solo por esta vez.
  }
}
