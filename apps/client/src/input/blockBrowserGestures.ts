/**
 * Evita que el navegador del celular haga zoom o desplace la página mientras se juega.
 * Safari en iOS ignora `user-scalable=no` y parte de `touch-action`, así que además
 * se cancelan sus gestos de pellizco y el doble toque.
 */
export function blockBrowserGestures(target: Document = document): void {
  const cancel = (event: Event): void => event.preventDefault();
  for (const type of ['gesturestart', 'gesturechange', 'gestureend', 'dblclick', 'contextmenu']) {
    target.addEventListener(type, cancel, { passive: false });
  }
  target.addEventListener(
    'touchmove',
    (event) => {
      if (event.touches.length > 1) event.preventDefault();
    },
    { passive: false },
  );

  // Dos toques seguidos en menos de 300 ms disparan el zoom de iOS. Cancelar el segundo también
  // cancela su clic, así que en un botón no se cancela: si no, el segundo toque rápido (pasar
  // de a uno con las flechas del Vestidor, o tocar Pausa justo al soltar el joystick con el otro
  // pulgar) no hacía nada. Los botones ya no hacen zoom (`touch-action: manipulation`).
  let lastTouchEnd = 0;
  target.addEventListener(
    'touchend',
    (event) => {
      const quick = event.timeStamp - lastTouchEnd < 300;
      lastTouchEnd = event.timeStamp;
      if (quick && !tappable(event.target)) event.preventDefault();
    },
    { passive: false },
  );
}

/** Lo que se toca para hacer algo: su clic no se puede perder. */
const TAPPABLE = 'button, a, input, select, textarea, label';

function tappable(target: EventTarget | null): boolean {
  return typeof Element !== 'undefined' && target instanceof Element && !!target.closest(TAPPABLE);
}
