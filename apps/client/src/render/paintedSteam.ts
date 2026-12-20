import type { Vec2 } from '@crisol/core';
import * as THREE from 'three';
import type { Particles } from './Particles';

/**
 * El Chorro de vapor pintado (tanda 3, ver `paintedMagic.ts`): de las manos sale un chorro de
 * vapor hirviendo hacia adelante, volutas pintadas que salen rápido en abanico, frenan, se
 * inflan y suben mientras se enfrían; adentro, gotas hirviendo y chispas de calor naranjas
 * (quema). Lo pone `GreatSpellEffects` cuando se lanza.
 */

/** Hasta dónde llega el chorro (metros) y cuánto se abre. */
const REACH = 4.4;
const SPREAD = 0.75;
const STEAM = new THREE.Color('#c6d2de').multiplyScalar(0.75);
const STEAM_HOT = new THREE.Color('#ffb27a').multiplyScalar(0.85);
const SCALD = new THREE.Color('#ff9a50').multiplyScalar(1.3);
const DROP = new THREE.Color('#d8e6f2').multiplyScalar(0.9);

/** El chorro: sale de `from` (los pies de quien lo lanza) hacia `dir`. */
export function steamJet(particles: Particles, from: Vec2, dir: Vec2): void {
  const side = { x: -dir.z, z: dir.x };
  // El vapor: volutas que salen rápido en abanico y se inflan al perder fuerza.
  for (let i = 0; i < 34; i++) {
    const t = Math.random();
    const speed = REACH * (1.6 + t * 1.4);
    const spread = (Math.random() - 0.5) * SPREAD * (0.4 + t);
    const hot = i < 8;
    particles.emit({
      x: from.x + dir.x * 0.7,
      y: 1 + Math.random() * 0.3,
      z: from.z + dir.z * 0.7,
      vx: (dir.x + side.x * spread) * speed,
      vy: 0.6 + Math.random() * 1.2,
      vz: (dir.z + side.z * spread) * speed,
      color: hot ? STEAM_HOT : STEAM,
      life: 0.6 + Math.random() * 0.5,
      size: 0.8 + t * 1.1,
      gravity: 1.2,
      shape: 'smoke',
    });
  }
  // Gotas hirviendo y chispas de calor que salen con el chorro.
  for (let i = 0; i < 18; i++) {
    const speed = 6 + Math.random() * 6;
    const spread = (Math.random() - 0.5) * SPREAD;
    particles.emit({
      x: from.x + dir.x * 0.6,
      y: 1.1,
      z: from.z + dir.z * 0.6,
      vx: (dir.x + side.x * spread) * speed,
      vy: 0.5 + Math.random() * 2,
      vz: (dir.z + side.z * spread) * speed,
      color: i % 3 ? DROP : SCALD,
      life: 0.35 + Math.random() * 0.2,
      size: 0.25 + Math.random() * 0.15,
      gravity: -6,
      shape: i % 3 ? 'drop' : 'spark',
    });
  }
}
