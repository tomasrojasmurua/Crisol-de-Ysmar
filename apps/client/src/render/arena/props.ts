import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import acantiladoUrl from '../../assets/arena/acantilado.glb?url';
import altarUrl from '../../assets/arena/altar.glb?url';
import arbolJunglaUrl from '../../assets/arena/arbol-jungla-2.glb?url';
import arbolTorcidoUrl from '../../assets/arena/arbol-torcido-2.glb?url';
import arcoUrl from '../../assets/arena/arco.glb?url';
import braseroUrl from '../../assets/arena/brasero.glb?url';
import farolUrl from '../../assets/arena/farol.glb?url';
import helechosUrl from '../../assets/arena/helechos.glb?url';
import murallaUrl from '../../assets/arena/muralla.glb?url';
import muroUrl from '../../assets/arena/muro.glb?url';
import muroBUrl from '../../assets/arena/muro-b.glb?url';
import muroCUrl from '../../assets/arena/muro-c.glb?url';
import ofrendasUrl from '../../assets/arena/ofrendas.glb?url';
import pilarRotoUrl from '../../assets/arena/pilar-roto.glb?url';
import rocasUrl from '../../assets/arena/rocas.glb?url';
import rocasBUrl from '../../assets/arena/rocas-b.glb?url';
import { shared } from '../dispose';
import { uploadEarly } from '../earlyUpload';
import { matte } from './matte';

/**
 * Las piezas del escenario hechas en Meshy (ver `docs/arte/arena.md` y `scripts/pieza-3d.py`):
 * en metros, apoyadas en el suelo y mirando hacia +Z. Los árboles traen dos partes, `tronco` y
 * `copa`; las demás, una sola con el nombre de la pieza.
 */
const URLS = {
  acantilado: acantiladoUrl,
  altar: altarUrl,
  'arbol-jungla-2': arbolJunglaUrl,
  'arbol-torcido-2': arbolTorcidoUrl,
  arco: arcoUrl,
  brasero: braseroUrl,
  farol: farolUrl,
  helechos: helechosUrl,
  muro: muroUrl,
  'muro-b': muroBUrl,
  'muro-c': muroCUrl,
  muralla: murallaUrl,
  ofrendas: ofrendasUrl,
  'pilar-roto': pilarRotoUrl,
  rocas: rocasUrl,
  'rocas-b': rocasBUrl,
} as const;

export type PropName = keyof typeof URLS;

/**
 * Las piezas horneadas desde el modelo de Meshy (`scripts/pieza-horneada.py`): traen mapa normal.
 * Su material nace con uno plano, así el sombreador ya es el definitivo.
 */
const BAKED: ReadonlySet<PropName> = new Set<PropName>([
  'arbol-jungla-2',
  'arbol-torcido-2',
  'farol',
  'muralla',
  'acantilado',
  'altar',
  'ofrendas',
]);

interface PropData {
  readonly parts: ReadonlyMap<string, THREE.BufferGeometry>;
  readonly texture: THREE.Texture;
  /** El mapa normal horneado (piezas de `scripts/pieza-horneada.py`), si trae. */
  readonly normal: { readonly map: THREE.Texture; readonly scale: THREE.Vector2 } | null;
}

const pending = new Map<PropName, Promise<PropData | null>>();
let loader: GLTFLoader | null = null;

/** Baja una pieza (una sola vez). Null si no se pudo: queda la de polígonos simples. */
function loadProp(name: PropName): Promise<PropData | null> {
  const running = pending.get(name);
  if (running) return running;
  loader ??= new GLTFLoader();
  const done = loader.loadAsync(URLS[name]).then(
    (gltf) => {
      const parts = new Map<string, THREE.BufferGeometry>();
      let texture: THREE.Texture | null = null;
      let normal: PropData['normal'] = null;
      gltf.scene.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        parts.set(object.name, shared(object.geometry as THREE.BufferGeometry));
        const source = object.material as THREE.MeshStandardMaterial;
        texture ??= source.map;
        if (!normal && source.normalMap) {
          // La escala ya viene corregida por el cargador (sin tangentes, la y va al revés).
          normal = { map: shared(source.normalMap), scale: source.normalScale.clone() };
        }
      });
      if (!texture) return null;
      const map = shared(texture as THREE.Texture);
      uploadEarly(map);
      if (normal) uploadEarly((normal as NonNullable<PropData['normal']>).map);
      return { parts, texture: map, normal };
    },
    () => null,
  );
  pending.set(name, done);
  return done;
}

/**
 * Una textura de 1×1 mientras baja la de verdad: el material nace con mapa, así su sombreador ya
 * es el definitivo y se compila en el menú con todo lo demás. Cambiar de textura después no
 * recompila nada.
 */
let placeholder: THREE.DataTexture | null = null;
function placeholderMap(): THREE.Texture {
  if (!placeholder) {
    placeholder = shared(new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1));
    placeholder.needsUpdate = true;
  }
  return placeholder;
}

/** Un mapa normal plano de 1×1 (sin relieve) mientras baja el de verdad. */
let flat: THREE.DataTexture | null = null;
function flatNormal(): THREE.Texture {
  if (!flat) {
    flat = shared(new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1));
    flat.needsUpdate = true;
  }
  return flat;
}

/** Una geometría vacía con los mismos atributos que las piezas: no dibuja nada mientras baja. */
function emptyGeometry(): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([], 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute([], 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute([], 2));
  return geometry;
}

/** Dónde va cada copia de una pieza y con qué tono (el tono multiplica la textura). */
export interface PropPlacement {
  readonly matrix: THREE.Matrix4;
  readonly tint?: THREE.Color;
}

/**
 * Todas las copias de una parte de una pieza en una sola llamada de dibujo. Mientras la pieza
 * baja no dibuja nada y `fallback` (las piezas de polígonos simples de antes) sigue a la vista;
 * al llegar, se esconde `fallback`. Si la pieza no baja, queda `fallback`.
 */
export function propMesh(
  name: PropName,
  part: string,
  placements: readonly PropPlacement[],
  options: {
    readonly fallback?: readonly THREE.Object3D[];
    readonly castShadow?: boolean;
    readonly doubleSided?: boolean;
    readonly onMaterial?: (material: THREE.MeshLambertMaterial) => void;
  } = {},
): THREE.InstancedMesh {
  const material = matte({
    map: placeholderMap(),
    side: options.doubleSided ? THREE.DoubleSide : THREE.FrontSide,
    ...(BAKED.has(name) ? { normalMap: flatNormal() } : {}),
  });
  options.onMaterial?.(material);
  const mesh = new THREE.InstancedMesh(emptyGeometry(), material, Math.max(1, placements.length));
  placements.forEach((placement, i) => {
    mesh.setMatrixAt(i, placement.matrix);
    mesh.setColorAt(i, placement.tint ?? WHITE);
  });
  mesh.name = `${name}:${part}`;
  mesh.count = placements.length;
  mesh.castShadow = options.castShadow ?? true;
  mesh.receiveShadow = true;
  mesh.userData.originals = placements.map((p) => p.matrix.clone());
  void loadProp(name).then((data) => {
    const geometry = data?.parts.get(part);
    if (!data || !geometry) return;
    mesh.geometry.dispose();
    mesh.geometry = geometry;
    // El volumen de todas las copias juntas, para que three.js sepa cuándo no dibujarlas.
    mesh.computeBoundingSphere();
    material.map = data.texture;
    if (BAKED.has(name) && data.normal) {
      material.normalMap = data.normal.map;
      material.normalScale.copy(data.normal.scale);
    }
    for (const object of options.fallback ?? []) object.visible = false;
  });
  return mesh;
}

const WHITE = new THREE.Color('#ffffff');

/**
 * Reparte las copias en tajadas alrededor del centro del mapa, cada una en su propia malla.
 * Una malla instanciada se dibuja entera si cualquier copia está a la vista: con los 120
 * árboles en una sola, se dibujaban todos aunque la cámara viera un tercio. Por tajadas, three.js
 * descarta las que quedan fuera de cuadro; cuesta una llamada de dibujo por tajada visible.
 */
export function bySector<T>(
  items: readonly T[],
  at: (item: T) => { x: number; z: number },
  sectors: number,
): T[][] {
  const groups: T[][] = Array.from({ length: sectors }, () => []);
  for (const item of items) {
    const { x, z } = at(item);
    const turn = (Math.atan2(z, x) + Math.PI) / (Math.PI * 2);
    groups[Math.min(sectors - 1, Math.floor(turn * sectors))]?.push(item);
  }
  return groups.filter((group) => group.length > 0);
}

/** Un número entre 0 y 1 fijo para cada lugar y cada uso: la misma variación en cada partida. */
export function placeHash(x: number, z: number, salt: number): number {
  const v = Math.sin(x * 12.9898 + z * 78.233 + salt * 37.719) * 43758.5453;
  return v - Math.floor(v);
}
