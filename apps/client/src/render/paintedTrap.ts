import type { Trap } from '@crisol/core';
import * as THREE from 'three';
import { shared } from './dispose';
import { brushTexture } from './paintedBolt';
import { flowSap, SAP_LIGHT, sapVeins } from './paintedGlow';
import { paintedSolidMaterial, paintedStyle } from './paintedMagic';

/**
 * Las trampas de la Siembra pintadas (tanda 3, ver `paintedMagic.ts`): un bulbo de corteza
 * medio enterrado con hojas alrededor. Mientras se arma es un capullo cerrado; armada, las hojas
 * se abren planas sobre el suelo, como una flor carnívora, y laten despacio. Con la luz de Raíz,
 * la savia del bulbo brilla. Las flores del Jardín son rosadas, para que los aliados sepan que
 * pueden pisarlas.
 */

const PETALS = 5;

/** Una hoja de 1 de largo (hacia +y), con la base en el origen y la punta afilada. */
const leafGeometry = shared(
  (() => {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.bezierCurveTo(0.32, 0.2, 0.3, 0.7, 0, 1);
    shape.bezierCurveTo(-0.3, 0.7, -0.32, 0.2, 0, 0);
    return new THREE.ShapeGeometry(shape, 10);
  })(),
);
const bulbGeometry = shared(new THREE.SphereGeometry(1, 14, 10));

interface Bloom {
  readonly petals: readonly THREE.Object3D[];
  readonly bulb: THREE.Mesh<THREE.BufferGeometry, THREE.MeshToonMaterial>;
  open: number;
}

export function createPaintedTrap(trap: Trap): THREE.Object3D {
  const group = new THREE.Group();
  group.position.set(trap.pos.x, 0.02, trap.pos.z);
  const leaf = paintedSolidMaterial(
    trap.friendly
      ? { base: '#c86aa0', rim: '#ffd0ec', rimStrength: 1.2, map: brushTexture('hojas') }
      : { base: '#3f7a32', rim: '#a8f07a', rimStrength: 1.2, map: brushTexture('hojas') },
  );
  leaf.side = THREE.DoubleSide;
  const bulb = new THREE.Mesh(
    bulbGeometry,
    paintedSolidMaterial({
      base: '#5a3d26',
      rim: trap.friendly ? '#ffd0ec' : '#7fe07a',
      rimStrength: 1.3,
      ...(paintedStyle.glow ? sapVeins(trap.friendly ? '#ff9ad0' : SAP_LIGHT, 1.3, true) : {}),
    }),
  );
  bulb.scale.set(trap.radius * 0.32, trap.radius * 0.24, trap.radius * 0.32);
  bulb.castShadow = true;
  group.add(bulb);
  const petals: THREE.Object3D[] = [];
  for (let i = 0; i < PETALS; i++) {
    const pivot = new THREE.Group();
    pivot.rotation.y = (i / PETALS) * Math.PI * 2;
    const petal = new THREE.Mesh(leafGeometry, leaf);
    petal.scale.setScalar(trap.radius * 1.05);
    petal.position.z = trap.radius * 0.12;
    petal.castShadow = true;
    pivot.add(petal);
    group.add(pivot);
    petals.push(petal);
  }
  group.userData.bloom = { petals, bulb, open: 0 } satisfies Bloom;
  return group;
}

/** La vista pintada de una trampa, si lo es. */
export function isPaintedTrap(view: THREE.Object3D): boolean {
  return view.userData.bloom !== undefined;
}

export function updatePaintedTrap(view: THREE.Object3D, trap: Trap, time: number): void {
  const bloom = view.userData.bloom as Bloom | undefined;
  if (!bloom) return;
  const armed = trap.armTicks === 0;
  // Se abre de a poco al armarse (cada cuadro se acerca un poco).
  bloom.open += ((armed ? 1 : 0) - bloom.open) * 0.12;
  for (const [i, petal] of bloom.petals.entries()) {
    // Cerrada: casi de pie, como un capullo. Abierta: plana sobre el suelo, con un latido.
    const breathe = armed ? Math.sin(time * 2.4 + i) * 0.06 : Math.sin(time * 6 + i) * 0.03;
    petal.rotation.x = 0.25 + bloom.open * 1.12 + breathe;
  }
  bloom.bulb.rotation.y = time * 0.4;
  flowSap(bloom.bulb.material, time);
}
