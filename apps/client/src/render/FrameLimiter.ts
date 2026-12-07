/** En partida: más no se nota y en pantallas de 120 Hz duplicaba el trabajo (y el calor). */
export const PLAY_FPS = 60;
/** En menús, pausa y resultado: la arena de fondo se mueve lento, no hace falta más. */
export const CALM_FPS = 30;
/** Un tope un poco pasado igual vale: 144 Hz con tope 60 dibuja 72, no 48. */
const ROUNDING = 0.15;
/** Un salto de más de esto (la pestaña estuvo escondida) no cuenta para el ritmo. */
const MAX_GAP_MS = 100;
/** Menos que esto entre dos llamadas no es una pantalla de verdad (ninguna pasa de 240 Hz). */
const MIN_GAP_MS = 4;
/** Cuántos huecos entre llamadas se recuerdan para saber el ritmo de la pantalla (~1 s a 60 Hz). */
const GAPS_KEPT = 48;
/** Cada cuántos huecos nuevos se vuelve a calcular el ritmo. */
const RECOMPUTE_EVERY = 8;
/** Con menos huecos que esto todavía no se sabe el ritmo: se dibuja en cada llamada. */
const MIN_GAPS = 8;
/** El ritmo es el hueco que deja por debajo a esta parte de los huecos recordados. */
const RATE_PERCENTILE = 0.4;

/**
 * Decide si este cuadro de la pantalla se dibuja o se salta, para no pasar de un tope de
 * cuadros por segundo. Dibujar de más calienta el celular y gasta batería sin verse mejor.
 *
 * Siempre dibuja uno de cada N cuadros de la pantalla, con N entero: así el ritmo queda parejo.
 * Con un tope por tiempo, una pantalla de 90 Hz quedaba en 45 fps disparejos; ahora va a 90.
 *
 * El ritmo de la pantalla es el hueco que deja por debajo al 40% de los huecos del
 * último segundo, no el promedio ni el más corto:
 * - El promedio engaña cuando dibujar tarda más que un cuadro de 120 Hz: la llamada siguiente
 *   llega dos cuadros después y el promedio (8 y 17 ms, unos 12) parecía una pantalla de 80 Hz.
 *   Se dibujaba en cada llamada: en un Galaxy A35 el juego iba a 120 cuadros a ratos y a 60 a
 *   ratos, con el doble de trabajo gráfico y un ritmo disparejo.
 * - El más corto engaña con el vaivén de Safari: una llamada que llega 10 ms tarde deja la
 *   siguiente a 7 ms, y una sola así hacía creer que el iPhone era de 150 Hz. Entonces se
 *   saltaba cada llamada que llegaba un poco antes de tiempo: un cuadro de 33 ms, un jalón, unas
 *   2 veces por segundo (el informe del 5 de diciembre decía "120 Hz", "150 Hz" y "180 Hz" en
 *   iPhones que dibujan a 60).
 * Por la misma razón se cuentan los cuadros de pantalla que pasaron, no las llamadas, y nunca se
 * salta una llamada que llega cuando el cuadro ya tocaba (medio cuadro de pantalla de holgura).
 */
export class FrameLimiter {
  private lastCall = Number.NaN;
  private lastDrawn = Number.NaN;
  /** Los últimos huecos entre llamadas, en ronda. */
  private readonly gaps: number[] = [];
  private nextGap = 0;
  private sinceRecompute = 0;
  private interval = 0;
  /** Cuadros de pantalla desde el último dibujado. */
  private elapsed = 0;
  /** De cuántos cuadros de pantalla se dibujó uno en la última llamada (1: todos). */
  every = 1;

  /** Cada cuánto llama la pantalla (ms); 0 si aún no se sabe. */
  get screenIntervalMs(): number {
    return this.interval;
  }

  /** Si toca dibujar en `now` con ese tope. Hay que llamarlo en cada cuadro de la pantalla. */
  ready(now: number, fps: number): boolean {
    const gap = now - this.lastCall;
    this.lastCall = now;
    const counted = gap >= MIN_GAP_MS && gap < MAX_GAP_MS;
    if (counted) this.remember(gap);
    const screenMs = this.interval;
    if (screenMs <= 0 || !counted) return this.draw(now);
    const every = Math.max(1, Math.floor(1000 / screenMs / fps + ROUNDING));
    this.every = every;
    if (every === 1) return this.draw(now);
    this.elapsed += Math.max(1, Math.round(gap / screenMs));
    if (this.elapsed < every && now - this.lastDrawn < (every - 0.5) * screenMs) return false;
    return this.draw(now);
  }

  private draw(now: number): true {
    this.elapsed = 0;
    this.lastDrawn = now;
    if (this.interval <= 0) this.every = 1;
    return true;
  }

  private remember(gap: number): void {
    if (this.gaps.length < GAPS_KEPT) this.gaps.push(gap);
    else this.gaps[this.nextGap] = gap;
    this.nextGap = (this.nextGap + 1) % GAPS_KEPT;
    this.sinceRecompute += 1;
    if (this.gaps.length < MIN_GAPS) return;
    // Al principio se calcula en cada llamada; después, cada tanto (ordenar 48 números).
    if (this.interval > 0 && this.sinceRecompute < RECOMPUTE_EVERY) return;
    this.sinceRecompute = 0;
    const sorted = [...this.gaps].sort((a, b) => a - b);
    this.interval = sorted[Math.floor((sorted.length - 1) * RATE_PERCENTILE)] ?? 0;
  }
}

/** Cuánto se mide con el tope puesto antes de juzgarlo. */
const GUARD_WINDOW_MS = 20_000;
/** Tirones (cuadros de más de 50 ms) por minuto desde los que el tope hace más mal que bien. */
const GUARD_HITCHES_PER_MIN = 12;
const HITCH_MS = 50;

/**
 * Vigila el tope de 60 en pantallas rápidas. En un Galaxy A35 (Chrome, 120 Hz) dibujar uno de
 * cada dos cuadros daba 35 a 80 tirones por minuto, y en los ratos en que su pantalla bajaba sola
 * a 60 Hz iba perfecto (19-11). Sin tope, el 17-11, eran 23. Si con el tope el juego se traba,
 * se quita por el resto de la visita: la fluidez manda sobre el calor.
 *
 * Con perfil fluido (Mali y compañía, ver `platform/gpuTier.ts`) se parte sin tope: el A35
 * pasaba los primeros 20 s de cada partida con 60 a 90 tirones por minuto hasta que se quitaba
 * (21 de noviembre). En esos celulares sin tope anda mejor siempre.
 */
export class CapGuard {
  private measuredMs = 0;
  private hitches = 0;
  released: boolean;

  constructor(releasedFromStart = false) {
    this.released = releasedFromStart;
  }

  /** Un cuadro dibujado. `capped`: si se saltaron cuadros de pantalla para llegar a él. */
  sample(frameMs: number, capped: boolean): boolean {
    if (this.released || !capped) return false;
    this.measuredMs += frameMs;
    if (frameMs > HITCH_MS) this.hitches++;
    if (this.measuredMs < GUARD_WINDOW_MS) return false;
    const perMinute = (this.hitches * 60_000) / this.measuredMs;
    this.measuredMs = 0;
    this.hitches = 0;
    if (perMinute < GUARD_HITCHES_PER_MIN) return false;
    this.released = true;
    return true;
  }
}
