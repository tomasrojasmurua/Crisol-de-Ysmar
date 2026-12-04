import type { ElementId } from '@crisol/core';
import type { CampSoundscape } from './campSoundscape';

/** Qué suena en cada campamento (ver `CampSoundscape`). Los volúmenes van de 0 a 1. */

export interface Bed {
  readonly type: BiquadFilterType;
  readonly freq: number;
  readonly q?: number;
  readonly level: number;
  /** El filtro sube y baja `depth` Hz a `rate` vueltas por segundo. */
  readonly sweep?: { readonly rate: number; readonly depth: number };
  /** El volumen sube y baja (`depth` es la parte del volumen que se mueve). */
  readonly swell?: { readonly rate: number; readonly depth: number };
}

export interface Detail {
  readonly name: string;
  /** Cada cuántos segundos, en promedio. */
  readonly every: number;
  readonly play: (scape: CampSoundscape, at: number) => void;
}

export const BEDS: Readonly<Record<ElementId, readonly Bed[]>> = {
  brasa: [
    // El soplido de la fogata y el retumbo de la lava a lo lejos.
    { type: 'lowpass', freq: 650, level: 0.12, swell: { rate: 0.4, depth: 0.5 } },
    { type: 'lowpass', freq: 140, q: 1.2, level: 0.22, swell: { rate: 0.06, depth: 0.4 } },
  ],
  tormenta: [
    // Viento que silba entre los mástiles y la lluvia.
    {
      type: 'bandpass',
      freq: 520,
      q: 1.1,
      level: 0.32,
      sweep: { rate: 0.07, depth: 260 },
      swell: { rate: 0.09, depth: 0.6 },
    },
    { type: 'highpass', freq: 3200, level: 0.05, swell: { rate: 0.05, depth: 0.3 } },
  ],
  marea: [
    // Viento frío y bajo; las olas van aparte.
    {
      type: 'bandpass',
      freq: 380,
      q: 0.8,
      level: 0.14,
      sweep: { rate: 0.05, depth: 120 },
      swell: { rate: 0.06, depth: 0.5 },
    },
  ],
  raiz: [
    // Hojas que se mueven muy arriba.
    {
      type: 'bandpass',
      freq: 2400,
      q: 0.6,
      level: 0.08,
      sweep: { rate: 0.08, depth: 700 },
      swell: { rate: 0.12, depth: 0.7 },
    },
  ],
  umbra: [
    // Un aire hueco, casi un susurro sin palabras.
    {
      type: 'bandpass',
      freq: 1500,
      q: 3,
      level: 0.08,
      sweep: { rate: 0.11, depth: 700 },
      swell: { rate: 0.07, depth: 0.85 },
    },
  ],
};

export const DETAILS: Readonly<Record<ElementId, readonly Detail[]>> = {
  brasa: [
    {
      name: 'chasquido',
      every: 0.14,
      play: (s, at) => {
        const length = 0.008 + Math.random() * 0.03;
        s.burst(
          at,
          length,
          'highpass',
          1800 + Math.random() * 3000,
          0.8,
          0.05 + Math.random() * 0.2,
        );
      },
    },
    {
      name: 'leño',
      every: 2.2,
      play: (s, at) => s.burst(at, 0.06, 'bandpass', 500 + Math.random() * 500, 1.5, 0.6),
    },
  ],
  tormenta: [
    {
      name: 'gota',
      every: 0.35,
      play: (s, at) => s.burst(at, 0.02, 'bandpass', 2500 + Math.random() * 2500, 4, 0.06),
    },
  ],
  marea: [
    {
      name: 'ola',
      every: 5,
      play: (s, at) => {
        const length = 4 + Math.random() * 2.5;
        const { gain, filter } = s.burst(at, length, 'lowpass', 260, 0.6, 0.0001);
        gain.gain.cancelScheduledValues(at);
        gain.gain.setValueAtTime(0.0001, at);
        gain.gain.exponentialRampToValueAtTime(0.32, at + length * 0.45);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
        filter.frequency.setValueAtTime(260, at);
        filter.frequency.exponentialRampToValueAtTime(1300, at + length * 0.5);
        filter.frequency.exponentialRampToValueAtTime(300, at + length);
      },
    },
    {
      name: 'hielo',
      every: 9,
      play: (s, at) => s.burst(at, 0.05, 'bandpass', 3200, 6, 0.12),
    },
  ],
  raiz: [
    {
      name: 'grillo',
      every: 0.9,
      play: (s, at) => {
        const pitch = 4300 + Math.random() * 600;
        const level = 0.012 + Math.random() * 0.016;
        for (let i = 0; i < 3; i++) s.tone(at + i * 0.045, pitch, pitch * 0.98, 0.022, level);
      },
    },
    {
      name: 'pájaro',
      every: 11,
      play: (s, at) => {
        const base = 2200 + Math.random() * 900;
        s.tone(at, base, base * 1.45, 0.14, 0.02);
        s.tone(at + 0.2, base * 1.2, base * 0.9, 0.18, 0.016);
      },
    },
    {
      name: 'fogata',
      every: 0.7,
      play: (s, at) => s.burst(at, 0.015, 'highpass', 2500, 0.8, 0.04 + Math.random() * 0.05),
    },
  ],
  umbra: [
    {
      name: 'aliento',
      every: 8,
      play: (s, at) => {
        const length = 2.5 + Math.random() * 1.5;
        const { gain, filter } = s.burst(at, length, 'bandpass', 700, 2, 0.0001);
        gain.gain.cancelScheduledValues(at);
        gain.gain.setValueAtTime(0.0001, at);
        gain.gain.exponentialRampToValueAtTime(0.16, at + length * 0.4);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
        filter.frequency.setValueAtTime(900, at);
        filter.frequency.exponentialRampToValueAtTime(320, at + length);
      },
    },
  ],
};
