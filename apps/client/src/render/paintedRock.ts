import * as THREE from 'three';
import { shared } from './dispose';
import { brushTexture } from './paintedBolt';
import { paintedSolidMaterial } from './paintedMagic';

/**
 * La roca del Meteoro y sus pedazos (piloto de la magia pintada): basalto oscuro tallado a
 * golpes, con lava que brilla en las vetas. Mientras no llegue el modelo de Meshy, la forma la
 * arma el código.
 */

/** Un número fijo entre 0 y 1 por índice. */
function hash(i: number): number {
  const x = Math.sin(i * 91.7 + 47.3) * 43758.5453;
  return x - Math.floor(x);
}

/** Una roca de caras planas: un icosaedro con los vértices empujados al azar (fijo). */
function boulder(detail: number, rough: number, seed: number): THREE.BufferGeometry {
  const geometry = new THREE.IcosahedronGeometry(1, detail);
  const position = geometry.getAttribute('position');
  const seen = new Map<string, number>();
  const v = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    v.fromBufferAttribute(position, i);
    // Los vértices repetidos (una cara por triángulo) se mueven igual, así la roca no se abre.
    const key = `${v.x.toFixed(3)},${v.y.toFixed(3)},${v.z.toFixed(3)}`;
    let push = seen.get(key);
    if (push === undefined) {
      push = 1 + (hash(seen.size + seed) - 0.5) * rough;
      seen.set(key, push);
    }
    v.multiplyScalar(push);
    position.setXYZ(i, v.x, v.y, v.z);
  }
  // Sin índices, cada triángulo lleva su propia normal: caras planas, talladas a golpes.
  geometry.computeVertexNormals();
  return geometry;
}

let rockGeometry: THREE.BufferGeometry | null = null;
/** La roca grande que cae. */
export function meteorRockGeometry(): THREE.BufferGeometry {
  rockGeometry ??= shared(boulder(1, 0.45, 3));
  return rockGeometry;
}

const chunkGeometries: THREE.BufferGeometry[] = [];
/** Pedazos de roca: tres formas distintas que se reparten entre los pedazos. */
export function rockChunkGeometry(index: number): THREE.BufferGeometry {
  if (chunkGeometries.length === 0) {
    for (let i = 0; i < 3; i++) chunkGeometries.push(shared(boulder(0, 0.7, 20 + i * 7)));
  }
  return chunkGeometries[index % chunkGeometries.length] ?? meteorRockGeometry();
}

let lavaMaterial: THREE.MeshToonMaterial | null = null;
/** Basalto con vetas de lava: el pincel de fuego marca dónde brilla. */
export function lavaRockMaterial(): THREE.MeshToonMaterial {
  lavaMaterial ??= paintedSolidMaterial({
    base: '#3a2a26',
    rim: '#ff6a2b',
    rimStrength: 1.1,
    // Oscura: solo lo más claro del pincel de fuego se enciende, como vetas.
    glow: '#7a2808',
    glowMap: brushTexture('fuego'),
    map: brushTexture('humo'),
  });
  return lavaMaterial;
}

let chunkMaterial: THREE.MeshToonMaterial | null = null;
/** Los pedazos: más piedra que lava (chicos, si brillan parecen gemas). */
export function rockChunkMaterial(): THREE.MeshToonMaterial {
  chunkMaterial ??= paintedSolidMaterial({
    base: '#4a3a34',
    rim: '#c0501c',
    rimStrength: 0.7,
    glow: '#4a1404',
    glowMap: brushTexture('fuego'),
    map: brushTexture('humo'),
  });
  return chunkMaterial;
}

let cracks: THREE.Texture | null = null;
/**
 * Las grietas que deja el golpe: rayos quebrados que salen del centro y se ramifican, blancos
 * sobre transparente (el material les da el color de la lava que se enfría).
 */
export function lavaCrackTexture(): THREE.Texture {
  if (cracks) return cracks;
  const size = 256;
  const element = document.createElement('canvas');
  element.width = size;
  element.height = size;
  const ctx = element.getContext('2d');
  if (!ctx) throw new Error('No se pudo crear el lienzo de las grietas');
  const c = size / 2;
  const draw = (blur: number, alpha: number, width: number) => {
    ctx.filter = blur > 0 ? `blur(${blur}px)` : 'none';
    ctx.strokeStyle = `rgba(255,255,255,${alpha})`;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let r = 0; r < 11; r++) {
      let angle = (r / 11) * Math.PI * 2 + hash(r) * 0.4;
      let x = c;
      let y = c;
      let w = width * (0.8 + hash(r + 30) * 0.6);
      const reach = c * (0.55 + hash(r + 60) * 0.4);
      for (let step = 0; step < 7; step++) {
        const length = (reach / 7) * (0.8 + hash(r * 13 + step) * 0.5);
        angle += (hash(r * 7 + step) - 0.5) * 0.7;
        const nx = x + Math.cos(angle) * length;
        const ny = y + Math.sin(angle) * length;
        ctx.lineWidth = w;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(nx, ny);
        ctx.stroke();
        // Una rama corta de vez en cuando.
        if (hash(r * 31 + step) > 0.6) {
          const side = angle + (hash(r + step) > 0.5 ? 0.9 : -0.9);
          ctx.lineWidth = w * 0.5;
          ctx.beginPath();
          ctx.moveTo(nx, ny);
          ctx.lineTo(nx + Math.cos(side) * length * 0.7, ny + Math.sin(side) * length * 0.7);
          ctx.stroke();
        }
        x = nx;
        y = ny;
        w *= 0.78;
      }
    }
  };
  // Primero el resplandor ancho y borroso, después la grieta nítida encima.
  draw(6, 0.5, 9);
  draw(0, 1, 3.2);
  // El centro hundido y caliente.
  ctx.filter = 'blur(10px)';
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.beginPath();
  ctx.arc(c, c, size * 0.09, 0, Math.PI * 2);
  ctx.fill();
  cracks = shared(new THREE.CanvasTexture(element));
  cracks.colorSpace = THREE.SRGBColorSpace;
  return cracks;
}
