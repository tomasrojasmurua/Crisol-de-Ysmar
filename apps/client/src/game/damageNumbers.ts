const STORAGE_KEY = 'crisol.numerosDeDano';

/**
 * Si se muestran los números de daño en las partidas (prendidos por defecto; se apagan en
 * Pausa). En el entrenamiento y el tutorial se ven siempre: ahí sirven para aprender qué acierta.
 */
export function readDamageNumbers(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== 'no';
  } catch {
    return true;
  }
}

export function saveDamageNumbers(on: boolean): void {
  try {
    if (on) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, 'no');
  } catch {
    // Sin almacenamiento: vale solo por esta vez.
  }
}
