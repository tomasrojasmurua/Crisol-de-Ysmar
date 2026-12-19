import type { Vec2 } from '@crisol/core';
import * as THREE from 'three';
import { shared } from './dispose';
import type { Particles } from './Particles';
import { brushTexture, createPaintedBolt, setUniform, updatePaintedBolt } from './paintedBolt';

/**
 * La Pira de almas pintada (tanda 2, ver `paintedMagic.ts`). Sobre el rival marcado arde una
 * llama de sombra (la marca, sobre la cabeza); a sus pies se dibuja un sello violeta que gira y
 * se llena, y de él brotan lenguas de fuego de sombra que crecen durante los dos segundos,
 * mientras almas de humo suben en espiral. Al cumplirse, la pira revienta en una columna (la
 * pinta `GreatSpellEffects`).
 */

/** Cuántas lenguas de fuego rodean al rival y a qué distancia. */
const TONGUES = 6;
const RING = 0.75;
const SOUL = new THREE.Color('#8a5ad8').multiplyScalar(0.9);
const SOUL_DEEP = new THREE.Color('#3a1a6a');
const EMBER = new THREE.Color('#ff8a3c').multiplyScalar(1.3);

const sealGeometry = shared(new THREE.PlaneGeometry(2.6, 2.6).rotateX(-Math.PI / 2));

/** El sello de la pira: un círculo de tinta violeta con runas quebradas que se llena al avanzar. */
function sealMaterial(): THREE.ShaderMaterial {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uNoise: { value: null },
      uTime: { value: 0 },
      uProgress: { value: 0 },
      uInk: { value: new THREE.Color('#2a0f4a') },
      uLine: { value: new THREE.Color('#a46cf0').multiplyScalar(0.7) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vLocal;
      void main() {
        vLocal = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uNoise;
      uniform float uTime;
      uniform float uProgress;
      uniform vec3 uInk;
      uniform vec3 uLine;
      varying vec2 vLocal;
      void main() {
        float r = length( vLocal );
        float angle = atan( vLocal.y, vLocal.x ) / 6.2832 + 0.5;
        float brush = texture2D( uNoise, vec2( angle * 4.0 + uTime * 0.05, r * 0.8 ) ).r;
        // Dos anillos de tinta y, entre ellos, runas: trazos cortos que se encienden por turno.
        float outer = smoothstep( 0.07, 0.0, abs( r - 1.0 + ( brush - 0.5 ) * 0.05 ) );
        float inner = smoothstep( 0.05, 0.0, abs( r - 0.78 + ( brush - 0.5 ) * 0.04 ) );
        float slot = fract( angle * 12.0 - uTime * 0.3 );
        float rune = step( 0.82, r ) * step( r, 0.96 ) * smoothstep( 0.35, 0.2, abs( slot - 0.5 ) )
          * step( 0.45, texture2D( uNoise, vec2( floor( angle * 12.0 ) * 0.37, 0.5 ) ).r );
        // El sello se llena de sombra desde el borde hacia los pies del rival.
        float fill = smoothstep( 1.0 - uProgress * 1.1 - 0.1, 1.0 - uProgress * 1.1 + 0.1, r ) * step( r, 1.0 );
        float lines = max( max( outer, inner ), rune * ( 0.4 + uProgress * 0.6 ) );
        vec3 color = mix( uInk, uLine, lines );
        float alpha = max( lines * 0.9, fill * ( 0.35 + ( brush - 0.5 ) * 0.2 ) );
        if ( alpha < 0.02 ) discard;
        gl_FragColor = vec4( color, alpha );
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
  });
  setUniform(material, 'uNoise', brushTexture('sombra'));
  return material;
}

interface Pyre {
  readonly mark: THREE.Object3D;
  readonly seal: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  readonly tongues: readonly THREE.Object3D[];
}

/** La pira: la marca sobre la cabeza, el sello y las lenguas de fuego a los pies. */
export function createPaintedPyre(): THREE.Object3D {
  const group = new THREE.Group();
  // La marca: una llama de sombra de pie sobre la cabeza (el proyectil pintado, hacia arriba).
  const mark = createPaintedBolt('umbra', 0.3, { pool: false });
  mark.rotation.x = Math.PI / 2;
  mark.position.y = 2.5;
  const seal = new THREE.Mesh(sealGeometry, sealMaterial());
  seal.position.y = 0.04;
  seal.renderOrder = 1;
  group.add(mark, seal);
  const tongues: THREE.Object3D[] = [];
  for (let i = 0; i < TONGUES; i++) {
    const tongue = createPaintedBolt(i % 2 ? 'umbra' : 'brasa', 0.16, {
      pool: false,
      stretch: 1.6,
    });
    // Las de brasa, más chicas: la sombra manda y el fuego asoma.
    tongue.userData.size = i % 2 ? 1 : 0.55;
    tongue.userData.phase = i * 1.7;
    tongue.rotation.x = Math.PI / 2;
    const angle = (i / TONGUES) * Math.PI * 2;
    tongue.position.set(Math.cos(angle) * RING, 0.2, Math.sin(angle) * RING);
    group.add(tongue);
    tongues.push(tongue);
  }
  group.userData.pyre = { mark, seal, tongues } satisfies Pyre;
  return group;
}

/** La vista pintada de la Pira de almas, si lo es. */
export function isPaintedPyre(view: THREE.Object3D): boolean {
  return view.userData.pyre !== undefined;
}

/** Mientras se cumple: el sello se llena, las lenguas crecen y suben almas. */
export function updatePaintedPyre(
  view: THREE.Object3D,
  progress: number,
  target: Vec2,
  time: number,
  particles: Particles,
): void {
  const pyre = view.userData.pyre as Pyre | undefined;
  if (!pyre) return;
  view.position.set(target.x, 0, target.z);
  updatePaintedBolt(pyre.mark, time);
  pyre.mark.scale.setScalar(0.7 + progress * 0.8 + 0.06 * Math.sin(time * 20));
  setUniform(pyre.seal.material, 'uTime', time);
  setUniform(pyre.seal.material, 'uProgress', progress);
  pyre.seal.rotation.y = time * 0.6;
  pyre.seal.scale.setScalar(0.85 + progress * 0.15);
  for (const tongue of pyre.tongues) {
    updatePaintedBolt(tongue, time);
    const phase = tongue.userData.phase as number;
    const size = tongue.userData.size as number;
    // Cada una late a su ritmo y crece con la pira; al final son más altas que el rival.
    const beat = 1 + Math.sin(time * 11 + phase) * 0.12;
    const grow = (0.35 + progress * 1.5) * size * beat;
    tongue.scale.set(grow, grow, grow * (1 + progress * 0.8));
  }
  // Almas de humo que suben en espiral alrededor del rival, y alguna brasa.
  if (Math.random() < 0.35 + progress * 0.6) {
    const angle = Math.random() * Math.PI * 2;
    const ember = Math.random() < 0.25;
    particles.emit({
      x: target.x + Math.cos(angle) * RING,
      y: 0.4 + Math.random() * 0.5,
      z: target.z + Math.sin(angle) * RING,
      vx: -Math.sin(angle) * 1.2,
      vy: 1.6 + progress * 1.5,
      vz: Math.cos(angle) * 1.2,
      color: ember ? EMBER : Math.random() < 0.5 ? SOUL : SOUL_DEEP,
      life: ember ? 0.5 : 0.9,
      size: ember ? 0.25 : 0.7,
      gravity: 0.6,
      shape: ember ? 'ember' : 'shadow',
    });
  }
}
