import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import meteorRockUrl from '../assets/hechizos/meteoro-roca.glb?url';
import burningBrambleUrl from '../assets/hechizos/zarza-ardiente.glb?url';
import { shared } from './dispose';
import { uploadEarly } from './earlyUpload';
import { paintedSolidMaterial } from './paintedMagic';

/**
 * Las piezas de Meshy de los hechizos (piloto de los Grandes): la roca del Meteoro y la zarza del
 * Anillo de zarzas. Salen de `scripts/pieza-3d.py` con su textura pintada. Mientras bajan, el
 * hechizo usa la forma que arma el código; cuando llegan, cada malla cambia sola a la de Meshy.
 */

export type SpellModelName = 'meteoro-roca' | 'zarza-ardiente';

const URLS: Record<SpellModelName, string> = {
  'meteoro-roca': meteorRockUrl,
  'zarza-ardiente': burningBrambleUrl,
};

export interface SpellModel {
  readonly geometry: THREE.BufferGeometry;
  readonly material: THREE.Material;
}

const loaded = new Map<SpellModelName, SpellModel>();
const pending = new Map<SpellModelName, Promise<SpellModel | null>>();
let loader: GLTFLoader | null = null;

/** El material de cada pieza: su textura de Meshy, con la luz en tres tonos del juego. */
function materialFor(name: SpellModelName, map: THREE.Texture): THREE.Material {
  if (name === 'meteoro-roca') {
    return paintedSolidMaterial({
      base: '#ffffff',
      rim: '#ff6a2b',
      rimStrength: 1.1,
      map,
      hotGlow: '#ff6a20',
      // Va envuelta en fuego: la piedra entera recibe su luz, si no se ve como una mancha negra
      // contra el resplandor.
      glow: '#3e180c',
    });
  }
  // La corteza de la zarza vino más clara y cálida que el resto del juego: se oscurece.
  return paintedSolidMaterial({
    base: '#8a6c5c',
    rim: '#e0541c',
    rimStrength: 0.55,
    map,
    hotGlow: '#b84a14',
  });
}

/** Baja una pieza (una sola vez). Null si no se pudo: queda la forma del código. */
export function loadSpellModel(name: SpellModelName): Promise<SpellModel | null> {
  const running = pending.get(name);
  if (running) return running;
  loader ??= new GLTFLoader();
  const done = loader.loadAsync(URLS[name]).then(
    (gltf) => {
      let model: SpellModel | null = null;
      gltf.scene.traverse((object) => {
        if (model || !(object instanceof THREE.Mesh)) return;
        const geometry = object.geometry as THREE.BufferGeometry;
        const source = object.material as THREE.MeshStandardMaterial;
        if (!source.map) return;
        if (name === 'meteoro-roca') {
          // La roca gira sobre su centro, no apoyada en el suelo como las piezas de la arena.
          geometry.computeBoundingBox();
          const center = geometry.boundingBox?.getCenter(new THREE.Vector3());
          if (center) geometry.translate(-center.x, -center.y, -center.z);
        }
        const map = shared(source.map);
        uploadEarly(map);
        model = { geometry: shared(geometry), material: materialFor(name, map) };
      });
      if (model) loaded.set(name, model);
      return model;
    },
    () => null,
  );
  pending.set(name, done);
  return done;
}

/** La pieza si ya bajó (si no, empieza a bajarla y devuelve null). */
export function spellModel(name: SpellModelName): SpellModel | null {
  const model = loaded.get(name);
  if (!model) void loadSpellModel(name);
  return model ?? null;
}

/** Empieza a bajar todas las piezas (al activar la magia pintada o en la vitrina). */
export function preloadSpellModels(): Promise<unknown> {
  return Promise.all((Object.keys(URLS) as SpellModelName[]).map(loadSpellModel));
}

/**
 * Pone la pieza de Meshy en una malla que nació con la forma del código, en cuanto baje.
 * `scale` lleva la pieza (de 1 m) al tamaño de la forma que reemplaza.
 */
export function useSpellModel(mesh: THREE.Mesh, name: SpellModelName, scale: number): void {
  const apply = (model: SpellModel | null) => {
    if (!model) return;
    mesh.geometry = model.geometry;
    mesh.material = model.material;
    mesh.userData.modelScale = scale;
    mesh.scale.multiplyScalar(scale);
  };
  const ready = loaded.get(name);
  if (ready) apply(ready);
  else void loadSpellModel(name).then(apply);
}
