import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import burningBrambleUrl from '../assets/hechizos/zarza-ardiente.glb?url';
import { shared } from './dispose';
import { uploadEarly } from './earlyUpload';
import { paintedSolidMaterial } from './paintedMagic';

/**
 * Las piezas de Meshy de los hechizos (piloto de los Grandes): por ahora, la zarza del Anillo de
 * zarzas. La roca del Meteoro se probó y quedó mejor la del código (`paintedRock.ts`): las formas
 * simples se arman en código; Meshy queda para las que el código no logra. Salen de `scripts/pieza-3d.py` con su textura pintada. Mientras bajan, el
 * hechizo usa la forma que arma el código; cuando llegan, cada malla cambia sola a la de Meshy.
 */

export type SpellModelName = 'zarza-ardiente';

const URLS: Record<SpellModelName, string> = {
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
function materialFor(map: THREE.Texture): THREE.Material {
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
        const map = shared(source.map);
        uploadEarly(map);
        model = { geometry: shared(geometry), material: materialFor(map) };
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
