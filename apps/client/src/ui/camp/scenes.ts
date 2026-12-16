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
  /** Desde dónde y hasta dónde se ven los hilos pintados, en % del alto (arriba: 0 si se omite). */
  readonly threadsTop?: number;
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
const LAMP = '#ffb35a';

export const CAMP_SCENES: Readonly<Record<ElementId, CampScene>> = {
  brasa: {
    threads: [52.7, 54.2, 55.8, 57.3, 58.8],
    threadsTop: 39,
    threadsBottom: 47,
    glows: [
      { x: 17.5, y: 54, w: 7, h: 10, kind: 'fire', color: FIRE },
      { x: 84, y: 77, w: 11, h: 14, kind: 'fire', color: FIRE, delay: 0.5 },
      { x: 90.5, y: 36.5, w: 5, h: 8, kind: 'fire', color: FIRE, delay: 0.9 },
      { x: 6, y: 50, w: 4, h: 7, kind: 'lantern', color: LAMP, delay: 0.3 },
      { x: 24, y: 49, w: 4, h: 7, kind: 'lantern', color: LAMP, delay: 1.2 },
      { x: 44, y: 52, w: 16, h: 5, kind: 'lava', color: '#ff5a1e' },
      { x: 66, y: 53, w: 16, h: 5, kind: 'lava', color: '#ff5a1e', delay: 2 },
      { x: 55.5, y: 48, w: 10, h: 5, kind: 'lava', color: '#ff7a2e', delay: 3.5 },
    ],
    cloth: [
      { x: 15.5, y: 42, w: 2, h: 7, pin: 'top', sway: 0.3, period: 4.2 },
      { x: 85.5, y: 43, w: 2, h: 6, pin: 'top', sway: 0.3, period: 4.8 },
      { x: 90.5, y: 63, w: 5, h: 17, pin: 'top', sway: 0.6, period: 5.5 },
    ],
    particles: {
      kind: 'embers',
      count: 70,
      from: [
        [17.5, 52, 3],
        [84, 73, 6],
        [90.5, 35, 2],
        [55, 50, 20],
        [50, 102, 100],
      ],
    },
    mist: [
      { y: 30, h: 20, color: 'rgba(130, 110, 100, 0.14)' },
      { y: 44, h: 16, color: 'rgba(120, 95, 85, 0.12)' },
    ],
  },
  tormenta: {
    threads: [47.6, 48.8, 49.9, 51.1, 52.3],
    threadsTop: 2,
    threadsBottom: 41,
    glows: [
      { x: 2, y: 53, w: 6, h: 9, kind: 'fire', color: FIRE },
      { x: 76.5, y: 57, w: 5, h: 7, kind: 'fire', color: FIRE, delay: 0.6 },
      { x: 87, y: 43, w: 3, h: 5, kind: 'lantern', color: LAMP, delay: 1.5 },
      { x: 50, y: 44, w: 14, h: 4, kind: 'lantern', color: LAMP, delay: 0.7 },
    ],
    cloth: [
      { x: 5, y: 33, w: 2.6, h: 15, pin: 'top', sway: 0.5, period: 3.6 },
      { x: 91.5, y: 40, w: 3, h: 17, pin: 'top', sway: 0.55, period: 3.1 },
    ],
    particles: { kind: 'rain', count: 90 },
    mist: [
      { y: 36, h: 18, color: 'rgba(150, 170, 200, 0.12)' },
      { y: 46, h: 14, color: 'rgba(140, 160, 190, 0.1)' },
    ],
    lightning: true,
  },
  marea: {
    threads: [47.6, 49.1, 50, 51.1, 52.6],
    threadsTop: 14,
    threadsBottom: 34,
    glows: [
      { x: 10.5, y: 38, w: 4, h: 7, kind: 'lantern', color: '#ffc46a' },
      { x: 4.8, y: 56, w: 3, h: 5, kind: 'lantern', color: '#ffc46a', delay: 0.8 },
      { x: 6.8, y: 57, w: 2, h: 3, kind: 'lantern', color: '#ffc46a', delay: 1.6 },
      { x: 79, y: 47, w: 2.6, h: 4, kind: 'lantern', color: '#ffc46a', delay: 0.4 },
      { x: 96, y: 53, w: 3, h: 5, kind: 'lantern', color: '#ffc46a', delay: 1.1 },
      { x: 50, y: 37, w: 12, h: 4, kind: 'lantern', color: '#ffc46a', delay: 2.1 },
    ],
    cloth: [{ x: 13.5, y: 21, w: 4, h: 16, pin: 'top', sway: 0.6, period: 6.4 }],
    particles: { kind: 'snow', count: 70 },
    mist: [
      { y: 30, h: 14, color: 'rgba(170, 200, 225, 0.13)' },
      { y: 42, h: 16, color: 'rgba(160, 190, 215, 0.1)' },
    ],
    water: { x: 30, y: 39, w: 70, h: 14 },
  },
  raiz: {
    threads: [52.4, 54.1, 55.7, 57.4, 59],
    threadsTop: 2,
    threadsBottom: 30,
    glows: [
      { x: 3, y: 30, w: 4.5, h: 8, kind: 'lantern', color: '#ffad4a' },
      { x: 24.5, y: 22, w: 4, h: 7, kind: 'lantern', color: '#ffad4a', delay: 1.3 },
      { x: 29, y: 15.5, w: 4, h: 7, kind: 'lantern', color: '#ffad4a', delay: 0.6 },
      { x: 75.5, y: 39, w: 3.5, h: 7, kind: 'lantern', color: '#ffad4a', delay: 2 },
      { x: 82.5, y: 35, w: 2.4, h: 4, kind: 'lantern', color: '#ffad4a', delay: 1.6 },
      { x: 70, y: 44, w: 3, h: 4, kind: 'lantern', color: '#ffcf6a', delay: 0.9 },
      { x: 24, y: 49, w: 3, h: 4, kind: 'lantern', color: '#ffcf6a', delay: 2.4 },
      { x: 84.5, y: 51, w: 9, h: 11, kind: 'fire', color: FIRE },
    ],
    cloth: [
      { x: 8.5, y: 25, w: 5.5, h: 24, pin: 'top', sway: 0.5, period: 5 },
      { x: 92.5, y: 30, w: 5, h: 18, pin: 'top', sway: 0.45, period: 5.6 },
    ],
    particles: { kind: 'fireflies', count: 34 },
    mist: [
      { y: 36, h: 14, color: 'rgba(120, 160, 120, 0.1)' },
      { y: 50, h: 14, color: 'rgba(90, 130, 100, 0.1)' },
    ],
  },
  umbra: {
    threads: [50, 51.1, 52.2, 53.3, 54.4],
    threadsTop: 0,
    threadsBottom: 29,
    glows: [
      { x: 5.5, y: 42, w: 3.5, h: 6, kind: 'lantern', color: LAMP },
      { x: 72.5, y: 53.5, w: 2.4, h: 4, kind: 'lantern', color: LAMP, delay: 1.4 },
      { x: 78.5, y: 67, w: 6, h: 9, kind: 'fire', color: FIRE, delay: 0.7 },
      { x: 94, y: 70, w: 5, h: 8, kind: 'lantern', color: LAMP, delay: 2.1 },
      { x: 46, y: 61, w: 10, h: 5, kind: 'lava', color: '#a24bff', delay: 1 },
      { x: 27, y: 37, w: 3, h: 3, kind: 'lava', color: '#a24bff', delay: 2.5 },
      { x: 66, y: 42, w: 3, h: 3, kind: 'lava', color: '#a24bff', delay: 0.4 },
    ],
    cloth: [
      { x: 9.5, y: 18, w: 4, h: 19, pin: 'top', sway: 0.45, period: 3.8 },
      { x: 80.3, y: 36, w: 4.5, h: 22, pin: 'top', sway: 0.5, period: 5.2 },
    ],
    particles: { kind: 'motes', count: 40 },
    mist: [
      { y: 36, h: 20, color: 'rgba(140, 100, 190, 0.14)' },
      { y: 52, h: 16, color: 'rgba(110, 80, 160, 0.12)' },
    ],
  },
};
