/**
 * El menú en reposo. El campamento está vivo (fuego, telas, hilos, partículas y tu mago con su
 * luz), y eso es trabajo del celular en cada cuadro aunque nadie lo mire: con el juego abierto
 * en el menú mientras se espera a los amigos o se contesta un mensaje, el celular se calentaba.
 * Tras un rato sin que nadie toque la pantalla, todo se queda quieto (la última imagen sigue a
 * la vista) y no se dibuja nada; el primer toque lo despierta.
 */

/** Cuánto sin tocar la pantalla antes de quedarse quieto. */
export const REST_AFTER_MS = 30_000;

export class MenuRest {
  private lastTouch = performance.now();

  constructor(target: EventTarget = window) {
    const wake = (): void => {
      this.lastTouch = performance.now();
    };
    // En captura: cuenta aunque un botón detenga el evento.
    for (const type of ['pointerdown', 'keydown', 'wheel', 'touchstart']) {
      target.addEventListener(type, wake, { capture: true, passive: true });
    }
    // Al girar o al volver de otra app el lienzo puede borrarse: se vuelve a dibujar un rato.
    target.addEventListener('resize', wake);
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', wake);
  }

  /** Vuelve a contar desde ahora (al llegar al menú desde otra pantalla). */
  touch(now = performance.now()): void {
    this.lastTouch = now;
  }

  /** Si ya pasó el rato sin tocar la pantalla. */
  resting(now = performance.now()): boolean {
    return now - this.lastTouch >= REST_AFTER_MS;
  }
}
