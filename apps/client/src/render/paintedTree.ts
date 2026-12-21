import type { Summon } from '@crisol/core';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { shared } from './dispose';
import type { Particles } from './Particles';
import { brushTexture } from './paintedBolt';
import { flowSap, lightPool, SAP_LIGHT, sapVeins } from './paintedGlow';
import { paintedSolidMaterial, paintedStyle } from './paintedMagic';

/**
 * El Árbol ancestral pintado (Raíz → Raíz → Raíz, ver `paintedMagic.ts`): un árbol viejo y
 * retorcido que revienta el suelo, con raíces gruesas que se clavan alrededor, ramas que se
 * abren en una copa de hojas pintadas y una cara en la corteza que mira al frente. La savia sube
 * por las vetas del tronco y se va hasta la punta de las raíces; antes de cada azote los ojos y
 * la savia se encienden, y la copa se echa atrás.
 *
 * Todo lo de corteza va en dos piezas (tronco con raíces, y ramas) y las hojas en una: pocas
 * llamadas de dibujo para un árbol que se queda 15 s en la pelea.
 */

/** Un número fijo entre 0 y 1 por índice. */
function hash(i: number): number {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Un tubo que sigue `points`, con el grosor que diga `radius(u, angle)` (u: 0 en la base, 1 en
 * la punta). El largo va en la coordenada u de la textura, así la savia corre de la base a la
 * punta.
 */
export function limbGeometry(
  points: readonly THREE.Vector3[],
  radius: (u: number, angle: number) => number,
  tubular = 12,
  radial = 8,
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([...points]);
  const geometry = new THREE.TubeGeometry(curve, tubular, 1, radial, false);
  const position = geometry.attributes.position as THREE.BufferAttribute;
  const center = new THREE.Vector3();
  const vertex = new THREE.Vector3();
  for (let i = 0; i <= tubular; i++) {
    const u = i / tubular;
    curve.getPointAt(u, center);
    for (let j = 0; j <= radial; j++) {
      const k = i * (radial + 1) + j;
      const angle = (j / radial) * Math.PI * 2;
      vertex
        .fromBufferAttribute(position, k)
        .sub(center)
        .multiplyScalar(radius(u, angle))
        .add(center);
      position.setXYZ(k, vertex.x, vertex.y, vertex.z);
    }
  }
  geometry.computeVertexNormals();
  return geometry;
}

/** Un manojo de hojas: una bola de caras planas abollada, como las copas de la jungla. */
export function leafClumpGeometry(seed: number): THREE.BufferGeometry {
  const geometry = new THREE.IcosahedronGeometry(1, 1);
  const position = geometry.getAttribute('position');
  const seen = new Map<string, number>();
  const v = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    v.fromBufferAttribute(position, i);
    const key = `${v.x.toFixed(3)},${v.y.toFixed(3)},${v.z.toFixed(3)}`;
    let push = seen.get(key);
    if (push === undefined) {
      push = 1 + (hash(seen.size + seed) - 0.5) * 0.42;
      seen.set(key, push);
    }
    // Más plano abajo: la copa cuelga, no es una pelota.
    v.multiplyScalar(push);
    if (v.y < 0) v.y *= 0.75;
    position.setXYZ(i, v.x, v.y, v.z);
  }
  geometry.computeVertexNormals();
  return geometry;
}

interface TreeGeometries {
  /** Tronco y raíces: lo que no se mueve. */
  readonly trunk: THREE.BufferGeometry;
  /** Las ramas, que se mecen con la copa. */
  readonly branches: THREE.BufferGeometry;
  readonly leaves: THREE.BufferGeometry;
  /** Los frutos de savia que cuelgan de la copa (donde brillan). */
  readonly fruits: readonly THREE.Vector3[];
}

/** Dónde nace la copa: las ramas y las hojas giran en torno a este punto al azotar. */
const CROWN_PIVOT = new THREE.Vector3(0, 2.4, 0);
/** La altura de los ojos en la corteza. */
const EYES_Y = 1.75;

let geometries: TreeGeometries | null = null;

/** El árbol de 1,3 m de radio, armado una sola vez y compartido. */
function treeGeometries(): TreeGeometries {
  if (geometries) return geometries;
  const bark: THREE.BufferGeometry[] = [];
  // El tronco: se tuerce un poco, ancho y con contrafuertes abajo, nudoso.
  bark.push(
    limbGeometry(
      [
        new THREE.Vector3(0, -0.2, 0),
        new THREE.Vector3(0.08, 0.8, -0.05),
        new THREE.Vector3(-0.12, 1.7, 0.04),
        new THREE.Vector3(0.05, 2.5, -0.06),
        new THREE.Vector3(0.1, 3.0, 0),
      ],
      (u, angle) => {
        const base = 0.62 * (1 - u) ** 0.55 + 0.24;
        // Cinco contrafuertes que se abren al llegar al suelo.
        const flare = Math.max(0, 1 - u * 4) ** 2 * (0.35 + 0.25 * Math.cos(angle * 5));
        const knots = 0.07 * Math.sin(angle * 3 + u * 9) + 0.05 * Math.sin(angle * 7 - u * 5);
        return base * (1 + knots) + flare;
      },
      16,
      14,
    ),
  );
  // Las raíces: salen del pie, se arquean sobre el suelo y se clavan lejos.
  const ROOTS = 6;
  for (let i = 0; i < ROOTS; i++) {
    const angle = (i / ROOTS) * Math.PI * 2 + 0.35 + (hash(i + 3) - 0.5) * 0.4;
    const reach = 1.8 + hash(i + 11) * 0.7;
    const dir = new THREE.Vector3(Math.sin(angle), 0, Math.cos(angle));
    const side = new THREE.Vector3(dir.z, 0, -dir.x).multiplyScalar((hash(i + 21) - 0.5) * 0.6);
    const at = (d: number, y: number) =>
      dir
        .clone()
        .multiplyScalar(d)
        .add(side.clone().multiplyScalar(d / reach))
        .setY(y);
    bark.push(
      limbGeometry(
        [at(0.35, 0.55), at(0.9, 0.42), at(reach * 0.72, 0.18), at(reach, -0.12)],
        (u, a) => (0.24 * (1 - u) ** 0.8 + 0.04) * (1 + 0.1 * Math.sin(a * 3 + i)),
        10,
        7,
      ),
    );
  }
  // Las ramas: cuatro brazos gruesos que se abren desde arriba del tronco.
  const branches: THREE.BufferGeometry[] = [];
  const tips: THREE.Vector3[] = [new THREE.Vector3(0.1, 3.5, 0)];
  const BRANCHES = 4;
  for (let i = 0; i < BRANCHES; i++) {
    const angle = (i / BRANCHES) * Math.PI * 2 + 0.8 + (hash(i + 40) - 0.5) * 0.5;
    const out = 1.25 + hash(i + 44) * 0.35;
    const dir = new THREE.Vector3(Math.sin(angle), 0, Math.cos(angle));
    const from = new THREE.Vector3(0, 2.15 + hash(i + 48) * 0.5, 0);
    const mid = dir
      .clone()
      .multiplyScalar(out * 0.55)
      .setY(from.y + 0.45);
    const tip = dir
      .clone()
      .multiplyScalar(out)
      .setY(from.y + 0.95 + hash(i + 52) * 0.3);
    tips.push(tip);
    branches.push(
      limbGeometry(
        [from, mid, tip],
        (u, a) => (0.2 * (1 - u) ** 0.9 + 0.04) * (1 + 0.08 * Math.sin(a * 3)),
        8,
        6,
      ),
    );
  }
  // La copa: un manojo grande arriba y uno en la punta de cada rama.
  const leaves: THREE.BufferGeometry[] = [];
  tips.forEach((tip, i) => {
    const size = i === 0 ? 1.25 : 0.85 + hash(i + 60) * 0.25;
    const ball = leafClumpGeometry(i * 17);
    ball.scale(size * 1.05, size * 0.95, size * 1.05);
    ball.translate(tip.x, tip.y + size * 0.3, tip.z);
    leaves.push(ball);
  });
  // Entre las ramas, más manojos para que la copa se vea llena y no una fila de bolas.
  for (let i = 0; i < 4; i++) {
    const angle = (i / 4) * Math.PI * 2 + 0.8 + Math.PI / 4;
    const ball = leafClumpGeometry(90 + i * 13);
    const size = 0.75 + hash(i + 70) * 0.2;
    ball.scale(size * 1.05, size * 0.9, size * 1.05);
    ball.translate(Math.sin(angle) * 0.95, 3.75 + hash(i + 74) * 0.25, Math.cos(angle) * 0.95);
    leaves.push(ball);
  }
  // Frutos de savia: cuelgan bajo la copa, entre las ramas.
  const fruits = tips.slice(1).map((tip, i) => {
    const t = 0.55 + hash(i + 80) * 0.2;
    return new THREE.Vector3(tip.x * t, tip.y - 0.55, tip.z * t);
  });
  // Todo centrado en el pivote de la copa, para que gire en torno a él.
  const centered = (list: THREE.BufferGeometry[]) => {
    const merged = mergeGeometries(list);
    merged.translate(-CROWN_PIVOT.x, -CROWN_PIVOT.y, -CROWN_PIVOT.z);
    return shared(merged);
  };
  const trunkMerged = mergeGeometries(bark);
  geometries = {
    trunk: shared(trunkMerged),
    branches: centered(branches),
    leaves: centered(leaves),
    fruits: fruits.map((f) => f.sub(CROWN_PIVOT)),
  };
  return geometries;
}

const eyeGeometry = shared(new THREE.SphereGeometry(1, 10, 6));
const fruitGeometry = shared(new THREE.IcosahedronGeometry(0.11, 1));

interface PaintedTree {
  readonly body: THREE.Group;
  readonly crown: THREE.Group;
  readonly bark: THREE.MeshToonMaterial;
  readonly limbs: THREE.MeshToonMaterial;
  readonly eyes: THREE.MeshBasicMaterial;
  readonly fruits: THREE.MeshBasicMaterial;
  readonly pool: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> | null;
  sprouted: boolean;
  /** Cada cuántos pasos azota: el contador más alto que se le ha visto. */
  interval: number;
}

/** La savia de los ojos y frutos, apenas sobre el umbral del resplandor. */
const SAP = new THREE.Color(SAP_LIGHT);
const EYE_CALM = SAP.clone().multiplyScalar(1.3);
const EYE_ANGRY = new THREE.Color('#e9ffc0').multiplyScalar(2.2);

export function createPaintedTree(summon: Summon): THREE.Object3D {
  const lit = paintedStyle.glow;
  const shape = treeGeometries();
  // El árbol se arma para 1,3 m de radio; otro radio lo escala parejo.
  const scale = summon.radius / 1.3;
  const group = new THREE.Group();
  const body = new THREE.Group();
  body.scale.setScalar(scale);
  group.add(body);
  const barkOptions = {
    base: '#7a5a3e',
    rim: '#8fe07a',
    rimStrength: lit ? 0.95 : 0.8,
    map: brushTexture('hojas'),
  };
  const bark = paintedSolidMaterial({
    ...barkOptions,
    ...(lit ? sapVeins(SAP_LIGHT, 0.75, true) : {}),
  });
  const limbs = paintedSolidMaterial({
    ...barkOptions,
    ...(lit ? sapVeins(SAP_LIGHT, 0.6, true) : {}),
  });
  const trunk = new THREE.Mesh(shape.trunk, bark);
  trunk.castShadow = true;
  body.add(trunk);

  // La cara: dos ojos rasgados y una ceja de corteza, mirando al frente (+z).
  const eyes = new THREE.MeshBasicMaterial({ color: EYE_CALM.clone() });
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeometry, eyes);
    eye.scale.set(0.12, 0.045, 0.05);
    eye.position.set(side * 0.17, EYES_Y, 0.47);
    eye.rotation.set(0, side * 0.35, side * -0.35);
    body.add(eye);
    const brow = new THREE.Mesh(eyeGeometry, bark);
    brow.scale.set(0.17, 0.06, 0.09);
    brow.position.set(side * 0.17, EYES_Y + 0.09, 0.47);
    brow.rotation.set(0.2, side * 0.35, side * -0.42);
    body.add(brow);
  }

  const crown = new THREE.Group();
  crown.position.copy(CROWN_PIVOT);
  const branchMesh = new THREE.Mesh(shape.branches, limbs);
  branchMesh.castShadow = true;
  const leaves = new THREE.Mesh(
    shape.leaves,
    paintedSolidMaterial({
      base: '#3a6e2c',
      rim: '#9fdc6e',
      rimStrength: lit ? 0.7 : 0.6,
      map: brushTexture('hojas'),
    }),
  );
  leaves.castShadow = true;
  crown.add(branchMesh, leaves);
  const fruits = new THREE.MeshBasicMaterial({ color: SAP.clone().multiplyScalar(1.4) });
  for (const at of shape.fruits) {
    const fruit = new THREE.Mesh(fruitGeometry, fruits);
    fruit.position.copy(at);
    crown.add(fruit);
  }
  body.add(crown);

  // La luz de la savia en el suelo, del ancho de su alcance: dónde azota.
  const pool = lit ? lightPool(SAP.clone().multiplyScalar(0.45), 7) : null;
  if (pool) group.add(pool);

  group.userData.tree = {
    body,
    crown,
    bark,
    limbs,
    eyes,
    fruits,
    pool,
    sprouted: false,
    interval: summon.cooldown,
  } satisfies PaintedTree;
  return group;
}

/** La vista pintada del árbol, si lo es. */
export function isPaintedTree(view: THREE.Object3D): boolean {
  return view.userData.tree !== undefined;
}

/** Cuánto tarda en brotar del suelo, en segundos. */
const SPROUT_SECONDS = 0.7;
/** Pasos antes del azote en que el árbol se prepara (los ojos arden, la copa se echa atrás). */
const WINDUP_TICKS = 14;

export function updatePaintedTree(
  view: THREE.Object3D,
  summon: Summon,
  time: number,
  particles: Particles,
): void {
  const tree = view.userData.tree as PaintedTree | undefined;
  if (!tree) return;
  const { x, z } = view.position;
  const age = (summon.durationTicks - summon.ticksLeft) / 30;
  // Brota: sube del suelo de golpe, se pasa un poco y se asienta.
  const t = Math.min(1, age / SPROUT_SECONDS);
  const back = 1.7;
  const rise = 1 + (back + 1) * (t - 1) ** 3 + back * (t - 1) ** 2;
  tree.body.scale.set(0.6 + 0.4 * t, Math.max(0.05, rise), 0.6 + 0.4 * t);
  tree.body.position.y = -0.4 * (1 - t);
  if (!tree.sprouted) {
    tree.sprouted = true;
    // El suelo se rompe: polvo y hojas.
    particles.burst(x, 0.3, z, new THREE.Color('#4a3a2a'), 26, 3.5, 0.9, 'smoke');
    particles.burst(x, 1.5, z, new THREE.Color('#5fa040'), 22, 3, 1.1, 'leaf');
  }

  // El azote: se prepara en los últimos pasos y descarga cuando el contador vuelve a empezar.
  const windup = summon.cooldown <= WINDUP_TICKS ? 1 - summon.cooldown / WINDUP_TICKS : 0;
  tree.interval = Math.max(tree.interval, summon.cooldown);
  const since = tree.interval - summon.cooldown;
  const release = since >= 0 && since < 12 ? Math.exp(-since / 4) : 0;
  const sway = Math.sin(time * 0.9 + summon.id) * 0.035;
  tree.crown.rotation.x = sway - windup * 0.16 + release * 0.22;
  tree.crown.rotation.z =
    Math.sin(time * 0.7 + summon.id * 2) * 0.03 + windup * Math.sin(time * 38) * 0.025;
  const angry = Math.max(windup, release);
  tree.eyes.color.copy(EYE_CALM).lerp(EYE_ANGRY, angry);
  flowSap(tree.bark, time * (1 + angry));
  flowSap(tree.limbs, time * (1 + angry));
  if (paintedStyle.glow) {
    tree.bark.emissiveIntensity = 0.75 * (1 + angry * 1.6);
    tree.limbs.emissiveIntensity = 0.6 * (1 + angry * 1.4);
    tree.fruits.color.copy(SAP).multiplyScalar(1.4 + angry * 0.8 + Math.sin(time * 3) * 0.15);
  }
  if (tree.pool) tree.pool.material.opacity = Math.min(1, t) * (0.55 + 0.45 * angry);

  // Caen hojas de la copa, más cuando azota.
  if (Math.random() < 0.06 + release * 0.6) {
    const angle = Math.random() * Math.PI * 2;
    const d = Math.random() * 1.6;
    particles.emit({
      x: x + Math.cos(angle) * d,
      y: 3.2 + Math.random() * 0.8,
      z: z + Math.sin(angle) * d,
      vx: 0.3 + Math.random() * 0.3,
      vy: -0.5,
      vz: (Math.random() - 0.5) * 0.4,
      color: Math.random() < 0.3 ? SAP.clone().multiplyScalar(1.1) : new THREE.Color('#6fae48'),
      life: 2.2,
      size: 0.24,
      shape: 'leaf',
    });
  }
}
