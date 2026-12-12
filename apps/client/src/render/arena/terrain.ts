import * as THREE from 'three';
import luzUrl from '../../assets/suelos/luz.webp';
import relieveUrl from '../../assets/suelos/relieve.png';
import { shared } from '../dispose';
import { uploadEarly } from '../earlyUpload';

/**
 * El relieve y la luz horneada de la arena multijugador (ver `docs/arte/arena.md`):
 *
 * - `relieve.png` (de `scripts/arena-relieve.py`): la altura en el rojo y la inclinación en el
 *   verde y el azul. El juego calcula todo sobre un plano; el relieve es solo lo que se dibuja.
 *   Donde se camina baja a lo sumo unos centímetros; los montículos y los cerros van donde nadie
 *   pisa.
 * - `luz.webp` (horneada en Blender): sombras suaves de árboles y ruinas y los charcos de luz de
 *   los braseros, sin la luna (esa la pone el juego). Gris medio = sin cambio.
 *
 * Las dos cubren de -TERRAIN_EXTENT a TERRAIN_EXTENT metros; la fila de arriba es z = -extent.
 */
export const TERRAIN_EXTENT = 56;
/** Alturas que cubre el rojo de `relieve.png`, en metros (igual que en el script). */
const HEIGHT_MIN = -0.2;
const HEIGHT_MAX = 6;
/** Lado de cada celda de la malla del suelo con relieve, en metros. */
const CELL = 2.5;
/** Lado de las imágenes, en pixeles (el reemplazo tiene que medir lo mismo). */
const LIGHT_SIZE = 1024;
const RELIEF_SIZE = 512;

/** Las dos imágenes, con un color liso mientras bajan (gris = sin luz extra, plano = sin relieve). */
export interface TerrainMaps {
  readonly light: THREE.Texture;
  readonly relief: THREE.Texture;
}

/**
 * Nace con un color liso del mismo tamaño que la imagen y la imagen la reemplaza apenas baja: la
 * tarjeta gráfica reserva el tamaño la primera vez y después solo acepta imágenes que quepan.
 */
function swapIn(size: number, color: string, url: string): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, size, size);
  }
  const texture: THREE.Texture = shared(new THREE.Texture(canvas));
  texture.needsUpdate = true;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  new THREE.ImageLoader().load(url, (image) => {
    texture.image = image;
    texture.needsUpdate = true;
    uploadEarly(texture);
  });
  return texture;
}

let maps: TerrainMaps | null = null;
export function terrainMaps(): TerrainMaps {
  maps ??= {
    light: swapIn(LIGHT_SIZE, 'rgb(128,128,128)', luzUrl),
    relief: swapIn(
      RELIEF_SIZE,
      `rgb(${Math.round((-HEIGHT_MIN / (HEIGHT_MAX - HEIGHT_MIN)) * 255)},128,128)`,
      relieveUrl,
    ),
  };
  return maps;
}

let heightsLoaded: Promise<(x: number, z: number) => number> | null = null;
/**
 * La altura del relieve en metros en (x, z), apenas baja `relieve.png` (0 fuera del cuadrado).
 * Para la malla del suelo y para lo que va sobre los cerros (acantilados).
 */
export function terrainHeights(): Promise<(x: number, z: number) => number> {
  heightsLoaded ??= new Promise((resolve) => {
    new THREE.ImageLoader().load(relieveUrl, (image) => {
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      ctx.drawImage(image, 0, 0);
      const { data, width, height } = ctx.getImageData(0, 0, image.width, image.height);
      resolve((x, z) => {
        if (Math.abs(x) > TERRAIN_EXTENT || Math.abs(z) > TERRAIN_EXTENT) return 0;
        const px = Math.min(
          width - 1,
          Math.floor(((x + TERRAIN_EXTENT) / (TERRAIN_EXTENT * 2)) * width),
        );
        const py = Math.min(
          height - 1,
          Math.floor(((z + TERRAIN_EXTENT) / (TERRAIN_EXTENT * 2)) * height),
        );
        const red = (data[(py * width + px) * 4] as number) / 255;
        return HEIGHT_MIN + red * (HEIGHT_MAX - HEIGHT_MIN);
      });
    });
  });
  return heightsLoaded;
}

/**
 * La malla del suelo: una grilla de `CELL` metros en el cuadrado con relieve y celdas grandes
 * afuera, hasta `size`. Las coordenadas de textura son las de un plano de `size` metros
 * (u hacia +x, v hacia -z), así el sombreado del suelo (`paintGround`) sigue igual.
 * `setRelief(false)` la deja plana (1v1, zonas de la aventura) sin rearmar nada.
 */
export function createGround(
  size: number,
  material: THREE.Material,
): {
  readonly mesh: THREE.Mesh;
  setRelief(on: boolean): void;
} {
  const half = size / 2;
  const steps = Math.round((TERRAIN_EXTENT * 2) / CELL);
  const lines = [-half];
  for (let i = 0; i <= steps; i++) lines.push(-TERRAIN_EXTENT + (i * TERRAIN_EXTENT * 2) / steps);
  lines.push(half);
  const n = lines.length;
  const positions = new Float32Array(n * n * 3);
  const uvs = new Float32Array(n * n * 2);
  const normals = new Float32Array(n * n * 3);
  for (let row = 0; row < n; row++) {
    for (let col = 0; col < n; col++) {
      const i = row * n + col;
      const x = lines[col] as number;
      const z = lines[row] as number;
      positions.set([x, 0, z], i * 3);
      normals.set([0, 1, 0], i * 3);
      uvs.set([x / size + 0.5, 0.5 - z / size], i * 2);
    }
  }
  const indices: number[] = [];
  for (let row = 0; row < n - 1; row++) {
    for (let col = 0; col < n - 1; col++) {
      const a = row * n + col;
      const b = a + n;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), half * Math.SQRT2);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;

  let heights: Float32Array | null = null;
  let on = true;
  const apply = (): void => {
    const position = geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < n * n; i++) position.setY(i, on && heights ? (heights[i] as number) : 0);
    position.needsUpdate = true;
    geometry.computeVertexNormals();
  };
  void terrainHeights().then((heightAt) => {
    heights = new Float32Array(n * n);
    for (let row = 0; row < n; row++) {
      for (let col = 0; col < n; col++) {
        const x = lines[col] as number;
        const z = lines[row] as number;
        if (Math.abs(x) > TERRAIN_EXTENT || Math.abs(z) > TERRAIN_EXTENT) continue;
        heights[row * n + col] = heightAt(x, z);
      }
    }
    apply();
  });
  return {
    mesh,
    setRelief(value: boolean): void {
      if (value === on) return;
      on = value;
      apply();
    },
  };
}
