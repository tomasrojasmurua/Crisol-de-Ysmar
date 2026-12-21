import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import abisalUrl from '../../assets/modelos/abisal.glb?url';
import ancianoUrl from '../../assets/modelos/anciano.glb?url';
import archivistaUrl from '../../assets/modelos/archivista.glb?url';
import brasasUrl from '../../assets/modelos/brasas.glb?url';
import chamanUrl from '../../assets/modelos/chaman.glb?url';
import cuervoUrl from '../../assets/modelos/cuervo.glb?url';
import elfaUrl from '../../assets/modelos/elfa.glb?url';
import erranteUrl from '../../assets/modelos/errante.glb?url';
import estelarUrl from '../../assets/modelos/estelar.glb?url';
import faroleroUrl from '../../assets/modelos/farolero.glb?url';
import herreroUrl from '../../assets/modelos/herrero.glb?url';
import lagartoUrl from '../../assets/modelos/lagarto.glb?url';
import micelioUrl from '../../assets/modelos/micelio.glb?url';
import polillaUrl from '../../assets/modelos/polilla.glb?url';
import profetaUrl from '../../assets/modelos/profeta.glb?url';
import sapoUrl from '../../assets/modelos/sapo.glb?url';
import sombreroUrl from '../../assets/modelos/sombrero.glb?url';
import { shared } from '../dispose';
import { uploadEarly } from '../earlyUpload';
import { addRimLight, type WizardLighting } from './rim';

/**
 * Los hechiceros hechos en Meshy, con esqueleto y animaciones de verdad (ver
 * `scripts/mago-3d.py`). Cada uno es una Ropa completa del Vestidor (`OUTFITS` en
 * `content/appearance.ts`) y todos comparten el esqueleto y las animaciones del Errante, el
 * primero. Para sumar uno: su archivo aquí y su entrada en `OUTFITS`.
 *
 * Presupuesto por mago para que no baje la fluidez: unos 4.500 triángulos, una sola malla y un
 * solo material (una llamada de dibujo, más su sombra), una textura de 1024 y 50 huesos.
 */
const MODELS: Readonly<Record<string, string>> = {
  errante: erranteUrl,
  'chaman-3d': chamanUrl,
  lagarto: lagartoUrl,
  polilla: polillaUrl,
  elfa: elfaUrl,
  abisal: abisalUrl,
  profeta: profetaUrl,
  estelar: estelarUrl,
  micelio: micelioUrl,
  sapo: sapoUrl,
  brasas: brasasUrl,
  farolero: faroleroUrl,
  herrero: herreroUrl,
  cuervo: cuervoUrl,
  sombrero: sombreroUrl,
  archivista: archivistaUrl,
  anciano: ancianoUrl,
};

/** El modelo que se usa si una Ropa no tiene el suyo (por ejemplo, uno nuevo que este celular no conoce). */
const FALLBACK_OUTFIT = 'errante';

/**
 * Más allá de esta distancia a la cámara (en metros) las animaciones se calculan un cuadro sí y
 * otro no: a esa distancia no se nota y en los todos contra todos de 6 ahorra la mitad del
 * trabajo de los esqueletos lejanos.
 */
const FAR_ANIMATION_DISTANCE = 16;

/** Lo del Vestidor que usa un modelo de Meshy. */
export interface SkinnedLook {
  readonly outfit: string;
  readonly robe: string;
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
/** Lo que está bajando, por Ropa. */
const pending = new Map<string, Promise<boolean>>();
/** Cuándo falló la última descarga de cada Ropa, para no reintentar en cada cuadro. */
const failedAt = new Map<string, number>();
const RETRY_MS = 5000;
let loader: GLTFLoader | null = null;
/** Si ya se suben las texturas al bajar (ver `uploadTexturesWith`). */
let uploading = false;

/**
 * Desde ahora, la textura de cada hechicero se sube a la tarjeta gráfica al bajar, y no en el
 * primer cuadro en que se dibuja: así un modelo que llega no traba ese cuadro de la partida.
 * Hace fila con las demás (ver `render/earlyUpload.ts`) para no trabar el menú.
 */
export function uploadTexturesWith(): void {
  uploading = true;
  for (const scene of scenes.values()) upload(scene);
}

function upload(scene: THREE.Object3D): void {
  if (!uploading) return;
  scene.traverse((object) => {
    const map = ((object as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined)?.map;
    if ((object as THREE.Mesh).isMesh && map) uploadEarly(map);
  });
}

/**
 * Baja un hechicero (el Errante trae las animaciones de todos). Cada uno se pide recién cuando
 * hace falta: al abrir el juego solo el Errante y el tuyo, en el Vestidor el que eliges y en
 * partida los de los rivales. Bajar los 12 al abrir (unos 5 MB) atrasaba el menú en el celular.
 */
function loadOutfit(outfit: string): Promise<boolean> {
  if (scenes.has(outfit)) return Promise.resolve(true);
  const url = MODELS[outfit];
  if (!url) return Promise.resolve(false);
  const running = pending.get(outfit);
  if (running) return running;
  if (performance.now() - (failedAt.get(outfit) ?? Number.NEGATIVE_INFINITY) < RETRY_MS) {
    return Promise.resolve(false);
  }
  loader ??= new GLTFLoader();
  const done = loader.loadAsync(url).then(
    (gltf) => {
      if (gltf.animations.length > 0) clips = prepareClips(gltf.animations);
      scenes.set(outfit, shareResources(gltf.scene));
      upload(gltf.scene);
      pending.delete(outfit);
      return true;
    },
    () => {
      // Sin señal: se vuelve a pedir más tarde (lo pide `WizardView`).
      pending.delete(outfit);
      failedAt.set(outfit, performance.now());
      return false;
    },
  );
  pending.set(outfit, done);
  return done;
}

/**
 * Baja el Errante (con las animaciones, unos 730 kB) y los hechiceros de `outfits` (unos 420 kB
 * cada uno). Si uno no llega, ese mago usa el Errante; mientras ni el Errante bajó, se ve solo
 * su anillo y el modelo aparece apenas llega (ver `WizardView`).
 */
export async function preloadSkinnedWizard(outfits: readonly string[] = []): Promise<boolean> {
  const results = await Promise.all([FALLBACK_OUTFIT, ...outfits].map(loadOutfit));
  return results.every(Boolean);
}

/** Pausa entre un hechicero y el siguiente al bajarlos de fondo. */
const BACKGROUND_GAP_MS = 1500;
/** Cada cuánto se vuelve a mirar si ya se puede seguir bajando (en partida no se baja nada). */
const BACKGROUND_WAIT_MS = 4000;

/**
 * Baja de a uno, en los ratos libres y nunca en partida, los hechiceros que faltan. Así casi
 * nunca hay que bajar uno en plena pelea (con el Errante puesto mientras, un cambio a la vista y
 * un tirón al subir su textura): el 6 de diciembre, en un todos contra todos de 6, bajaban 3 a 5
 * en los primeros segundos de cada partida. `canWork` dice si ahora se puede (en el menú, sí).
 */
export function preloadEveryWizard(canWork: () => boolean, delayMs = 0): void {
  const missing = Object.keys(MODELS).filter((outfit) => !scenes.has(outfit));
  const next = (): void => {
    if (!canWork()) {
      setTimeout(next, BACKGROUND_WAIT_MS);
      return;
    }
    let outfit = missing.shift();
    while (outfit && scenes.has(outfit)) outfit = missing.shift();
    if (!outfit) return;
    const chosen = outfit;
    whenIdle(() => {
      // Si uno falla (sin señal), se sigue con el resto: en partida se vuelve a pedir si hace falta.
      void loadOutfit(chosen).then(() => setTimeout(next, BACKGROUND_GAP_MS));
    });
  };
  setTimeout(next, delayMs);
}

/** Corre `task` cuando el navegador esté libre (Safari no sabe avisar: un rato después). */
function whenIdle(task: () => void): void {
  if (typeof requestIdleCallback === 'function') requestIdleCallback(task, { timeout: 2000 });
  else setTimeout(task, 100);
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

/**
 * Los magos con la misma Ropa comparten malla y textura: al quitar uno no se liberan. La esfera
 * que decide si el mago está en pantalla se calcula una sola vez, sobre la pose de reposo y con
 * holgura para los brazos en alto y la caída (calcularla con los huesos, como haría three.js,
 * recorre todos los vértices de cada mago nuevo).
 */
function shareResources(scene: THREE.Object3D): THREE.Object3D {
  scene.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    shared(mesh.geometry);
    const material = mesh.material as THREE.MeshStandardMaterial;
    if (material.map) shared(material.map);
    if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) {
      mesh.geometry.computeBoundingSphere();
      const sphere = mesh.geometry.boundingSphere?.clone() ?? new THREE.Sphere();
      sphere.radius *= 1.8;
      (mesh as THREE.SkinnedMesh).boundingSphere = sphere;
      addRobeMask(mesh as THREE.SkinnedMesh);
    }
  });
  return scene;
}

/** Huesos cuya piel nunca es ropa: la cabeza y las manos. */
const BARE_BONES = /Head|Neck|Hand/;

/**
 * Marca en cada vértice cuánto puede ser ropa: nada en la cabeza y las manos. Así la piel gris
 * o pálida (una elfa, un ser del abismo) no toma el color de la túnica. Se calcula una vez por
 * modelo, con los pesos de sus huesos.
 */
function addRobeMask(mesh: THREE.SkinnedMesh): void {
  const indices = mesh.geometry.getAttribute('skinIndex');
  const weights = mesh.geometry.getAttribute('skinWeight');
  const bare = mesh.skeleton.bones.map((bone) => BARE_BONES.test(bone.name));
  const mask = new Float32Array(indices.count);
  for (let v = 0; v < indices.count; v++) {
    let skin = 0;
    for (let k = 0; k < 4; k++) {
      if (bare[indices.getComponent(v, k)]) skin += weights.getComponent(v, k);
    }
    mask[v] = Math.min(1, Math.max(0, 1 - skin * 1.25));
  }
  mesh.geometry.setAttribute('robeMask', new THREE.BufferAttribute(mask, 1));
}

/**
 * Tiñe la túnica con el color elegido en el Vestidor. La textura de Meshy trae la tela en gris
 * beige: lo poco saturado y claro es tela y toma el color; el cuero y lo que cuelga de la cabeza
 * y las manos (ver `addRobeMask`) quedan como vienen. Se calcula en el sombreado, sin una segunda textura.
 */
function addRobeTint(material: THREE.MeshStandardMaterial, robe: THREE.Color): void {
  const previous = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    previous.call(material, shader, renderer);
    shader.uniforms.robeTint = { value: robe };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute float robeMask;\nvarying float vRobeMask;',
      )
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRobeMask = robeMask;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform vec3 robeTint;\nvarying float vRobeMask;',
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        {
          vec3 base = diffuseColor.rgb;
          float high = max(base.r, max(base.g, base.b));
          float chroma = (high - min(base.r, min(base.g, base.b))) / max(high, 0.001);
          float cloth = vRobeMask * clamp((0.62 - chroma) / 0.1, 0.0, 1.0) * clamp((high - 0.07) / 0.06, 0.0, 1.0);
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
  /** Lo que pasa a humo con Velo. */
  readonly meshes: THREE.Mesh[];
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

  /** Cuadros seguidos lejos de la cámara; los impares no se anima (ver `FAR_ANIMATION_DISTANCE`). */
  private farFrames = 0;
  /** El tiempo que se saltó en el cuadro sin animar, para no atrasarse. */
  private skipped = 0;

  /** `null` si todavía no bajó ningún modelo: `WizardView` vuelve a intentarlo cada cuadro. */
  static create(
    look: SkinnedLook,
    teamColor: THREE.Color,
    lighting: WizardLighting,
  ): SkinnedWizard | null {
    const own = scenes.get(look.outfit);
    // Si el suyo no bajó, se pide; mientras, va el Errante (y se cambia al llegar).
    if (!own) void loadOutfit(look.outfit);
    const scene = own ?? scenes.get(FALLBACK_OUTFIT);
    if (!clips || !scene) return null;
    const wizard = new SkinnedWizard(scene, clips, look, teamColor, lighting);
    wizard.standIn = !own && look.outfit in MODELS;
    return wizard;
  }

  /**
   * Es el Errante puesto en lugar de otro hechicero que todavía no bajaba: apenas llega el suyo,
   * `WizardView` lo cambia (si no, al elegir uno recién en el Vestidor se quedaba el Errante).
   */
  standIn = false;

  /** Si el hechicero que reemplaza ya bajó. */
  ownModelReady(outfit: string): boolean {
    return scenes.has(outfit);
  }

  private constructor(
    scene: THREE.Object3D,
    model: Clips,
    look: SkinnedLook,
    teamColor: THREE.Color,
    lighting: WizardLighting,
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
    addRimLight(this.material, teamColor, lighting);
    addRobeTint(this.material, robe);
    this.mesh.material = this.material;
    this.mesh.castShadow = true;
    // La esfera de pantalla viene calculada y holgada en el modelo (ver `shareResources`) y la
    // copia la trae: fuera de la vista el mago no se dibuja.
    this.meshes = [this.mesh];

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

  /**
   * `distance` es a la cámara: lejos, la animación avanza de a dos cuadros (ver
   * `FAR_ANIMATION_DISTANCE`).
   */
  update(deltaSeconds: number, pose: SkinnedPose, distance = 0): void {
    if (distance > FAR_ANIMATION_DISTANCE) {
      this.farFrames += 1;
      if (this.farFrames % 2 === 1) {
        this.skipped += deltaSeconds;
        return;
      }
    } else {
      this.farFrames = 0;
    }
    const delta = deltaSeconds + this.skipped;
    this.skipped = 0;
    this.animate(delta, pose);
  }

  private animate(deltaSeconds: number, pose: SkinnedPose): void {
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
    // Cada copia tiene su esqueleto, con su propia textura de huesos en la tarjeta: si no se
    // libera, quedaban 6 texturas por partida de 6 (medido el 7 de diciembre, de partida en partida).
    this.mesh.skeleton.dispose();
  }
}

function mapRecord<K extends string, A, B>(source: Readonly<Record<K, A>>, map: (value: A) => B) {
  return Object.fromEntries(
    Object.entries(source).map(([key, value]) => [key, map(value as A)]),
  ) as Record<K, B>;
}
