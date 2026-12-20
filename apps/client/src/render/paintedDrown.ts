import type { Drown, Vec2 } from '@crisol/core';
import * as THREE from 'three';
import { shared } from './dispose';
import type { Particles } from './Particles';
import { setUniform } from './paintedBolt';
import { lightPool, WATER_LIGHT } from './paintedGlow';
import { paintedStyle } from './paintedMagic';
import { funnelMaterial } from './paintedTornado';

/**
 * El Ahogo pintado (tanda 3, ver `paintedMagic.ts`): un remolino de agua sube girando por el
 * rival, de los pies hasta cubrirlo, con burbujas que escapan hacia arriba; un hilo de agua y
 * sombra lo une a quien lo lanzó. Al cumplirse, el remolino se desploma (el golpe lo pinta
 * `GreatSpellEffects`).
 *
 * La vista es la del conjuro y sigue un rato después (`userData.linger`, ver `SpellViews`).
 */

/** Alto del remolino cuando cubre al rival y lo que tarda en desplomarse. */
const HEIGHT = 2.5;
const FALL_SECONDS = 0.35;
const WATER = ['#081d44', '#1d58a6', '#5aa2e6', '#d6eeff'];
const BUBBLE = new THREE.Color('#cfeaff').multiplyScalar(0.9);
const THREAD = new THREE.Color('#3f86e0').multiplyScalar(1.1);
const SHADOW = new THREE.Color('#5a2a9a');

/** El remolino: casi un tubo alrededor del rival, abierto abajo y un poco arriba. */
const swirlGeometry = shared(
  new THREE.LatheGeometry(
    [
      [0.85, 0],
      [0.7, 0.15],
      [0.6, 0.5],
      [0.58, 1.2],
      [0.62, 1.9],
      [0.72, HEIGHT],
    ].map(([r, y]) => new THREE.Vector2(r, y)),
    32,
  ),
);

interface Whirl {
  readonly layers: readonly THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>[];
  readonly light: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> | null;
  rise: number;
  /** Segundos desde que terminó; negativo mientras dura. */
  after: number;
}

export function createPaintedDrown(): THREE.Object3D {
  const group = new THREE.Group();
  const inner = new THREE.Mesh(swirlGeometry, funnelMaterial(0.22, 1.8, 0.9, WATER, HEIGHT));
  const outer = new THREE.Mesh(swirlGeometry, funnelMaterial(0, 2.6, 0.65, WATER, HEIGHT));
  outer.scale.set(1.18, 1.02, 1.18);
  outer.renderOrder = 1;
  group.add(inner, outer);
  const light = paintedStyle.glow ? lightPool(WATER_LIGHT.clone().multiplyScalar(0.5), 3) : null;
  if (light) group.add(light);
  const whirl: Whirl = { layers: [inner, outer], light, rise: 0, after: -1 };
  group.userData.whirl = whirl;
  group.userData.linger = (delta: number, time: number) => {
    whirl.after = whirl.after < 0 ? 0 : whirl.after + delta;
    paint(whirl, time);
    return whirl.after < FALL_SECONDS;
  };
  paint(whirl, 0);
  return group;
}

/** La vista pintada del Ahogo, si lo es. */
export function isPaintedDrown(view: THREE.Object3D): boolean {
  return view.userData.whirl !== undefined;
}

export function updatePaintedDrown(
  view: THREE.Object3D,
  drown: Drown,
  caster: Vec2 | undefined,
  target: Vec2,
  time: number,
  particles: Particles,
): void {
  const whirl = view.userData.whirl as Whirl | undefined;
  if (!whirl) return;
  view.position.set(target.x, 0, target.z);
  // Sube de los pies a cubrirlo, más rápido al principio.
  const progress = 1 - drown.ticksLeft / drown.durationTicks;
  whirl.rise = 0.25 + 0.75 * Math.sqrt(progress);
  paint(whirl, time);
  // Burbujas que escapan hacia arriba por dentro.
  if (Math.random() < 0.5) {
    const angle = Math.random() * Math.PI * 2;
    particles.emit({
      x: target.x + Math.cos(angle) * 0.45,
      y: 0.3 + Math.random() * HEIGHT * whirl.rise * 0.7,
      z: target.z + Math.sin(angle) * 0.45,
      vy: 1.6 + Math.random(),
      color: BUBBLE,
      life: 0.5,
      size: 0.16 + Math.random() * 0.1,
      shape: 'dot',
    });
  }
  // El hilo de agua y sombra hasta quien lo lanzó.
  if (caster && Math.random() < 0.7) {
    const t = Math.random();
    const shadow = Math.random() < 0.3;
    particles.emit({
      x: caster.x + (target.x - caster.x) * t,
      y: 1.2 + Math.sin(t * Math.PI) * 0.3,
      z: caster.z + (target.z - caster.z) * t,
      vx: (target.x - caster.x) * 0.8,
      vz: (target.z - caster.z) * 0.8,
      color: shadow ? SHADOW : THREAD,
      life: 0.3,
      size: shadow ? 0.3 : 0.22,
      shape: shadow ? 'shadow' : 'drop',
    });
  }
}

function paint(whirl: Whirl, time: number): void {
  // Al final se desploma: baja de golpe y se abre.
  const fall = whirl.after < 0 ? 0 : Math.min(1, whirl.after / FALL_SECONDS);
  const height = Math.max(0.01, whirl.rise * (1 - fall * fall));
  for (const [i, layer] of whirl.layers.entries()) {
    const wide = (i === 1 ? 1.18 : 1) * (1 + fall * 0.6);
    layer.scale.set(wide, height * (i === 1 ? 1.02 : 1), wide);
    setUniform(layer.material, 'uTime', time);
    setUniform(layer.material, 'uFade', 1 - fall * 0.7);
  }
  if (whirl.light) whirl.light.material.opacity = whirl.rise * (1 - fall);
}
