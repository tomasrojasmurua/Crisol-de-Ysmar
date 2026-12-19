import * as THREE from 'three';
import { createGlowTexture } from './arena/textures';
import { shared } from './dispose';

/**
 * La luz de la magia pintada (`paintedStyle.glow`, ver `paintedMagic.ts`): lo que hace que el
 * agua y el hielo pintados se vean mágicos en la arena de noche, sin perder su forma. Una mancha
 * de luz en el suelo y un halo, sumados como luz; los sombreadores ponen el resto (un borde y
 * unas vetas que pasan el umbral del resplandor).
 */

/** La luz del agua de Marea y la del hielo, más claras que sus tonos pintados. */
export const WATER_LIGHT = new THREE.Color('#3fb4ff');
export const ICE_LIGHT = new THREE.Color('#8fd8ff');

let glowTexture: THREE.Texture | null = null;
function glowMap(): THREE.Texture {
  glowTexture ??= shared(createGlowTexture());
  return glowTexture;
}

const poolGeometry = shared(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2));

/**
 * Una mancha de luz en el suelo, de `size` metros de ancho: como los charcos de luz de los
 * braseros. Se prende y se apaga con `material.opacity`.
 */
export function lightPool(
  color: THREE.Color,
  size: number,
): THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> {
  const pool = new THREE.Mesh(
    poolGeometry,
    new THREE.MeshBasicMaterial({
      map: glowMap(),
      color,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      opacity: 0,
    }),
  );
  pool.scale.setScalar(size);
  pool.position.y = 0.05;
  pool.renderOrder = 1;
  return pool;
}

/** Un halo redondo de luz alrededor de algo, de `size` metros. */
export function lightHalo(color: THREE.Color, size: number): THREE.Sprite {
  const halo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowMap(),
      color,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      opacity: 0,
    }),
  );
  halo.scale.setScalar(size);
  return halo;
}
