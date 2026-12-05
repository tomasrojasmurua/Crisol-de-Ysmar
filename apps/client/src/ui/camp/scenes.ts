import type { ElementId } from '@crisol/core';

/**
 * Lo que se mueve en el campamento de cada Linaje (`public/campamento/<elemento>.webp`). Todas
 * las medidas van en % de la pintura (16:9), medidas sobre la imagen original: si se cambia una
 * pintura, hay que volver a ubicar sus luces, telas y hilos.
 */

/** Un brillo que vive sobre una luz pintada. */
export interface CampGlow {
  /** Centro y tamaño, en % de la pintura. */
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  /**
   * fire: titila rápido · lantern: respira lento · lava: late muy lento · flash: el relámpago ·
   * blink: unos ojos que se cierran de vez en cuando.
   */
  readonly kind: 'fire' | 'lantern' | 'lava' | 'blink';
  readonly color: string;
  /** Desfase en segundos, para que dos fuegos no titilen juntos. */
  readonly delay?: number;
}

/**
 * Una tela (bandera, cinta, vela rota) que ondea: se corta en franjas de la misma pintura y cada
 * franja se mece un poco más que la anterior, como si el viento la tomara desde su amarre.
 *
 * Solo sirve para telas que llenan su rectángulo (banderas rectas): todo lo que queda dentro del
 * rectángulo se mueve con la tela, así que una cinta en diagonal o un velo rasgado arrastraría el
 * cielo y las montañas de atrás. Esas van recortadas aparte (`image`).
 */
export interface CampCloth {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  /** De dónde cuelga: top (bandera) o left/right (cinta al viento). */
  readonly pin: 'top' | 'left' | 'right';
  /** Cuánto se mueve la punta suelta, en % del ancho de la pantalla. */
  readonly sway: number;
  /** Segundos de un vaivén completo. */
  readonly period: number;
  /**
   * La tela recortada aparte, con fondo transparente (`public/campamento/…`). Así puede ser
   * rasgada o en diagonal: debajo queda la pintura limpia, sin la tela, y no se arrastra nada.
   */
  readonly image?: string;
}

export type ParticleKind = 'embers' | 'rain' | 'snow' | 'fireflies' | 'motes';

export interface CampScene {
  /** Dónde nace cada uno de los cinco hilos del Crisol (x en %, de izquierda a derecha). */
  readonly threads: readonly number[];
  /** Hasta dónde bajan los hilos, en % del alto. */
  readonly threadsBottom: number;
  readonly glows: readonly CampGlow[];
  readonly cloth: readonly CampCloth[];
  readonly particles: {
    readonly kind: ParticleKind;
    /** Cuántas a la vez en Alta (en Liviana, la mitad). */
    readonly count: number;
    /** De dónde salen, [x, y, ancho] en %; sin fuentes, de toda la pantalla. */
    readonly from?: readonly (readonly [number, number, number])[];
  };
  /** Niebla o humo que pasa: alto de la franja (y, h en %) y su color. */
  readonly mist: readonly { readonly y: number; readonly h: number; readonly color: string }[];
  /** Relámpagos lejanos que aclaran el cielo de vez en cuando. */
  readonly lightning?: boolean;
  /** Agua con reflejos que corren (x, y, w, h en %). */
  readonly water?: {
    readonly x: number;
    readonly y: number;
    readonly w: number;
    readonly h: number;
  };
}

const FIRE = '#ff8a3a';

export const CAMP_SCENES: Readonly<Record<ElementId, CampScene>> = {
  brasa: {
    threads: [62, 66, 70, 74.5, 78.6],
    threadsBottom: 9,
    glows: [
      { x: 11.5, y: 68, w: 15, h: 20, kind: 'fire', color: FIRE },
      { x: 15.2, y: 50, w: 9, h: 13, kind: 'fire', color: FIRE, delay: 0.5 },
      { x: 28.8, y: 45.5, w: 6, h: 8, kind: 'fire', color: FIRE, delay: 0.9 },
      { x: 81, y: 52, w: 8, h: 11, kind: 'fire', color: FIRE, delay: 0.3 },
      { x: 97, y: 48, w: 7, h: 14, kind: 'fire', color: FIRE, delay: 1.2 },
      { x: 44, y: 24, w: 14, h: 7, kind: 'lava', color: '#ff5a1e' },
      { x: 36, y: 31.5, w: 10, h: 5, kind: 'lava', color: '#ff5a1e', delay: 2 },
      { x: 92, y: 18, w: 12, h: 7, kind: 'lava', color: '#ff5a1e', delay: 3.5 },
      { x: 18, y: 14, w: 5, h: 6, kind: 'lava', color: '#ff5a1e', delay: 1 },
    ],
    cloth: [
      { x: 5, y: 1, w: 10.5, h: 42, pin: 'top', sway: 1.35, period: 5.5 },
      { x: 27.6, y: 26.5, w: 3.6, h: 13.5, pin: 'top', sway: 0.66, period: 4.2 },
      { x: 83.8, y: 28.5, w: 4.2, h: 16.5, pin: 'top', sway: 0.75, period: 4.8 },
    ],
    particles: {
      kind: 'embers',
      count: 70,
      from: [
        [11.5, 66, 8],
        [15.2, 48, 4],
        [81, 50, 4],
        [28.8, 44, 2],
        [50, 102, 100],
      ],
    },
    mist: [
      { y: 18, h: 22, color: 'rgba(130, 110, 100, 0.14)' },
      { y: 30, h: 18, color: 'rgba(120, 95, 85, 0.12)' },
    ],
  },
  tormenta: {
    threads: [66, 69.6, 73, 76.4, 79.6],
    threadsBottom: 13,
    glows: [
      { x: 17.6, y: 53, w: 5, h: 8, kind: 'fire', color: '#4fb6ff' },
      { x: 84, y: 61, w: 5, h: 8, kind: 'fire', color: '#4fb6ff', delay: 0.6 },
      { x: 26.4, y: 22, w: 3, h: 6, kind: 'fire', color: '#7cd0ff', delay: 0.3 },
      { x: 30.8, y: 17.5, w: 2.4, h: 4, kind: 'fire', color: '#7cd0ff', delay: 1 },
      { x: 95.6, y: 20, w: 3.2, h: 7, kind: 'fire', color: '#7cd0ff', delay: 0.8 },
      { x: 14, y: 58, w: 4, h: 6, kind: 'lantern', color: '#ffb35a' },
      { x: 85, y: 78, w: 5, h: 7, kind: 'lantern', color: '#ffb35a', delay: 1.5 },
      { x: 91.5, y: 71, w: 4, h: 6, kind: 'lantern', color: '#ffb35a', delay: 0.7 },
      { x: 7, y: 66, w: 6, h: 28, kind: 'lantern', color: '#3a9dff', delay: 2 },
    ],
    cloth: [
      { x: 7, y: 0, w: 11, h: 38, pin: 'top', sway: 1.65, period: 3.6 },
      {
        x: 22,
        y: 0,
        w: 20.62,
        h: 14.67,
        pin: 'left',
        sway: 1.6,
        period: 2.8,
        image: 'tormenta-cinta-roja.webp',
      },
      {
        x: 69,
        y: 28,
        w: 26.25,
        h: 22.89,
        pin: 'right',
        sway: 1.8,
        period: 3.1,
        image: 'tormenta-cinta-azul.webp',
      },
    ],
    particles: { kind: 'rain', count: 90 },
    mist: [
      { y: 32, h: 26, color: 'rgba(150, 170, 200, 0.12)' },
      { y: 48, h: 18, color: 'rgba(140, 160, 190, 0.1)' },
    ],
    lightning: true,
  },
  marea: {
    threads: [63.4, 67.8, 71.6, 76, 80.4],
    threadsBottom: 11,
    glows: [
      { x: 13.2, y: 87, w: 5, h: 7, kind: 'lantern', color: '#ffc46a' },
      { x: 15, y: 90, w: 4, h: 6, kind: 'lantern', color: '#ffc46a', delay: 0.8 },
      { x: 19.3, y: 91, w: 4, h: 6, kind: 'lantern', color: '#ffc46a', delay: 1.6 },
      { x: 23.4, y: 92, w: 4, h: 6, kind: 'lantern', color: '#ffc46a', delay: 0.4 },
      { x: 13.4, y: 65, w: 3, h: 5, kind: 'lantern', color: '#ffc46a', delay: 1.1 },
      { x: 15.4, y: 64, w: 3, h: 5, kind: 'lantern', color: '#ffc46a', delay: 2.1 },
      { x: 17.4, y: 68, w: 3, h: 5, kind: 'lantern', color: '#ffc46a', delay: 0.2 },
      { x: 22, y: 66, w: 4, h: 4, kind: 'lantern', color: '#ffc46a', delay: 1.4 },
      { x: 91.5, y: 37.5, w: 4, h: 7, kind: 'lantern', color: '#ffc46a', delay: 0.6 },
      { x: 92.5, y: 52, w: 3, h: 6, kind: 'lantern', color: '#ffc46a', delay: 1.9 },
      { x: 76, y: 47.5, w: 2.4, h: 4, kind: 'lantern', color: '#ffc46a', delay: 2.5 },
      { x: 86.5, y: 48, w: 2.4, h: 4, kind: 'lantern', color: '#ffc46a', delay: 1.2 },
      { x: 23, y: 44, w: 14, h: 7, kind: 'lava', color: '#ffb35a', delay: 1 },
    ],
    cloth: [
      { x: 8, y: 1, w: 10.5, h: 39, pin: 'top', sway: 1.05, period: 6.4 },
      { x: 30, y: 26, w: 2.8, h: 7, pin: 'top', sway: 0.36, period: 4.6 },
      { x: 36.6, y: 37, w: 2.2, h: 5.5, pin: 'top', sway: 0.3, period: 4 },
    ],
    particles: { kind: 'snow', count: 70 },
    mist: [
      { y: 36, h: 18, color: 'rgba(170, 200, 225, 0.13)' },
      { y: 56, h: 22, color: 'rgba(160, 190, 215, 0.1)' },
    ],
    water: { x: 26, y: 44, w: 52, h: 30 },
  },
  raiz: {
    threads: [65, 68.8, 72.6, 76.6, 80],
    threadsBottom: 13,
    glows: [
      { x: 15.4, y: 21.5, w: 4, h: 7, kind: 'lantern', color: '#ffad4a' },
      { x: 8.6, y: 45, w: 3.5, h: 6, kind: 'lantern', color: '#ffad4a', delay: 1.3 },
      { x: 91.6, y: 24.5, w: 4.5, h: 8, kind: 'lantern', color: '#ffad4a', delay: 0.6 },
      { x: 86.6, y: 33.5, w: 2.6, h: 5, kind: 'lantern', color: '#ffad4a', delay: 2 },
      { x: 89.4, y: 27.5, w: 2.4, h: 4, kind: 'lantern', color: '#ffad4a', delay: 1.6 },
      { x: 17.2, y: 54.5, w: 8, h: 8, kind: 'fire', color: FIRE },
      { x: 7.4, y: 76, w: 6, h: 6, kind: 'lantern', color: '#9cff8a', delay: 0.9 },
      { x: 9.2, y: 81, w: 4, h: 5, kind: 'lantern', color: '#9cff8a', delay: 2.4 },
      { x: 92, y: 68, w: 6, h: 6, kind: 'lantern', color: '#ffcf6a', delay: 1.8 },
      { x: 97.6, y: 62, w: 4, h: 5, kind: 'lantern', color: '#c8ff9a', delay: 0.4 },
      { x: 43.8, y: 41, w: 3, h: 4, kind: 'fire', color: FIRE, delay: 0.7 },
    ],
    cloth: [{ x: 17.6, y: 20, w: 3, h: 12, pin: 'top', sway: 0.36, period: 5 }],
    particles: { kind: 'fireflies', count: 34 },
    mist: [
      { y: 40, h: 20, color: 'rgba(120, 160, 120, 0.1)' },
      { y: 58, h: 16, color: 'rgba(90, 130, 100, 0.1)' },
    ],
  },
  umbra: {
    threads: [68, 71.6, 75.2, 79, 83],
    threadsBottom: 11,
    glows: [
      { x: 8.6, y: 63, w: 8, h: 12, kind: 'lantern', color: '#c06bff' },
      { x: 18, y: 57.5, w: 4, h: 7, kind: 'lantern', color: '#c06bff', delay: 1.4 },
      { x: 25.4, y: 56.5, w: 3, h: 6, kind: 'lantern', color: '#c06bff', delay: 0.7 },
      { x: 91.6, y: 84, w: 6, h: 10, kind: 'lantern', color: '#c06bff', delay: 2.1 },
      { x: 24, y: 31, w: 12, h: 8, kind: 'lava', color: '#a24bff', delay: 1 },
      { x: 63.8, y: 63.2, w: 2.2, h: 2.4, kind: 'blink', color: '#d79bff' },
      { x: 81.4, y: 76.8, w: 2.2, h: 2.4, kind: 'blink', color: '#d79bff', delay: 3.3 },
    ],
    cloth: [
      { x: 13, y: 7, w: 2.6, h: 9, pin: 'top', sway: 0.36, period: 3.8 },
      {
        x: 11.44,
        y: 0,
        w: 41.12,
        h: 30.22,
        pin: 'left',
        sway: 1.5,
        period: 4.4,
        image: 'umbra-velo.webp',
      },
      {
        x: 85.12,
        y: 27.67,
        w: 14.88,
        h: 48.56,
        pin: 'right',
        sway: 1.2,
        period: 5.2,
        image: 'umbra-tela-derecha.webp',
      },
    ],
    particles: { kind: 'motes', count: 40 },
    mist: [
      { y: 42, h: 26, color: 'rgba(140, 100, 190, 0.14)' },
      { y: 64, h: 22, color: 'rgba(110, 80, 160, 0.12)' },
    ],
  },
};
