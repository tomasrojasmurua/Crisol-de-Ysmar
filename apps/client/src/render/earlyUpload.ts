import type * as THREE from 'three';

let renderer: THREE.WebGLRenderer | null = null;
/** Imágenes que bajaron y esperan su turno para subir a la tarjeta, en orden de llegada. */
const queue: THREE.Texture[] = [];
/** Si ya hay un turno pedido al navegador. */
let scheduled = false;
/** Antes de esto no se sube nada: el menú recién aparece y tiene que responder al dedo. */
let quietUntil = 0;

/** Cuánto se espera al abrir el juego antes de empezar a subir (el menú entra primero). */
export const EARLY_UPLOAD_QUIET_MS = 2500;
/** Tiempo de sobra que debe quedar en un rato libre para subir una más en ese mismo rato. */
const SPARE_MS = 6;

/**
 * Sube a la tarjeta gráfica una textura recién bajada, sin esperar a que se dibuje. three.js la
 * sube la primera vez que algo la usa, y con las imágenes de los efectos eso era en plena pelea
 * (el sello al primer tejido, la quemadura a la primera explosión): decodificarla y armar sus
 * mipmaps traba un cuadro en un celular. Así se hace en el menú.
 *
 * Pero no todas juntas: al abrir el juego bajan decenas en los mismos segundos en que aparece el
 * menú, y subirlas apenas llegaban era medio segundo trabado de cada segundo (medido con el
 * procesador 4 veces más lento: tres segundos seguidos en que el menú no respondía). Ahora hacen
 * fila y sube una por rato libre del navegador, después de que el menú ya entró. Lo que falte al
 * empezar una partida lo sube `flushEarlyUploads` tras la pantalla de carga.
 */
export function uploadEarly(texture: THREE.Texture): void {
  queue.push(texture);
  schedule();
}

/** Desde ahora las texturas se suben a la tarjeta de `next`, de a una y sin apuro. */
export function setEarlyUploader(next: THREE.WebGLRenderer, quietMs = EARLY_UPLOAD_QUIET_MS): void {
  renderer = next;
  quietUntil = performance.now() + quietMs;
  schedule();
}

/** Sube ya todo lo que esperaba (detrás de la pantalla de carga, antes de la pelea). */
export function flushEarlyUploads(): void {
  if (!renderer) return;
  for (const texture of queue.splice(0)) renderer.initTexture(texture);
}

/** Cuántas esperan su turno (para las pruebas). */
export function pendingEarlyUploads(): number {
  return queue.length;
}

interface Deadline {
  timeRemaining(): number;
}

function schedule(): void {
  if (scheduled || !renderer || queue.length === 0) return;
  scheduled = true;
  const wait = Math.max(0, quietUntil - performance.now());
  setTimeout(() => idle(run), wait);
}

function run(deadline: Deadline): void {
  scheduled = false;
  const target = renderer;
  if (!target) return;
  // Siempre una; más solo si el rato libre da para otra con holgura.
  do {
    const texture = queue.shift();
    if (!texture) break;
    target.initTexture(texture);
  } while (deadline.timeRemaining() > SPARE_MS);
  schedule();
}

/** Corre `task` en un rato libre (Safari no sabe avisar: a los 120 ms, de a una). */
function idle(task: (deadline: Deadline) => void): void {
  if (typeof requestIdleCallback === 'function') {
    requestIdleCallback(task, { timeout: 1500 });
    return;
  }
  setTimeout(() => task({ timeRemaining: () => 0 }), 120);
}
