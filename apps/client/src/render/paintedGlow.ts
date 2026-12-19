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

/** Las gotas de agua mates (pintadas) y las con luz, que pasan apenas el umbral del resplandor. */
export const SPRAY_MATTE = new THREE.Color('#cfe6ff');
export const SPRAY_DEEP_MATTE = new THREE.Color('#6aa6ea');
export const SPRAY_LIT = new THREE.Color('#bfeaff').multiplyScalar(1.45);
export const SPRAY_DEEP_LIT = WATER_LIGHT.clone().multiplyScalar(1.3);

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

let veins: THREE.Texture | null = null;

/**
 * Las vetas de savia de una raíz: líneas finas y quebradas a lo largo (u), con alguna rama
 * corta, blancas sobre negro, y una oleada más clara a 3/5 del largo. Es el mapa de luz propia
 * de la corteza: la savia brilla por dentro, y si se corre `offset.x` la oleada sube por la
 * raíz. Se dibuja una vez (128 × 64).
 */
export function sapVeinTexture(): THREE.Texture {
  if (veins) return veins;
  const width = 128;
  const height = 64;
  const element = document.createElement('canvas');
  element.width = width;
  element.height = height;
  const ctx = element.getContext('2d');
  if (!ctx) throw new Error('No se pudo crear el lienzo de las vetas');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = '#fff';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  let seed = 7;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let line = 0; line < 4; line++) {
    let y = (line + 0.3 + random() * 0.4) * (height / 4);
    const start = y;
    ctx.lineWidth = 1.4 + random() * 1.4;
    ctx.beginPath();
    ctx.moveTo(0, y);
    for (let x = 8; x <= width; x += 8) {
      // Vuelve a su altura al final, para que la veta siga sin corte en la vuelta siguiente.
      y = x === width ? start : y + (random() - 0.5) * 5;
      ctx.lineTo(x, y);
      if (x < width && random() < 0.14) {
        ctx.lineTo(x + 7, y + (random() - 0.5) * 12);
        ctx.moveTo(x, y);
      }
    }
    ctx.stroke();
  }
  // La oleada: más clara en un tramo, apagada (pero viva) en el resto.
  const wave = ctx.createLinearGradient(0, 0, width, 0);
  wave.addColorStop(0, '#5a5a5a');
  wave.addColorStop(0.42, '#5a5a5a');
  wave.addColorStop(0.62, '#ffffff');
  wave.addColorStop(0.78, '#5a5a5a');
  wave.addColorStop(1, '#5a5a5a');
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = wave;
  ctx.fillRect(0, 0, width, height);
  const texture = new THREE.CanvasTexture(element);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  veins = shared(texture);
  return texture;
}

/** La luz de la savia de Raíz y la de las espinas que arden (el Anillo de espinas). */
export const SAP_LIGHT = '#5fe070';
export const EMBER_SAP_LIGHT = '#ff7a2a';

/**
 * Lo que enciende las vetas de un sólido pintado de raíz (ver `paintedSolidMaterial`): la luz
 * propia del color dado, solo en las vetas. `flowing` da una copia del mapa (comparte la
 * imagen) para hacer subir la savia con `flowSap`.
 */
export function sapVeins(
  color: string,
  strength: number,
  flowing = false,
): { glow: string; glowMap: THREE.Texture; glowStrength: number } {
  return {
    glow: color,
    glowMap: flowing ? sapVeinTexture().clone() : sapVeinTexture(),
    glowStrength: strength,
  };
}

/** Hace subir la oleada de savia por las vetas, `seconds` después de brotar. */
export function flowSap(material: THREE.MeshToonMaterial, seconds: number): void {
  if (material.emissiveMap) material.emissiveMap.offset.x = -seconds * 0.7;
}
