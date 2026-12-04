import type { ElementId } from '@crisol/core';

/**
 * Cómo ilumina cada campamento a tu mago en el menú, sacado de su pintura: el cielo y el suelo,
 * la luz principal (la fogata, los faroles) desde adelante a la izquierda y el contraluz desde
 * atrás, del color de la magia de la aldea.
 */
export interface CampLight {
  readonly sky: string;
  readonly ground: string;
  readonly ambient: number;
  readonly key: string;
  readonly keyStrength: number;
  readonly rim: string;
  readonly rimStrength: number;
  /** Cuánto titila la luz principal (0 = quieta): las fogatas titilan, la luna no. */
  readonly flicker: number;
}

export const CAMP_LIGHTS: Readonly<Record<ElementId, CampLight>> = {
  brasa: {
    sky: '#8a5a48',
    ground: '#2a1008',
    ambient: 1.9,
    key: '#ffa25e',
    keyStrength: 4,
    rim: '#ff5a1f',
    rimStrength: 3.2,
    flicker: 0.12,
  },
  tormenta: {
    sky: '#8ea2d6',
    ground: '#121826',
    ambient: 2.1,
    key: '#a9c2ff',
    keyStrength: 3,
    rim: '#62b4ff',
    rimStrength: 5,
    flicker: 0,
  },
  marea: {
    sky: '#86a8cc',
    ground: '#0c1822',
    ambient: 2.1,
    key: '#ffd29a',
    keyStrength: 2.6,
    rim: '#6cc8ff',
    rimStrength: 4.2,
    flicker: 0.05,
  },
  raiz: {
    sky: '#7c9a78',
    ground: '#14200c',
    ambient: 2,
    key: '#ffbd6a',
    keyStrength: 3.4,
    rim: '#7dff8e',
    rimStrength: 2.4,
    flicker: 0.08,
  },
  umbra: {
    sky: '#8a6cbc',
    ground: '#12081e',
    ambient: 2,
    key: '#e0c4ff',
    keyStrength: 2.6,
    rim: '#a35cff',
    rimStrength: 4.6,
    flicker: 0,
  },
};

/** La luz de estudio de siempre, para cuando no hay campamento a la vista. */
export const STUDIO_LIGHT: CampLight = {
  sky: '#a9b2e0',
  ground: '#2a2018',
  ambient: 2.4,
  key: '#ffe2bd',
  keyStrength: 3.6,
  rim: '#9fb6ff',
  rimStrength: 2.2,
  flicker: 0,
};
