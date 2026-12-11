import { isAppleMobile, isInstalled } from './homeScreen';

/**
 * Arreglo para el ícono de inicio del iPhone. Al abrir el juego desde ahí con el celular en
 * horizontal, Safari a veces arma la página con el alto de la barra de estado de la vertical
 * descontado: queda una franja negra abajo y el menú se encima (Entrenamiento sobre las
 * pestañas). Girar el celular dos veces lo arreglaba. Aquí se detecta y se corrige solo.
 */

/** Lo que se sabe de la pantalla para decidir. */
export interface ViewportProbe {
  /** Ancho y alto con que el navegador armó la página. */
  readonly width: number;
  readonly height: number;
  /** El tamaño físico de la pantalla, en píxeles CSS (en iPhone, siempre en vertical). */
  readonly screenWidth: number;
  readonly screenHeight: number;
}

/** Lo más que puede faltar para creer que es este error (la barra de estado mide unos 60 px). */
const MAX_MISSING = 80;

/**
 * El alto que la página debería tener, o `null` si ya está bien o no es este caso. Solo corrige
 * cuando el ancho ocupa la pantalla entera (no es un iPad en pantalla dividida) y al alto le
 * faltan pocos píxeles.
 */
export function correctedHeight(probe: ViewportProbe): number | null {
  const long = Math.max(probe.screenWidth, probe.screenHeight);
  const short = Math.min(probe.screenWidth, probe.screenHeight);
  if (long <= 0 || short <= 0) return null;
  const landscape = probe.width > probe.height;
  const fullWidth = landscape ? long : short;
  const fullHeight = landscape ? short : long;
  if (Math.abs(probe.width - fullWidth) > 2) return null;
  const missing = fullHeight - probe.height;
  if (missing <= 2 || missing > MAX_MISSING) return null;
  return fullHeight;
}

/** Cambiar el texto de la etiqueta `viewport` obliga a Safari a rearmar la página. */
function nudgeViewportTag(): void {
  const tag = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
  if (!tag) return;
  const content = tag.content;
  tag.content = content.includes('initial-scale=1.0')
    ? content.replace('initial-scale=1.0', 'initial-scale=1')
    : content.replace('initial-scale=1', 'initial-scale=1.0');
}

/**
 * Vigila el tamaño de la página en el juego abierto desde el ícono de inicio del iPhone. Si
 * Safari la armó más baja que la pantalla, primero le pide rearmarla; si sigue baja, fija el alto
 * real en `--app-h` (lo usan `html`, `body`, el lienzo y la interfaz, ver styles.css).
 */
export function watchInstalledViewport(): void {
  if (!isAppleMobile() || !isInstalled()) return;
  const root = document.documentElement;
  let nudged = false;

  const check = (): void => {
    // Se mide sin la corrección puesta, o se mediría a sí misma.
    root.classList.remove('app-tall');
    const probe: ViewportProbe = {
      width: root.clientWidth || window.innerWidth,
      height: root.clientHeight || window.innerHeight,
      screenWidth: screen.width,
      screenHeight: screen.height,
    };
    const height = correctedHeight(probe);
    if (height === null) return;
    if (!nudged) {
      nudged = true;
      nudgeViewportTag();
      requestAnimationFrame(check);
      return;
    }
    root.style.setProperty('--app-h', `${height}px`);
    root.classList.add('app-tall');
  };

  let pending = 0;
  const soon = (): void => {
    cancelAnimationFrame(pending);
    pending = requestAnimationFrame(check);
  };
  window.addEventListener('resize', soon);
  window.addEventListener('orientationchange', () => {
    // Tras girar, Safari puede volver a equivocarse: se le da otra oportunidad de rearmarse.
    nudged = false;
    setTimeout(soon, 300);
  });
  window.addEventListener('pageshow', soon);
  window.visualViewport?.addEventListener('resize', soon);
  check();
  // Safari termina de acomodar la ventana un rato después de abrir: se revisa de nuevo.
  for (const delay of [250, 800, 2000]) setTimeout(soon, delay);
}
