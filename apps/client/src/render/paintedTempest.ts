import type { Vec2 } from '@crisol/core';
import * as THREE from 'three';
import type { Particles } from './Particles';
import { setUniform } from './paintedBolt';
import type { PaintedFx } from './paintedFx';
import {
  cloudMaterial,
  puffGeometry,
  type SkyBolt,
  type SpearImpact,
  skyBolts,
} from './paintedSpear';

/**
 * La Tempestad pintada (tanda 2, ver `paintedMagic.ts`). Mientras dura, una nube de tormenta
 * sigue a quien la lanzó, hierve, se carga y suelta lluvia; en cada destello, el mago se vuelve
 * rayo: tres rayos grandes bajan de la nube uno tras otro sobre donde llega, y la nube se
 * enciende por dentro. Después del último destello, la nube se deshace.
 *
 * La nube es la vista del conjuro (`createPaintedTempest`) y sigue un rato después de que
 * termina (`userData.linger`, ver `SpellViews`); los rayos los pone `tempestBolts` en cada golpe.
 */

/** Alto de la panza de la nube, en metros: más baja que la de la Lanza, va pegada al mago. */
const CLOUD_HEIGHT = 6.4;
/** Ancho de la nube (radio, en metros). */
const CLOUD_RADIUS = 2.4;
/** Lo que tarda en armarse y en deshacerse. */
const GROW_SECONDS = 0.3;
const FADE_SECONDS = 1.1;
/** Qué tan rápido corre la nube detrás del mago (por segundo). */
const FOLLOW = 12;
const RAIN = new THREE.Color('#8fb4e6').multiplyScalar(0.8);

/** Un número fijo entre 0 y 1 por semilla. */
function random(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

function smoothstep(edge0: number, edge1: number, v: number): number {
  const t = Math.min(1, Math.max(0, (v - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

interface Puff {
  readonly at: THREE.Vector3;
  readonly size: THREE.Vector3;
  readonly spin: number;
}

interface Tempest {
  readonly cloud: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  readonly puffs: readonly Puff[];
  /** De 0 a 1 al armarse. */
  grow: number;
  /** Segundos desde que terminó el conjuro; negativo mientras dura. */
  after: number;
  /** La luz del último rayo dentro de la nube; baja sola. */
  flash: number;
  jumpsLeft: number;
  placed: boolean;
}

/** Los bultos de la nube: un anillo de bultos gordos y la panza, más baja, al centro. */
function cloudPuffs(seed: number): Puff[] {
  const puffs: Puff[] = [];
  const ring = 9;
  for (let i = 0; i < ring; i++) {
    const angle = (i / ring) * Math.PI * 2 + random(seed + i) * 0.5;
    const out = CLOUD_RADIUS * (0.55 + random(seed + i + 3) * 0.35);
    const width = 1.2 + random(seed + i + 7) * 0.6;
    puffs.push({
      at: new THREE.Vector3(
        Math.cos(angle) * out,
        0.5 + random(seed + i + 5) * 0.6,
        Math.sin(angle) * out,
      ),
      size: new THREE.Vector3(width, width * (0.55 + random(seed + i + 9) * 0.2), width * 1.1),
      spin: random(seed + i + 11) * Math.PI * 2,
    });
  }
  for (let i = 0; i < 4; i++) {
    const angle = (i / 4) * Math.PI * 2;
    puffs.push({
      at: new THREE.Vector3(Math.cos(angle) * 0.6, 0.8 + i * 0.15, Math.sin(angle) * 0.6),
      size: new THREE.Vector3(1.7, 1.1, 1.7),
      spin: random(seed + i + 21) * Math.PI * 2,
    });
  }
  // La panza, de donde salen los rayos.
  puffs.push({
    at: new THREE.Vector3(0, -0.05, 0),
    size: new THREE.Vector3(1.4, 0.6, 1.4),
    spin: 0,
  });
  return puffs;
}

const puffMatrix = new THREE.Matrix4();
const puffQuaternion = new THREE.Quaternion();
const puffScale = new THREE.Vector3();
const puffEuler = new THREE.Euler();
const puffAt = new THREE.Vector3();

/** La nube de la Tempestad, sobre quien la lanzó. */
export function createPaintedTempest(): THREE.Object3D {
  const group = new THREE.Group();
  const puffs = cloudPuffs(Math.random() * 100);
  const cloud = new THREE.InstancedMesh(puffGeometry, cloudMaterial(), puffs.length);
  cloud.frustumCulled = false;
  cloud.position.y = CLOUD_HEIGHT;
  group.add(cloud);
  // El primer destello sale con el conjuro: la nube nace a medio armar y encendida.
  const tempest: Tempest = {
    cloud,
    puffs,
    grow: 0.45,
    after: -1,
    flash: 1,
    jumpsLeft: -1,
    placed: false,
  };
  group.userData.tempest = tempest;
  group.userData.linger = (delta: number, time: number) => {
    tempest.after = tempest.after < 0 ? 0 : tempest.after + delta;
    paint(tempest, group, time, delta);
    return tempest.after < FADE_SECONDS;
  };
  shape(tempest, 0);
  return group;
}

/** La vista pintada de la Tempestad, si lo es. */
export function isPaintedTempest(view: THREE.Object3D): boolean {
  return view.userData.tempest !== undefined;
}

/** Mientras dura: la nube sigue al mago, se carga, llueve y se enciende en cada destello. */
export function updatePaintedTempest(
  view: THREE.Object3D,
  owner: Vec2 | undefined,
  jumpsLeft: number,
  time: number,
  delta: number,
  particles: Particles,
): void {
  const tempest = view.userData.tempest as Tempest | undefined;
  if (!tempest) return;
  if (owner) {
    if (!tempest.placed) {
      view.position.set(owner.x, 0, owner.z);
      tempest.placed = true;
    } else {
      const follow = 1 - Math.exp(-delta * FOLLOW);
      view.position.x += (owner.x - view.position.x) * follow;
      view.position.z += (owner.z - view.position.z) * follow;
    }
  }
  // Un destello nuevo: la nube se enciende.
  if (tempest.jumpsLeft >= 0 && jumpsLeft !== tempest.jumpsLeft) tempest.flash = 1;
  tempest.jumpsLeft = jumpsLeft;
  tempest.grow = Math.min(1, tempest.grow + delta / GROW_SECONDS);
  paint(tempest, view, time, delta);
  // Lluvia que cae de la panza.
  for (let i = 0; i < 2; i++) {
    const angle = Math.random() * Math.PI * 2;
    const out = Math.sqrt(Math.random()) * CLOUD_RADIUS * 0.9;
    particles.emit({
      x: view.position.x + Math.cos(angle) * out,
      y: CLOUD_HEIGHT - 0.3,
      z: view.position.z + Math.sin(angle) * out,
      vy: -15,
      color: RAIN,
      life: 0.4,
      size: 0.35,
      shape: 'drop',
    });
  }
}

/** Arma los bultos: crecen al nacer, giran despacio y se abren al deshacerse. */
function shape(tempest: Tempest, time: number): void {
  const after = Math.max(0, tempest.after);
  const spread = 1 + smoothstep(0.2, FADE_SECONDS, after) * 0.3;
  const grow = smoothstep(0, 1, tempest.grow);
  tempest.puffs.forEach((puff, i) => {
    const pop = grow * (1 + 0.12 * Math.sin(grow * Math.PI));
    puffEuler.set(0, puff.spin + time * 0.3 * (i % 2 ? 1 : -1), 0);
    puffQuaternion.setFromEuler(puffEuler);
    puffScale.copy(puff.size).multiplyScalar(Math.max(0.001, pop * spread));
    puffMatrix.compose(
      puffAt.set(puff.at.x * spread, puff.at.y + after * 0.5, puff.at.z * spread),
      puffQuaternion,
      puffScale,
    );
    tempest.cloud.setMatrixAt(i, puffMatrix);
  });
  tempest.cloud.instanceMatrix.needsUpdate = true;
}

function paint(tempest: Tempest, view: THREE.Object3D, time: number, delta: number): void {
  shape(tempest, time);
  const after = Math.max(0, tempest.after);
  const material = tempest.cloud.material;
  tempest.flash *= Math.exp(-delta * 5);
  // Un parpadeo: el rayo se apaga un instante y vuelve.
  const flicker = tempest.flash > 0.5 && tempest.flash < 0.62 ? 0.3 : 1;
  setUniform(material, 'uTime', time);
  setUniform(material, 'uFlash', tempest.flash * flicker);
  setUniform(material, 'uCharge', tempest.after < 0 ? 0.7 : Math.max(0, 0.7 - after * 2));
  setUniform(
    material,
    'uFade',
    (0.3 + tempest.grow * 0.7) * (1 - smoothstep(0.2, FADE_SECONDS, after)),
  );
  (material.uniforms.uFlashAt?.value as THREE.Vector3 | undefined)?.set(
    view.position.x,
    CLOUD_HEIGHT,
    view.position.z,
  );
}

/**
 * El golpe de un destello: tres rayos grandes que bajan uno tras otro sobre `at`, desde lados
 * distintos de la nube. `impact` se llama cuando cada uno toca el suelo.
 */
export function tempestBolts(painted: PaintedFx, at: Vec2, impact: SpearImpact): void {
  const seed = Math.random() * 100;
  const falls: SkyBolt[] = [0, 1, 2].map((i) => {
    const angle = random(seed + i) * Math.PI * 2;
    const lean = 0.5 + random(seed + i + 3) * 1.1;
    const jitter = i === 0 ? 0 : 0.5;
    return {
      ground: new THREE.Vector3(
        at.x + Math.cos(angle + 2) * jitter,
        0.05,
        at.z + Math.sin(angle + 2) * jitter,
      ),
      top: new THREE.Vector3(
        at.x + Math.cos(angle) * lean,
        CLOUD_HEIGHT,
        at.z + Math.sin(angle) * lean,
      ),
      start: i * 0.07,
    };
  });
  skyBolts(painted, falls, impact, 1.15);
}
