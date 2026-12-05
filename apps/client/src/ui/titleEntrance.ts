import { el } from './dom';
import { titleArtImage } from './titleArt';

/**
 * La entrada con título: al abrir una pantalla, su título labrado aparece grande al centro, se
 * escribe de izquierda a derecha con un destello que lo recorre y después vuela a su lugar en la
 * pantalla. En la Historia, que no tiene encabezado, se queda al centro y se desvanece.
 *
 * Hoy solo la usa la Historia, como portada al entrar; las demás pantallas abren con su propia
 * transición. Pasa una vez por título en cada visita y un toque la salta. Con "reducir
 * movimiento" no se muestra.
 */

/** Los títulos que ya entraron en esta visita. */
const played = new Set<string>();

/** Cuánto tarda en escribirse y quedarse quieto antes de irse a su lugar. */
const HOLD_MS = 1050;
/** Lo que tarda en volar a su lugar (o en desvanecerse, sin lugar). */
const LEAVE_MS = 450;

function reducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

/**
 * Hace entrar un título. `source` es el encabezado de la pantalla (el título vuela hasta él) o
 * solo el texto (como "Historia": se queda al centro).
 */
export function playTitleEntrance(source: HTMLElement | string): void {
  // Un cuadro después: la pantalla ya está visible y el título ya tiene su texto definitivo.
  requestAnimationFrame(() => run(source));
}

function run(source: HTMLElement | string): void {
  const text = typeof source === 'string' ? source : (source.dataset.title ?? '');
  const art = titleArtImage(text);
  if (!art || played.has(text) || reducedMotion()) return;
  const target =
    typeof source === 'string' ? null : source.querySelector<HTMLImageElement>('.title-art-image');
  if (target && (!target.complete || target.naturalWidth === 0)) return;
  played.add(text);

  const overlay = el('div', 'title-entrance');
  const veil = el('div', 'title-entrance-veil');
  const holder = el('div', 'title-entrance-art');
  const image = new Image();
  image.className = 'title-entrance-image';
  image.src = art.src;
  image.alt = '';
  holder.append(image, el('span', 'title-entrance-glint'));
  overlay.append(veil, holder);

  const width = Math.min(window.innerWidth * 0.72, window.innerHeight * 0.26 * art.ratio);
  const height = width / art.ratio;
  const left = (window.innerWidth - width) / 2;
  const top = (window.innerHeight - height) / 2 - window.innerHeight * 0.04;
  holder.style.setProperty('--title-mask', `url("${art.src}")`);
  Object.assign(holder.style, {
    width: `${width}px`,
    height: `${height}px`,
    left: `${left}px`,
    top: `${top}px`,
  });

  let finished = false;
  const finish = (): void => {
    if (finished) return;
    finished = true;
    overlay.remove();
    if (target) target.style.visibility = '';
  };
  // Un toque salta la entrada; no llega a la pantalla de abajo.
  overlay.addEventListener('pointerdown', (event) => {
    event.stopPropagation();
    finish();
  });
  overlay.addEventListener('click', (event) => event.stopPropagation());

  if (target) target.style.visibility = 'hidden';
  document.body.append(overlay);

  // Sin lugar adonde ir (la Historia) se queda más rato: es la portada.
  const hold = target ? HOLD_MS : 1600;
  const total = hold + LEAVE_MS;
  veil.animate(
    [
      { opacity: 0 },
      { opacity: 1, offset: 0.15 },
      { opacity: 1, offset: hold / total - 0.05 },
      { opacity: 0 },
    ],
    { duration: total, fill: 'forwards' },
  );
  image.animate(
    [
      { clipPath: 'inset(-20% 100% -20% 0)', filter: 'blur(2px)', opacity: 0.5 },
      { clipPath: 'inset(-20% 0% -20% 0)', filter: 'blur(0)', opacity: 1 },
    ],
    { duration: 650, easing: 'cubic-bezier(0.3, 0, 0.2, 1)', fill: 'both' },
  );

  window.setTimeout(() => {
    if (finished) return;
    const rect = target?.getBoundingClientRect();
    if (rect && rect.width > 0) {
      const scale = rect.width / width;
      holder.animate(
        [
          { transform: 'none' },
          {
            transform: `translate(${rect.left - left}px, ${rect.top - top}px) scale(${scale})`,
          },
        ],
        { duration: LEAVE_MS, easing: 'cubic-bezier(0.5, 0, 0.2, 1)', fill: 'forwards' },
      );
    } else {
      holder.animate([{ opacity: 1 }, { opacity: 0, transform: 'scale(1.04)' }], {
        duration: LEAVE_MS,
        easing: 'ease-in',
        fill: 'forwards',
      });
    }
    window.setTimeout(finish, LEAVE_MS);
  }, hold);
}
