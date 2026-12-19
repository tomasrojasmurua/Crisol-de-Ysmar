import type { ElementId, Vec2 } from '@crisol/core';
import * as THREE from 'three';
import { disposeTree } from './dispose';
import {
  brushTexture,
  coreMaterial,
  createPaintedBurst,
  MAGIC_GLOW,
  setUniform,
  updatePaintedBurst,
} from './paintedBolt';
import { paintedSolidMaterial, rootArchGeometry } from './paintedMagic';

/**
 * Efectos pintados de un momento (prueba, ver `paintedMagic.ts`): rayos y estallidos que no
 * dependen de un conjuro vivo. Los mueve `EffectsView` en cada cuadro y se quitan solos.
 */
interface Item {
  readonly object: THREE.Object3D;
  /** Avanza el efecto; falso cuando terminó. */
  readonly step: (delta: number, time: number) => boolean;
}

/** Cuánto dura un rayo: parpadea y se adelgaza hasta desaparecer. */
const BOLT_SECONDS = 0.38;
/** Cada cuántos segundos el rayo cambia de forma (el parpadeo de un rayo de verdad). */
const REJAG_SECONDS = 0.06;

export class PaintedFx {
  private items: Item[] = [];
  private time = 0;

  constructor(private readonly scene: THREE.Scene) {}

  update(delta: number): void {
    this.time += delta;
    this.items = this.items.filter((item) => {
      if (item.step(delta, this.time)) return true;
      item.object.removeFromParent();
      disposeTree(item.object);
      return false;
    });
  }

  /** Un estallido pintado de un elemento, apoyado a `y` metros del suelo. */
  burst(element: ElementId, at: Vec2, y: number, size: number): void {
    const object = createPaintedBurst(element, size);
    object.position.set(at.x, y, at.z);
    this.scene.add(object);
    this.items.push({ object, step: (delta, time) => updatePaintedBurst(object, delta, time) });
  }

  /**
   * Espinas pintadas que revientan el suelo en `at`: salen de golpe inclinadas hacia afuera,
   * se quedan un momento y se hunden.
   */
  thorns(at: Vec2, radius: number): void {
    const group = new THREE.Group();
    group.position.set(at.x, 0, at.z);
    const material = paintedSolidMaterial({
      base: '#4e3822',
      rim: '#7fe07a',
      rimStrength: 1.2,
      // La corteza lleva el pincel de hojas: vetas pintadas y no un color plano.
      map: brushTexture('hojas'),
    });
    const count = 6;
    const seed = Math.random() * 100;
    for (let i = 0; i < count; i++) {
      const thorn = new THREE.Mesh(rootArchGeometry(i), material);
      const angle = (i / count) * Math.PI * 2 + random(seed + i) * 0.6;
      const out = radius * (0.25 + random(seed + i + 9) * 0.45);
      thorn.position.set(Math.cos(angle) * out, 0, Math.sin(angle) * out);
      // De espaldas al centro, para que se abran como una flor de espinas.
      thorn.rotation.set(0, -angle + Math.PI / 2, 0);
      thorn.userData.height = 1.2 + random(seed + i + 3) * 0.9;
      thorn.userData.thick = 0.8 + random(seed + i + 6) * 0.5;
      thorn.scale.setScalar(0.001);
      thorn.castShadow = true;
      group.add(thorn);
    }
    this.scene.add(group);
    let age = 0;
    this.items.push({
      object: group,
      step: (delta) => {
        age += delta;
        // Sale en 0,08 s (con un poco de rebote), espera y se hunde.
        const rise =
          age < 0.08 ? age / 0.08 : 1 + Math.sin(Math.min(1, (age - 0.08) / 0.12) * Math.PI) * 0.08;
        const sink = age > 0.45 ? Math.max(0, 1 - (age - 0.45) / 0.25) : 1;
        const grow = rise * sink;
        for (const thorn of group.children) {
          const thick = thorn.userData.thick as number;
          thorn.scale.set(thick, Math.max(0.001, (thorn.userData.height as number) * grow), thick);
        }
        return age < 0.7;
      },
    });
  }

  /**
   * Un rayo pintado de `from` a `to`: un trazo grueso y quebrado con dos ramas, que cambia de
   * forma varias veces mientras dura y se adelgaza al apagarse.
   */
  lightning(from: Vec2, to: Vec2): void {
    const group = new THREE.Group();
    const material = coreMaterial('tormenta');
    setUniform(material, 'uBoil', 0);
    setUniform(material, 'uNoise', brushTexture('rayo'));
    this.scene.add(group);
    let age = 0;
    let sinceJag = REJAG_SECONDS;
    let seed = Math.random() * 1000;
    // Cada salto nuevo del rayo da un golpe de luz que se apaga enseguida, como un relámpago.
    let pulse = 1;
    const rebuild = (width: number) => {
      for (const child of [...group.children]) {
        child.removeFromParent();
        (child as THREE.Mesh).geometry.dispose();
      }
      const start = new THREE.Vector3(from.x, 1.3, from.z);
      const end = new THREE.Vector3(to.x, 1.2, to.z);
      const main = jagged(start, end, 9, 0.45, seed);
      group.add(new THREE.Mesh(tubeAlong(main, 0.17 * width), material));
      // Dos ramas que salen del trazo y se pierden a un lado.
      for (let b = 0; b < 2; b++) {
        const at = main[3 + b * 3] ?? start;
        const side = new THREE.Vector3()
          .subVectors(end, start)
          .normalize()
          .cross(new THREE.Vector3(0, 1, 0))
          .multiplyScalar((b === 0 ? 1 : -1) * (0.8 + random(seed + b) * 0.6));
        const tip = at
          .clone()
          .add(side)
          .add(new THREE.Vector3(0, -0.3 - random(seed + b + 5), 0));
        const branch = jagged(at, tip, 4, 0.2, seed + 17 + b);
        group.add(new THREE.Mesh(tubeAlong(branch, 0.09 * width), material));
      }
    };
    rebuild(1);
    this.items.push({
      object: group,
      step: (delta, time) => {
        age += delta;
        sinceJag += delta;
        const t = age / BOLT_SECONDS;
        setUniform(material, 'uTime', time);
        // Caliente al salir y más frío al final; nunca se vuelve humo.
        setUniform(material, 'uHeat', 0.95 - t * 0.3);
        pulse = Math.max(0, pulse - delta * 14);
        setUniform(material, 'uGlow', MAGIC_GLOW.tormenta * (0.7 + pulse * 1.6) * (1 - t * 0.5));
        if (sinceJag >= REJAG_SECONDS) {
          sinceJag = 0;
          pulse = 1;
          seed += 31;
          rebuild(Math.max(0.15, 1 - t * t));
        }
        return t < 1;
      },
    });
  }
}

/** Un número fijo entre 0 y 1 por semilla. */
function random(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/** Puntos de un trazo quebrado entre dos puntos, con un leve arco hacia arriba. */
function jagged(
  start: THREE.Vector3,
  end: THREE.Vector3,
  segments: number,
  spread: number,
  seed: number,
): THREE.Vector3[] {
  const points: THREE.Vector3[] = [];
  const side = new THREE.Vector3()
    .subVectors(end, start)
    .normalize()
    .cross(new THREE.Vector3(0, 1, 0));
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const point = start.clone().lerp(end, t);
    if (i > 0 && i < segments) {
      point.addScaledVector(side, (random(seed + i) - 0.5) * spread * 2);
      point.y += (random(seed + i + 50) - 0.5) * spread + Math.sin(t * Math.PI) * 0.35;
    }
    points.push(point);
  }
  return points;
}

/** Un tubo fino a lo largo de un trazo de rectas (sin suavizar: el rayo es quebrado). */
function tubeAlong(points: readonly THREE.Vector3[], radius: number): THREE.BufferGeometry {
  const path = new THREE.CurvePath<THREE.Vector3>();
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (a && b) path.add(new THREE.LineCurve3(a, b));
  }
  return new THREE.TubeGeometry(path, (points.length - 1) * 3, radius, 5, false);
}
