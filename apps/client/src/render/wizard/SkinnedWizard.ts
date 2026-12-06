import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import baculoUrl from '../../assets/modelos/baculo.glb?url';
import chamanUrl from '../../assets/modelos/chaman.glb?url';
import erranteUrl from '../../assets/modelos/errante.glb?url';
import sombreroUrl from '../../assets/modelos/sombrero.glb?url';
import { shared } from '../dispose';
import { addRimLight } from './rim';

/**
 * Los hechiceros hechos en Meshy, con esqueleto y animaciones de verdad (ver
 * `scripts/mago-3d.py`). Cada uno es una Ropa completa del Vestidor; las demás siguen armándose
 * en código. Todos comparten el esqueleto y las animaciones del Errante, el primero.
 *
 * Presupuesto por mago para que no baje la fluidez: unos 4.500 triángulos, una sola malla y un
 * solo material (una llamada de dibujo, más su sombra), una textura de 1024 y 50 huesos.
 */
const MODELS: Readonly<Record<string, string>> = {
  errante: erranteUrl,
  'chaman-3d': chamanUrl,
};

/** Las Ropas que son un modelo de Meshy. */
export const SKINNED_OUTFITS: ReadonlySet<string> = new Set(Object.keys(MODELS));

/**
 * Los accesorios rígidos de Meshy (un báculo, un sombrero…): Meshy los entrega de 1 m de alto y
 * aquí se les da su tamaño y su lugar. Van pegados a la cabeza, o junto a la mano y siempre
 * derechos (un báculo pegado a la mano giraba con la muñeca y quedaba como lanza al lanzar).
 */
interface AccessoryPlace {
  readonly url: string;
  readonly at: 'cabeza' | 'mano';
  /** Metros de alto. */
  readonly size: number;
  /** Cuánto sube sobre el hueso de la cabeza; en la mano, dónde se toma (0 abajo, 1 arriba). */
  readonly lift: number;
  /** Toma el color de la ropa, como la túnica. */
  readonly tinted: boolean;
}

/** Por id de pieza del Vestidor (Cabeza o Foco). */
const ACCESSORIES: Readonly<Record<string, AccessoryPlace>> = {
  sombrero: { url: sombreroUrl, at: 'cabeza', size: 0.58, lift: 0.3, tinted: true },
  baculo: { url: baculoUrl, at: 'mano', size: 1.7, lift: 0.4, tinted: false },
};
const accessoryMeshes = new Map<string, THREE.Mesh>();

/** Lo del Vestidor que usa un modelo de Meshy. */
export interface SkinnedLook {
  readonly outfit: string;
  readonly robe: string;
  readonly headwear: string;
  readonly focus: string;
}

/** El modelo de Meshy mide 1,9 m; los magos del juego, unos 2 m con la cabeza. */
const MODEL_SCALE = 1.05;

/** Cómo suelta el hechizo: empujón al frente, golpe al suelo o brazos al cielo. */
export type CastGesture = 'soltar' | 'suelo' | 'alzar';

/** Lo que dice la partida en cada cuadro; el modelo elige y mezcla sus animaciones con esto. */
export interface SkinnedPose {
  /** 0 quieto, 1 a toda velocidad. */
  readonly moving: number;
  readonly channeling: boolean;
  readonly alive: boolean;
}

/** Las animaciones del Errante, que usan todas las Ropas de Meshy. */
interface Clips {
  /** Las de caminar, divididas en piernas y torso para lanzar mientras se camina. */
  readonly lower: Readonly<Record<BaseClip, THREE.AnimationClip>>;
  readonly upper: Readonly<Record<BaseClip, THREE.AnimationClip>>;
  /** Torso solo: tejer, soltar y recibir golpes no frenan las piernas. */
  readonly overlays: Readonly<Record<OverlayClip, THREE.AnimationClip>>;
  readonly death: THREE.AnimationClip;
}

type BaseClip = 'quieto' | 'caminar' | 'correr';
type OverlayClip = 'canalizar' | CastGesture | 'golpe';
const BASE_CLIPS: readonly BaseClip[] = ['quieto', 'caminar', 'correr'];
const OVERLAY_CLIPS: readonly OverlayClip[] = ['canalizar', 'soltar', 'suelo', 'alzar', 'golpe'];

/** Huesos del torso para arriba (los nombres de Mixamo pierden los dos puntos al cargarse). */
const UPPER_BONES = /Spine|Neck|Head|Shoulder|Arm|Hand/;

let clips: Clips | null = null;
const scenes = new Map<string, THREE.Object3D>();
let loading: Promise<boolean> | null = null;

/**
 * Empieza a bajar los modelos (el Errante, con las animaciones, pesa unos 730 kB; cada Ropa más,
 * unos 420 kB). Se llama al abrir el juego: cuando alguien entra a una partida o al Vestidor ya
 * están listos. Si uno no llega, ese mago se arma en código como antes.
 */
export function preloadSkinnedWizard(): Promise<boolean> {
  loading ??= (async () => {
    const loader = new GLTFLoader();
    const results = await Promise.allSettled([
      ...Object.entries(MODELS).map(async ([outfit, url]) => {
        const gltf = await loader.loadAsync(url);
        if (gltf.animations.length > 0) clips = prepareClips(gltf.animations);
        scenes.set(outfit, shareResources(gltf.scene));
      }),
      ...Object.entries(ACCESSORIES).map(async ([piece, place]) => {
        const gltf = await loader.loadAsync(place.url);
        let mesh: THREE.Mesh | null = null;
        shareResources(gltf.scene).traverse((object) => {
          if ((object as THREE.Mesh).isMesh) mesh = object as THREE.Mesh;
        });
        if (mesh) accessoryMeshes.set(piece, mesh);
      }),
    ]);
    return results.every((result) => result.status === 'fulfilled');
  })();
  return loading;
}

/**
 * Cuántos Errantes se movieron en el último cuadro y el máximo desde `resetSkinnedPeak`: va al
 * informe de cuadros de la partida, para comparar la fluidez con y sin ellos.
 */
let moved = 0;
let peak = 0;

export function resetSkinnedPeak(): void {
  moved = 0;
  peak = 0;
}

/** Cierra un cuadro de partida (lo llama `Diagnostics`). */
export function countSkinnedFrame(): void {
  peak = Math.max(peak, moved);
  moved = 0;
}

export function skinnedPeak(): number {
  return peak;
}

/** Cuántos modelos ya bajaron (el retrato del menú se vuelve a armar cuando cambia). */
export function skinnedWizardsLoaded(): number {
  return clips ? scenes.size : 0;
}

function prepareClips(source: readonly THREE.AnimationClip[]): Clips {
  const byName = new Map(source.map((clip) => [clip.name, clip]));
  const get = (name: string): THREE.AnimationClip => {
    const clip = byName.get(name);
    if (!clip) throw new Error(`Falta la animación ${name} en errante.glb`);
    return clip;
  };
  const part = (clip: THREE.AnimationClip, upper: boolean): THREE.AnimationClip =>
    new THREE.AnimationClip(
      `${clip.name}-${upper ? 'torso' : 'piernas'}`,
      clip.duration,
      clip.tracks.filter((track) => UPPER_BONES.test(track.name) === upper),
    );
  const record = <K extends string>(
    keys: readonly K[],
    make: (key: K) => THREE.AnimationClip,
  ): Record<K, THREE.AnimationClip> =>
    Object.fromEntries(keys.map((key) => [key, make(key)])) as Record<K, THREE.AnimationClip>;

  return {
    lower: record(BASE_CLIPS, (name) => part(get(name), false)),
    upper: record(BASE_CLIPS, (name) => part(get(name), true)),
    overlays: record(OVERLAY_CLIPS, (name) => part(get(name), true)),
    death: get('caer'),
  };
}

/** Los magos con la misma Ropa comparten malla y textura: al quitar uno no se liberan. */
function shareResources(scene: THREE.Object3D): THREE.Object3D {
  scene.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    shared(mesh.geometry);
    const material = mesh.material as THREE.MeshStandardMaterial;
    if (material.map) shared(material.map);
  });
  return scene;
}

/**
 * Tiñe la túnica con el color elegido en el Vestidor. La textura de Meshy trae la tela en gris
 * beige: lo poco saturado y claro es tela y toma el color; la piel, el cuero y el pelo quedan
 * como vienen. Se calcula en el sombreado, sin una segunda textura.
 */
function addRobeTint(material: THREE.MeshStandardMaterial, robe: THREE.Color): void {
  const previous = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    previous.call(material, shader, renderer);
    shader.uniforms.robeTint = { value: robe };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 robeTint;')
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        {
          vec3 base = diffuseColor.rgb;
          float high = max(base.r, max(base.g, base.b));
          float chroma = (high - min(base.r, min(base.g, base.b))) / max(high, 0.001);
          float cloth = clamp((0.62 - chroma) / 0.1, 0.0, 1.0) * clamp((high - 0.07) / 0.06, 0.0, 1.0);
          float shade = dot(base, vec3(0.299, 0.587, 0.114)) / 0.21;
          diffuseColor.rgb = mix(base, robeTint * shade, cloth);
        }`,
      );
  };
  // Un solo programa para todos los Errantes: solo cambian los valores.
  material.customProgramCacheKey = () => 'wizard-skinned';
}

export class SkinnedWizard {
  readonly root: THREE.Object3D;
  readonly mesh: THREE.SkinnedMesh;
  /** El cuerpo y sus accesorios: con Velo todos pasan a humo. */
  readonly meshes: THREE.Mesh[];
  /** El báculo va junto a la mano y derecho: se recoloca en cada cuadro. */
  private held: {
    readonly mesh: THREE.Mesh;
    readonly hand: THREE.Object3D;
    readonly lift: number;
  } | null = null;
  readonly material: THREE.MeshStandardMaterial;
  private readonly mixer: THREE.AnimationMixer;
  private readonly lower: Record<BaseClip, THREE.AnimationAction>;
  private readonly upper: Record<BaseClip, THREE.AnimationAction>;
  private readonly overlays: Record<OverlayClip, THREE.AnimationAction>;
  private readonly death: THREE.AnimationAction;
  /** El gesto del torso que manda ahora (tejer, soltar o un golpe) y el que se va apagando. */
  private overlay: THREE.AnimationAction | null = null;
  private fading: THREE.AnimationAction | null = null;
  /** De 0 (todo el gesto anterior) a 1 (todo el nuevo). */
  private overlayMix = 1;
  /** Cuánto manda el gesto sobre el torso de caminar. */
  private overlayWeight = 0;
  private wasChanneling = false;
  private dying = false;

  /** `null` si el modelo todavía no bajó: el mago se arma en código. */
  static create(
    look: SkinnedLook,
    teamColor: THREE.Color,
    rimStrength: number,
  ): SkinnedWizard | null {
    const scene = scenes.get(look.outfit);
    return clips && scene ? new SkinnedWizard(scene, clips, look, teamColor, rimStrength) : null;
  }

  private constructor(
    scene: THREE.Object3D,
    model: Clips,
    look: SkinnedLook,
    teamColor: THREE.Color,
    rimStrength: number,
  ) {
    const robe = new THREE.Color(look.robe);
    this.root = cloneSkinned(scene);
    this.root.scale.setScalar(MODEL_SCALE);
    let found: THREE.SkinnedMesh | null = null;
    this.root.traverse((object) => {
      if ((object as THREE.SkinnedMesh).isSkinnedMesh) found = object as THREE.SkinnedMesh;
    });
    if (!found) throw new Error('Un modelo de Meshy no trae una malla con esqueleto');
    this.mesh = found;
    this.material = (this.mesh.material as THREE.MeshStandardMaterial).clone();
    addRimLight(this.material, teamColor, rimStrength);
    addRobeTint(this.material, robe);
    this.mesh.material = this.material;
    this.mesh.castShadow = true;
    // Al caer se aleja de su caja de reposo: sin esto desaparecería cerca del borde de la pantalla.
    this.mesh.frustumCulled = false;
    this.meshes = [this.mesh];
    for (const piece of [look.headwear, look.focus]) {
      const place = ACCESSORIES[piece];
      const source = accessoryMeshes.get(piece);
      if (place && source) this.attach(source, place, robe, teamColor, rimStrength);
    }

    this.mixer = new THREE.AnimationMixer(this.root);
    const start = (clip: THREE.AnimationClip): THREE.AnimationAction => {
      const action = this.mixer.clipAction(clip);
      action.play();
      action.setEffectiveWeight(0);
      return action;
    };
    this.lower = mapRecord(model.lower, start);
    this.upper = mapRecord(model.upper, start);
    this.overlays = mapRecord(model.overlays, (clip) => this.mixer.clipAction(clip));
    this.overlays.canalizar.setLoop(THREE.LoopPingPong, Infinity);
    for (const name of ['soltar', 'suelo', 'alzar', 'golpe'] as const) {
      this.overlays[name].setLoop(THREE.LoopOnce, 1);
      this.overlays[name].clampWhenFinished = true;
    }
    this.death = this.mixer.clipAction(model.death);
    this.death.setLoop(THREE.LoopOnce, 1);
    this.death.clampWhenFinished = true;
  }

  private attach(
    source: THREE.Mesh,
    place: AccessoryPlace,
    robe: THREE.Color,
    teamColor: THREE.Color,
    rimStrength: number,
  ): void {
    const material = (source.material as THREE.MeshStandardMaterial).clone();
    addRimLight(material, teamColor, rimStrength);
    if (place.tinted) addRobeTint(material, robe);
    const mesh = new THREE.Mesh(source.geometry, material);
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    this.meshes.push(mesh);
    const bone = this.root.getObjectByName(
      place.at === 'cabeza' ? 'mixamorigHead' : 'mixamorigRightHand',
    );
    if (!bone) return;
    if (place.at === 'mano') {
      mesh.scale.setScalar(place.size / MODEL_SCALE);
      this.root.add(mesh);
      this.held = { mesh, hand: bone, lift: (0.5 - place.lift) * (place.size / MODEL_SCALE) };
      return;
    }
    // Pegado a la cabeza: los huesos de Meshy vienen girados, así que se endereza contra la pose
    // de reposo; después se inclina con la cabeza.
    this.root.updateMatrixWorld(true);
    const turn = bone.getWorldQuaternion(new THREE.Quaternion()).invert();
    const scale = bone.getWorldScale(new THREE.Vector3()).x;
    mesh.quaternion.copy(turn);
    mesh.position.set(0, place.lift, 0).applyQuaternion(turn).divideScalar(scale);
    mesh.scale.setScalar(place.size / scale);
    bone.add(mesh);
  }

  /** Lleva el báculo a la mano, derecho, después de mover el esqueleto. */
  private placeHeld(): void {
    const held = this.held;
    if (!held) return;
    held.hand.updateWorldMatrix(true, false);
    held.hand.getWorldPosition(held.mesh.position);
    this.root.worldToLocal(held.mesh.position);
    held.mesh.position.y += held.lift;
  }

  /** Suelta el hechizo con el gesto que le corresponde. */
  release(gesture: CastGesture): void {
    if (!this.dying) this.show(gesture);
  }

  /** Un golpe de verdad: se encoge, salvo que esté tejiendo o soltando (eso no se interrumpe). */
  hit(): void {
    if (!this.dying && (this.overlay === null || this.overlay === this.overlays.golpe)) {
      this.show('golpe');
    }
  }

  update(deltaSeconds: number, pose: SkinnedPose): void {
    moved += 1;
    if (!pose.alive) {
      if (!this.dying) {
        this.dying = true;
        this.death.reset().play();
      }
      this.setBase(0, 0);
      this.setOverlay(0);
      this.death.setEffectiveWeight(1);
      this.mixer.update(deltaSeconds);
      this.placeHeld();
      return;
    }
    if (this.dying) {
      this.dying = false;
      this.death.stop();
      this.overlay = null;
      this.fading = null;
    }

    if (pose.channeling && !this.wasChanneling) this.show('canalizar');
    this.wasChanneling = pose.channeling;

    // El gesto se apaga solo al terminar; tejer dura lo que dure el tejido.
    const current = this.overlay;
    const finished =
      current !== null &&
      (current === this.overlays.canalizar ? !pose.channeling : current.paused || !current.enabled);
    const target = current && !finished ? 1 : 0;
    const rate = target > this.overlayWeight ? 12 : 4;
    this.overlayWeight += (target - this.overlayWeight) * Math.min(1, deltaSeconds * rate);
    this.overlayMix = Math.min(1, this.overlayMix + deltaSeconds * 10);
    if (this.overlayMix >= 1 && this.fading) {
      this.fading.stop();
      this.fading = null;
    }
    if (finished && this.overlayWeight < 0.01) {
      current.stop();
      this.overlay = null;
      this.overlayWeight = 0;
    }

    // Quieto, caminando (lento, con Lentitud) o corriendo.
    const idle = Math.max(0, 1 - pose.moving * 2.5);
    const run = Math.max(0, Math.min(1, pose.moving * 2.5 - 1.2));
    this.setBase(idle, run);
    const pace = Math.max(0.7, pose.moving * 1.15);
    for (const name of ['caminar', 'correr'] as const) {
      this.lower[name].timeScale = pace;
      this.upper[name].timeScale = pace;
    }
    this.setOverlay(this.overlayWeight);
    this.death.setEffectiveWeight(0);
    this.mixer.update(deltaSeconds);
    this.placeHeld();
  }

  private show(name: OverlayClip): void {
    const next = this.overlays[name];
    if (this.fading && this.fading !== next) this.fading.stop();
    this.fading = this.overlay && this.overlay !== next ? this.overlay : null;
    this.overlayMix = this.fading ? 0 : 1;
    this.overlay = next;
    next.reset().play();
  }

  private setBase(idle: number, run: number): void {
    const walk = Math.max(0, 1 - idle - run);
    const torso = 1 - this.overlayWeight;
    const weights: Record<BaseClip, number> = { quieto: idle, caminar: walk, correr: run };
    for (const name of BASE_CLIPS) {
      this.lower[name].setEffectiveWeight(this.dying ? 0 : weights[name]);
      this.upper[name].setEffectiveWeight(this.dying ? 0 : weights[name] * torso);
    }
  }

  private setOverlay(weight: number): void {
    this.overlay?.setEffectiveWeight(weight * this.overlayMix);
    this.fading?.setEffectiveWeight(weight * (1 - this.overlayMix));
  }

  dispose(): void {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.root);
  }
}

function mapRecord<K extends string, A, B>(source: Readonly<Record<K, A>>, map: (value: A) => B) {
  return Object.fromEntries(
    Object.entries(source).map(([key, value]) => [key, map(value as A)]),
  ) as Record<K, B>;
}
