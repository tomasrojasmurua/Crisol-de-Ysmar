import { flushEarlyUploads } from '../render/earlyUpload';
import type { GameScene } from '../render/GameScene';
import { preloadSkinnedWizard } from '../render/wizard/SkinnedWizard';
import type { LoadingInfo, MatchLoading } from '../ui/MatchLoading';

/**
 * Cuánto se queda a la vista la pantalla de carga. Se espera a que todo esté listo (hechiceros,
 * sombreadores y hechizos cebados): Tomás prefiere una carga más larga a una partida con tirones.
 * Contra la IA la partida espera quieta detrás. En red la Sala espera a que todos terminen de
 * cargar (o a su tope, `LOADING_TICKS` en la Sala) y recién ahí empieza, igual para todos.
 * Los topes de aquí son solo por si algo no baja nunca (sin señal).
 */
const LIMITS = {
  local: { minMs: 1500, maxMs: 20_000 },
  online: { minMs: 600, maxMs: 16_000 },
} as const;

/** En red: avisar a la Sala que este celular terminó y saber si los demás también. */
export interface MatchSync {
  markLoaded(): void;
  /** La Sala todavía espera a alguien (la partida no empezó). */
  readonly syncing: boolean;
}

/**
 * Qué hace la partida mientras la pantalla de carga la tapa:
 * - `hidden`: no se dibuja. Se arman las vistas y se compilan los sombreadores sin bloquear.
 * - `drawing`: se dibuja detrás de la pantalla un par de cuadros, para que lo último (texturas,
 *   algún sombreador suelto) se pague ahí y no en el primer cuadro a la vista.
 * - `off`: sin pantalla de carga.
 */
export type LoadStage = 'off' | 'hidden' | 'drawing';

/**
 * Prepara cada partida antes de mostrarla: baja los hechiceros de Meshy de todos los magos y
 * compila los sombreadores con el mapa, los magos y las luces de esa partida. Antes se pagaba en
 * los primeros segundos de pelea: un modelo que llegaba tarde (y cambiaba a la vista) o un
 * sombreador nuevo eran un tirón con todos ya jugando.
 */
export class MatchLoader {
  stage: LoadStage = 'off';
  /** Cada carga nueva (o cancelada) deja vieja a la anterior. */
  private token = 0;

  constructor(
    private readonly screen: MatchLoading,
    private readonly view: GameScene,
  ) {}

  get loading(): boolean {
    return this.stage !== 'off';
  }

  /**
   * Muestra la pantalla, prepara la partida que ya se armó (con `beginMatch`) y la deja ver.
   * Devuelve false si se canceló a medio camino (volvió al menú o empezó otra).
   */
  async run(
    info: LoadingInfo,
    outfits: readonly string[],
    sync: MatchSync | null,
  ): Promise<boolean> {
    const token = ++this.token;
    const limits = sync ? LIMITS.online : LIMITS.local;
    const started = performance.now();
    const deadline = started + limits.maxMs;
    const stale = (): boolean => token !== this.token;
    this.stage = 'hidden';
    this.screen.show(info);

    // 1. Los hechiceros (casi siempre ya bajaron en el menú o en la sala de espera).
    const wanted = [...new Set(outfits)];
    let arrived = 0;
    const step = (): void => {
      arrived++;
      if (!stale()) this.screen.progress(0.08 + (0.6 * arrived) / Math.max(1, wanted.length));
    };
    this.screen.progress(0.08);
    await until(
      Promise.all(wanted.map((outfit) => preloadSkinnedWizard([outfit]).then(step, step))),
      deadline,
    );
    if (stale()) return false;

    // 2. Un cuadro sin dibujar: la partida arma sus vistas (magos ya con su modelo, bestias,
    //    santuarios) para que la compilación las alcance a todas.
    await nextFrame();
    if (stale()) return false;
    // Lo que aún esperaba su turno para subir a la tarjeta, ahora y no en plena pelea.
    flushEarlyUploads();
    this.screen.progress(0.72);
    // Si se entró rápido desde el menú, la preparación de los hechizos termina aquí.
    await until(this.view.warmup.hurry(), deadline);
    if (stale()) return false;
    await until(this.view.warmUp(true), deadline);
    if (stale()) return false;
    // Lo que el menú no alcanzó a cebar (cada hechizo dibujado una vez en un píxel): si no, el
    // primer hechizo de cada tipo trababa la pelea al aparecer, aunque ya estuviera compilado.
    this.view.primeSpells();

    // 3. Dos cuadros dibujados detrás de la pantalla.
    this.stage = 'drawing';
    this.screen.progress(0.9);
    await nextFrame();
    await nextFrame();
    // 4. En red, hasta que todos terminen: la Sala da la partida por empezada a la vez para todos.
    if (sync) {
      sync.markLoaded();
      this.screen.progress(0.96);
      while (sync.syncing && performance.now() < deadline) {
        await nextFrame();
        if (stale()) return false;
      }
    }
    const rest = started + limits.minMs - performance.now();
    if (rest > 0) await wait(rest);
    if (stale()) return false;
    this.stage = 'off';
    this.screen.hide();
    return true;
  }

  /** Se fue al menú (o a otra partida) a media carga. */
  cancel(): void {
    this.token++;
    this.stage = 'off';
    this.screen.hideNow();
  }
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function nextFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

/** Espera `task`, pero no más allá de `deadline` (`performance.now()`). */
function until(task: Promise<unknown>, deadline: number): Promise<void> {
  const left = Math.max(0, deadline - performance.now());
  return Promise.race([task.then(noop, noop), wait(left)]);
}

function noop(): void {}
