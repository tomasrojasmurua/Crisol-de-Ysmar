import type { RoundPhase } from '@crisol/core';
import * as THREE from 'three';

/**
 * El ánimo de la arena en cada fase de la ronda: el color del cielo y de la luz cambia para que
 * la partida se sienta avanzar. La Caza es de noche fría bajo la luna; en la Convergencia la
 * Trama tiñe todo de violeta; el Duelo final se cierra más oscuro; en la muerte súbita el Crisol
 * arde. Solo cambian colores y números (nada se recompila) y el paso es lento, en unos segundos.
 */
export interface Mood {
  /** Luz del cielo (de arriba) y del suelo (de abajo). */
  readonly sky: THREE.Color;
  readonly ground: THREE.Color;
  /** Color de la luna, que da las sombras. */
  readonly moon: THREE.Color;
  /** El cielo: arriba del todo y en el horizonte. */
  readonly skyTop: THREE.Color;
  readonly skyMiddle: THREE.Color;
  /** Niebla y fondo: lo lejano se funde en este color. */
  readonly fog: THREE.Color;
  /**
   * Las sombras de la pantalla se multiplican por esto (rojo, verde, azul; solo en calidad Alta).
   * Va en números y no en un color de three.js porque se aplica sobre el color ya en sRGB.
   */
  readonly shadowTint: THREE.Vector3;
  /** Cuánto se calientan los medios tonos hacia el rojo (0 nada, 1 la muerte súbita). */
  readonly heat: number;
}

const mood = (
  sky: string,
  ground: string,
  moon: string,
  skyTop: string,
  skyMiddle: string,
  fog: string,
  shadowTint: readonly [number, number, number],
  heat: number,
): Mood => ({
  sky: new THREE.Color(sky),
  ground: new THREE.Color(ground),
  moon: new THREE.Color(moon),
  skyTop: new THREE.Color(skyTop),
  skyMiddle: new THREE.Color(skyMiddle),
  fog: new THREE.Color(fog),
  shadowTint: new THREE.Vector3(...shadowTint),
  heat,
});

export const MOODS: Readonly<Record<RoundPhase, Mood>> = {
  hunt: mood(
    '#8a95c6',
    '#3a3024',
    '#e0dcf0',
    '#141a33',
    '#151829',
    '#0d0d18',
    [0.95, 0.93, 1.06],
    0,
  ),
  convergence: mood(
    '#9688cc',
    '#36283a',
    '#d4c8f6',
    '#21163f',
    '#1a1233',
    '#120f20',
    [0.95, 0.88, 1.1],
    0,
  ),
  final: mood(
    '#7f74b8',
    '#2e2232',
    '#c4b8ec',
    '#1a1030',
    '#140d26',
    '#100c1c',
    [0.96, 0.85, 1.1],
    0.12,
  ),
  sudden: mood(
    '#9c8096',
    '#3a2420',
    '#e8bcb4',
    '#2a1018',
    '#221014',
    '#170b10',
    [1.08, 0.86, 0.9],
    0.55,
  ),
};

/** Cuánto tarda en llegar la mitad del camino al ánimo nuevo, en segundos. */
const HALF_LIFE = 1.2;

/** El ánimo que se ve ahora: va siguiendo al de la fase, sin saltos. */
export class MoodBlend {
  readonly current: {
    sky: THREE.Color;
    ground: THREE.Color;
    moon: THREE.Color;
    skyTop: THREE.Color;
    skyMiddle: THREE.Color;
    fog: THREE.Color;
    shadowTint: THREE.Vector3;
    heat: number;
  };
  private target: Mood = MOODS.hunt;
  private settled = true;
  /** Hubo un salto sin transición que todavía nadie copió a la escena. */
  private jumped = false;

  constructor() {
    const start = MOODS.hunt;
    this.current = {
      sky: start.sky.clone(),
      ground: start.ground.clone(),
      moon: start.moon.clone(),
      skyTop: start.skyTop.clone(),
      skyMiddle: start.skyMiddle.clone(),
      fog: start.fog.clone(),
      shadowTint: start.shadowTint.clone(),
      heat: start.heat,
    };
  }

  /** Fija la fase. `instant` salta sin transición (al empezar una partida o volver al menú). */
  setPhase(phase: RoundPhase, instant = false): void {
    const next = MOODS[phase];
    if (next === this.target && !instant) return;
    this.target = next;
    this.settled = false;
    if (instant) {
      this.step(Number.POSITIVE_INFINITY);
      this.jumped = true;
    }
  }

  /** Avanza la mezcla. Devuelve si algo cambió (si no, no hay nada que copiar). */
  step(deltaSeconds: number): boolean {
    if (this.settled) {
      const jumped = this.jumped;
      this.jumped = false;
      return jumped;
    }
    const t = 1 - 0.5 ** (deltaSeconds / HALF_LIFE);
    const c = this.current;
    const goal = this.target;
    c.sky.lerp(goal.sky, t);
    c.ground.lerp(goal.ground, t);
    c.moon.lerp(goal.moon, t);
    c.skyTop.lerp(goal.skyTop, t);
    c.skyMiddle.lerp(goal.skyMiddle, t);
    c.fog.lerp(goal.fog, t);
    c.shadowTint.lerp(goal.shadowTint, t);
    c.heat += (goal.heat - c.heat) * t;
    if (t >= 1 || Math.abs(c.heat - goal.heat) + colorGap(c.fog, goal.fog) < 0.002) {
      c.sky.copy(goal.sky);
      c.ground.copy(goal.ground);
      c.moon.copy(goal.moon);
      c.skyTop.copy(goal.skyTop);
      c.skyMiddle.copy(goal.skyMiddle);
      c.fog.copy(goal.fog);
      c.shadowTint.copy(goal.shadowTint);
      c.heat = goal.heat;
      this.settled = true;
    }
    return true;
  }
}

function colorGap(a: THREE.Color, b: THREE.Color): number {
  return Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b);
}
