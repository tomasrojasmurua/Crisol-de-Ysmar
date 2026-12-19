import type { FireRain, Vec2 } from '@crisol/core';
import * as THREE from 'three';
import { shared } from './dispose';
import type { Particles } from './Particles';
import {
  brushTexture,
  createPaintedBolt,
  RAMP,
  setUniform,
  updatePaintedBolt,
} from './paintedBolt';

/**
 * La Lluvia de fuego pintada (tanda 2, ver `paintedMagic.ts`). Mientras dura, bolas de fuego
 * pintadas caen del cielo en diagonal por todo el alcance, alrededor de quien la lanzó, y
 * revientan en brasas y humo al tocar el suelo; el borde del alcance es un anillo de brasas en
 * el suelo. Cada andanada que alcanza a un rival es una bola más grande que cae justo encima
 * (ver `fireRainDrop`).
 */

/** De dónde caen (alto y corrimiento por el viento) y cuánto tardan. */
const FALL_HEIGHT = 10;
const FALL_DRIFT = new THREE.Vector3(2.6, 0, 1.2);
const FALL_SECONDS = 0.5;
/** Bolas que caen a la vez por todo el alcance. */
const DROPS = 10;
const EMBER = new THREE.Color('#ff9a3c').multiplyScalar(1.5);
const EMBER_DEEP = new THREE.Color('#e0541c').multiplyScalar(1.2);
const SMOKE = new THREE.Color('#3a2a26');

const ringGeometry = shared(new THREE.RingGeometry(0.965, 1, 128, 1).rotateX(-Math.PI / 2));

/**
 * El borde del alcance: una línea de brasas en el suelo, quebrada con el pincel de fuego, que
 * corre despacio y titila. Tinta, no luz: marca sin tapar.
 */
function ringMaterial(): THREE.ShaderMaterial {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uNoise: { value: null },
      uTime: { value: 0 },
      uFade: { value: 0 },
      uTone0: { value: new THREE.Color('#3a0d06') },
      uTone1: { value: new THREE.Color('#8a2410') },
      uTone2: { value: new THREE.Color('#e0541c') },
      uTone3: { value: new THREE.Color('#ffb060') },
    },
    vertexShader: /* glsl */ `
      varying vec3 vLocal;
      void main() {
        vLocal = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uNoise;
      uniform float uTime;
      uniform float uFade;
      uniform vec3 uTone0;
      uniform vec3 uTone1;
      uniform vec3 uTone2;
      uniform vec3 uTone3;
      varying vec3 vLocal;
      ${RAMP}
      void main() {
        float angle = atan( vLocal.z, vLocal.x ) / 6.2832 + 0.5;
        float across = ( length( vLocal.xz ) - 0.965 ) / 0.035;
        float brush = texture2D( uNoise, vec2( angle * 9.0 - uTime * 0.05, across * 0.4 + uTime * 0.3 ) ).r;
        float flicker = texture2D( uNoise, vec2( angle * 23.0, uTime * 0.9 ) ).r;
        float band = 1.0 - abs( across * 2.0 - 1.0 );
        float body = band + ( brush - 0.5 ) * 0.9;
        if ( body < 0.25 ) discard;
        vec3 color = ramp( 0.3 + body * 0.35 + ( flicker - 0.5 ) * 0.4 );
        gl_FragColor = vec4( color, smoothstep( 0.25, 0.45, body ) * 0.6 * uFade );
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  setUniform(material, 'uNoise', brushTexture('fuego'));
  return material;
}

interface Drop {
  readonly bolt: THREE.Group;
  readonly from: THREE.Vector3;
  readonly to: THREE.Vector3;
  /** Segundos en el aire; negativo mientras espera para salir. */
  age: number;
}

interface Rain {
  readonly ring: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  readonly drops: readonly Drop[];
  readonly radius: number;
  /** Dónde está quien la lanzó (las bolas caen a su alrededor). */
  readonly center: THREE.Vector3;
  fade: number;
  /** Falso al terminar: las que van en el aire llegan, pero no salen más. */
  raining: boolean;
  /** Las chispas de la escena (las trae cada cuadro; después del final, las del último). */
  particles: Particles | null;
}

/** La lluvia: el anillo y las bolas, en coordenadas de la arena (la vista no se mueve). */
export function createPaintedFireRain(radius: number): THREE.Object3D {
  const group = new THREE.Group();
  const ring = new THREE.Mesh(ringGeometry, ringMaterial());
  ring.scale.setScalar(radius);
  ring.position.y = 0.05;
  ring.renderOrder = 1;
  group.add(ring);
  const drops: Drop[] = [];
  for (let i = 0; i < DROPS; i++) {
    const bolt = createPaintedBolt('brasa', 0.2 + Math.random() * 0.08, {
      pool: false,
      stretch: 2.4,
    });
    bolt.visible = false;
    group.add(bolt);
    // Salen desparejas, para que no caigan en tandas.
    drops.push({
      bolt,
      from: new THREE.Vector3(),
      to: new THREE.Vector3(),
      age: -Math.random() * FALL_SECONDS * 1.4,
    });
  }
  const rain: Rain = {
    ring,
    drops,
    radius,
    center: new THREE.Vector3(),
    fade: 0,
    raining: true,
    particles: null,
  };
  group.userData.fireRain = rain;
  group.userData.linger = (delta: number, time: number) => {
    rain.raining = false;
    return step(rain, delta, time);
  };
  return group;
}

/** La vista pintada de la Lluvia de fuego, si lo es. */
export function isPaintedFireRain(view: THREE.Object3D): boolean {
  return view.userData.fireRain !== undefined;
}

export function updatePaintedFireRain(
  view: THREE.Object3D,
  rain: FireRain,
  owner: Vec2 | undefined,
  time: number,
  delta: number,
  particles: Particles,
): void {
  const state = view.userData.fireRain as Rain | undefined;
  if (!state) return;
  if (owner) state.center.set(owner.x, 0, owner.z);
  // Las últimas bolas salen hasta medio segundo antes del final, para que lleguen a tiempo.
  state.raining = owner !== undefined && rain.ticksLeft > 15;
  state.particles = particles;
  step(state, delta, time);
}

/** Avanza la lluvia; falso cuando ya no queda nada en el aire ni en el suelo. */
function step(rain: Rain, delta: number, time: number): boolean {
  const target = rain.raining ? 1 : 0;
  rain.fade += (target - rain.fade) * (1 - Math.exp(-delta * 4));
  rain.ring.position.set(rain.center.x, 0.05, rain.center.z);
  setUniform(rain.ring.material, 'uTime', time);
  setUniform(rain.ring.material, 'uFade', rain.fade);
  let falling = false;
  for (const drop of rain.drops) {
    if (drop.age < 0) {
      drop.age += delta;
      if (drop.age >= 0) {
        if (!rain.raining) {
          drop.age = -1;
          continue;
        }
        launch(drop, rain);
      } else {
        continue;
      }
    } else {
      drop.age += delta;
    }
    const t = Math.min(1, drop.age / FALL_SECONDS);
    drop.bolt.visible = true;
    drop.bolt.position.lerpVectors(drop.from, drop.to, t * t * 0.4 + t * 0.6);
    updatePaintedBolt(drop.bolt, time);
    falling = true;
    if (t >= 1) {
      drop.bolt.visible = false;
      if (rain.particles) land(rain.particles, drop.to);
      // La siguiente sale después de una pausa corta.
      drop.age = -Math.random() * 0.35;
    }
  }
  return falling || rain.fade > 0.02;
}

const towards = new THREE.Vector3();

/** Una bola nueva: cae sobre un punto al azar del alcance, desde arriba y contra el viento. */
function launch(drop: Drop, rain: Rain): void {
  const angle = Math.random() * Math.PI * 2;
  const out = Math.sqrt(0.05 + Math.random() * 0.95) * rain.radius * 0.92;
  drop.to.set(rain.center.x + Math.cos(angle) * out, 0.2, rain.center.z + Math.sin(angle) * out);
  drop.from.copy(drop.to).sub(FALL_DRIFT).setY(FALL_HEIGHT);
  // De frente hacia donde cae: las lenguas quedan atrás, como un cometa.
  drop.bolt.position.copy(drop.from);
  drop.bolt.lookAt(towards.copy(drop.to));
}

/** Al tocar el suelo: un destello, brasas que saltan y un poco de humo. */
function land(particles: Particles, at: THREE.Vector3): void {
  particles.emit({ x: at.x, y: 0.4, z: at.z, color: EMBER, life: 0.18, size: 1.4, shape: 'star' });
  for (let i = 0; i < 8; i++) {
    const angle = Math.random() * Math.PI * 2;
    const out = 1.5 + Math.random() * 2.5;
    particles.emit({
      x: at.x,
      y: 0.2,
      z: at.z,
      vx: Math.cos(angle) * out,
      vy: 2.5 + Math.random() * 3,
      vz: Math.sin(angle) * out,
      color: i % 3 ? EMBER : EMBER_DEEP,
      life: 0.4 + Math.random() * 0.3,
      size: 0.3 + Math.random() * 0.2,
      gravity: -12,
      shape: i % 2 ? 'ember' : 'spark',
    });
  }
  for (let i = 0; i < 2; i++) {
    particles.emit({
      x: at.x + (Math.random() - 0.5) * 0.4,
      y: 0.4,
      z: at.z + (Math.random() - 0.5) * 0.4,
      vy: 0.8,
      color: SMOKE,
      life: 0.9,
      size: 0.9,
      gravity: 0.5,
      shape: 'smoke',
    });
  }
}

/**
 * La bola que cae sobre un rival alcanzado: más grande y rápida que las otras, desde arriba y
 * contra el viento; `land` se llama al tocar el suelo (el estallido lo pone quien llama).
 */
export function fireRainDrop(at: Vec2): {
  bolt: THREE.Group;
  step: (delta: number, time: number) => boolean;
} {
  const bolt = createPaintedBolt('brasa', 0.38, { pool: false, stretch: 2.8 });
  const to = new THREE.Vector3(at.x, 0.3, at.z);
  const from = to.clone().sub(FALL_DRIFT).setY(FALL_HEIGHT);
  bolt.position.copy(from);
  bolt.lookAt(to);
  let age = 0;
  const seconds = 0.14;
  return {
    bolt,
    step: (delta, time) => {
      age += delta;
      const t = Math.min(1, age / seconds);
      bolt.position.lerpVectors(from, to, t);
      updatePaintedBolt(bolt, time);
      return t < 1;
    },
  };
}
