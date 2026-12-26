import { createMatch, type GameRules, type Vec2, type Wizard } from '@crisol/core';
import * as THREE from 'three';
import { CameraRig } from '../camera/CameraRig';
import type { QualityName, SceneLoad } from '../game/MatchPerfLog';
import { reportProblem } from '../platform/ErrorReporter';
import { gpuInfo } from '../platform/gpuTier';
import { AdaptiveResolution } from './AdaptiveResolution';
import { AimGuide } from './AimGuide';
import { ArenaView } from './arena/ArenaView';
import { MapViews } from './arena/MapViews';
import { ZoneView } from './arena/ZoneView';
import { CreatureViews } from './CreatureViews';
import { EffectsView } from './EffectsView';
import { setEarlyUploader } from './earlyUpload';
import { Particles } from './Particles';
import { stockPaintedPools } from './paintedBolt';
import { paintedStyle } from './paintedMagic';
import { PostProcessing } from './postprocessing';
import { compileFor, ShaderWarmup } from './ShaderWarmup';
import { SpellViews, type SpellWorld } from './SpellViews';
import { prepareStatusSigns } from './StatusSigns';
import { TargetMarker } from './TargetMarker';
import { preloadVfxTextures } from './vfxTextures';
import { PORTRAIT_LIGHTING, type WizardLook, WizardView } from './WizardView';

/**
 * Tope de nitidez en celulares (pantallas táctiles). A 2 se dibujaban 1,8 veces más píxeles que
 * a 1,5 y el celular se calentaba; en una pantalla de 6 pulgadas la diferencia casi no se ve.
 */
const PHONE_MAX_PIXEL_RATIO = 1.5;
/**
 * En un Android de gama media (ver `platform/gpuTier.ts`) se parte y se queda en 1: el Galaxy A35
 * terminaba ahí en cada partida, y cada bajada de resolución en plena pelea era otro tirón.
 */
const MODEST_MAX_PIXEL_RATIO = 1;
/** Y si aun así no llega a 53 cuadros por segundo, puede bajar hasta aquí (ver `AdaptiveResolution`). */
const MODEST_MIN_PIXEL_RATIO = 0.75;
/**
 * Nitidez del Vestidor: ahí hay un solo mago quieto y el menú dibuja a 30 cuadros por segundo,
 * así que sobra para dibujar más fino que en partida (donde manda la fluidez). En un Android de
 * gama media se sube menos. Al salir del Vestidor vuelve la resolución de partida.
 */
const PREVIEW_PIXEL_RATIO = 2;
const MODEST_PREVIEW_PIXEL_RATIO = 1.5;
/**
 * Suavizado de bordes (muestras por píxel): limpia la escalera del contorno de los magos y del
 * anillo. Va en el Vestidor y, con calidad Alta, también en partida: las tarjetas de iPhone lo
 * hacen casi gratis. En partida no va en un Android de gama media (ver `platform/gpuTier.ts`),
 * donde cada pasada extra de la imagen se nota.
 */
const PREVIEW_SAMPLES = 4;
/** Chispas a la vez: la mitad en un Android de gama media (en las peleas pasaban de 800). */
const PARTICLES = 1500;
const MODEST_PARTICLES = 700;

/** Lo más que se deja de dibujar esperando los sombreadores, por si el navegador no avisa. */
const MAX_HOLD_MS = 3000;
/** A 60 cuadros, las sombras se rearman uno de cada tantos (ver `render`). */
const SHADOW_EVERY = 2;
/** Un cuadro más largo que esto (s) ya no es de 60: las sombras se rearman en cada uno. */
const SLOW_FRAME_S = 0.025;

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Un mundo de hechizos vacío, para limpiar la escena fuera de partida. */
const NO_SPELL_WORLD: SpellWorld = {
  positionOf: () => ({ x: 0, z: 0 }),
  time: 0,
  delta: 0,
  wizard: () => undefined,
  wizardPos: () => undefined,
};

/**
 * Lo que mide el mago del Vestidor (alto y ancho, en metros, con aire para el anillo del suelo) y
 * la altura de su centro. Los hechiceros de Meshy miden unos 2 m y no llevan foco en alto.
 */
const PREVIEW_HEIGHT = 2.7;
const PREVIEW_WIDTH = 1.3;
const PREVIEW_MIDDLE = 1.12;
/** Qué parte de la franja ocupa el mago: el resto queda de aire alrededor. */
const PREVIEW_FILL = 0.86;

/**
 * Todo lo 3D que no depende de una partida en particular: el renderer, la arena y los mapas,
 * la cámara, el posprocesado, las vistas compartidas (hechizos, bestias, efectos, partículas),
 * la calidad gráfica, la resolución adaptable y el mago del Vestidor.
 */
export class GameScene {
  readonly renderer: THREE.WebGLRenderer;
  readonly particles = new Particles(gpuInfo().modest ? MODEST_PARTICLES : PARTICLES);
  readonly arena: ArenaView;
  readonly scene: THREE.Scene;
  readonly zone: ZoneView;
  readonly maps: MapViews;
  readonly camera = new THREE.PerspectiveCamera(55, 1, 0.1, 400);
  private readonly backlightTarget = new THREE.Vector3();
  readonly rig: CameraRig;
  readonly post: PostProcessing;
  readonly spells: SpellViews;
  readonly creatures: CreatureViews;
  readonly effects: EffectsView;
  readonly aimGuide = new AimGuide();
  readonly targetMarker = new TargetMarker('#f3dfb0');
  /** Baja la resolución si el celular no alcanza los cuadros por segundo, y la sube si sobra. */
  readonly resolution = new AdaptiveResolution(
    window.devicePixelRatio,
    gpuInfo().modest
      ? MODEST_MAX_PIXEL_RATIO
      : window.matchMedia?.('(pointer: coarse)').matches
        ? PHONE_MAX_PIXEL_RATIO
        : undefined,
    gpuInfo().modest ? MODEST_MIN_PIXEL_RATIO : 1,
  );
  /** Compila de antemano los sombreadores de los hechizos (ver `ShaderWarmup`). */
  readonly warmup: ShaderWarmup;
  /**
   * Mientras se compilan los sombreadores tras cambiar la calidad, no se dibuja: queda el último
   * cuadro a la vista unos instantes en vez de trabar el juego entero (la partida sigue).
   */
  private holding = false;
  /** El aspecto de cada mago de la partida, para que su Señuelo se vea igual que él. */
  readonly wizardLooks = new Map<number, WizardLook>();
  /** Una luz suave sobre tu mago: en la jungla siempre se ve dónde estás. */
  private readonly lantern = new THREE.PointLight('#ffe2b0', 0, 11, 1.4);
  // Luz de estudio para el Vestidor: una principal cálida y un contraluz frío.
  private readonly previewKey = new THREE.PointLight('#ffe2bd', 0, 14, 1.4);
  private readonly previewRim = new THREE.PointLight('#9fb6ff', 0, 12, 1.4);
  /** El mago del Vestidor: quieto en el centro de la arena, girando despacio. */
  private preview: { view: WizardView; wizard: Wizard } | null = null;
  /**
   * Un mago del Vestidor que nunca se dibuja: sostiene los sombreadores compilados con las luces
   * del estudio (ver `prewarmStudio`). Sin él, cada cambio en el Vestidor (el mago se vuelve a
   * armar) liberaba el sombreador del anterior y el nuevo lo compilaba otra vez.
   */
  private studioKeeper: WizardView | null = null;
  /** Con qué calidad (`arena.lit`) se precompiló el estudio; null si todavía no. */
  private studioWarmFor: boolean | null = null;
  private menuSharp = false;
  /** Suavizado de bordes en partida: 0 en un Android de gama media (ver `PREVIEW_SAMPLES`). */
  private readonly matchSamples = gpuInfo().modest ? 0 : PREVIEW_SAMPLES;
  /** Cuánto está girado el mago del Vestidor (radianes, 0 de frente). */
  private previewTurn = 0;
  /** Cuadros dibujados, para rearmar las sombras uno de cada `SHADOW_EVERY`. */
  private shadowFrame = 0;
  /** El último tamaño aplicado al dibujo, en píxeles CSS. */
  private size = { width: 0, height: 0 };

  constructor(canvas: HTMLCanvasElement, rules: GameRules, playerId: number) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: 'high-performance',
    });
    // Revisar cada sombreador al usarlo por primera vez pide sus mensajes a la tarjeta gráfica y
    // espera la respuesta (tres esperas por sombreador): en un Android, varios milisegundos al
    // empezar la partida. En el juego publicado no se revisa; en desarrollo sí.
    this.renderer.debug.checkShaderErrors = import.meta.env.DEV;
    watchContext(canvas);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.7;
    this.renderer.shadowMap.enabled = true;
    // PCF a secas: three.js ya no tiene la variante "suave" y la cambiaba por esta recién al dibujar
    // la primera sombra. Si la partida empezaba en Liviana (sin sombras), los sombreadores quedaban
    // armados para la variante vieja y, al pasar a Alta, leían mal el mapa de sombras: el suelo y
    // los magos se veían negros o rotos.
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    // Las llamadas de dibujo se cuentan por cuadro completo (sombras y resplandor incluidos).
    this.renderer.info.autoReset = false;
    this.warmup = new ShaderWarmup(this.renderer, rules, () => this.post.sceneTarget);
    // Las imágenes de los efectos se suben a la tarjeta apenas bajan, no en plena pelea.
    setEarlyUploader(this.renderer);
    preloadVfxTextures();
    // Las señales de estado (estrellas, gotas…) también: las arma la muestra de hechizos.
    prepareStatusSigns();
    if (typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(() => {
        const { clientWidth, clientHeight } = canvas;
        if (clientWidth === this.size.width && clientHeight === this.size.height) return;
        this.resize();
        // El resto de la interfaz (el Vestidor, las etiquetas) mide al oír "resize": se le
        // avisa, porque Safari pudo haberlo mandado antes de tener las medidas nuevas.
        window.dispatchEvent(new Event('resize'));
      }).observe(canvas);
    }

    this.arena = new ArenaView(rules.arenaRadius, this.particles);
    this.scene = this.arena.scene;
    this.scene.add(this.particles.points);
    this.zone = new ZoneView(rules.arenaRadius);
    this.scene.add(this.zone.group);
    this.maps = new MapViews(this.scene, this.arena, this.zone, rules);
    this.rig = new CameraRig(this.camera);
    this.post = new PostProcessing(this.renderer, this.scene, this.camera);
    this.post.setSamples(this.matchSamples);
    this.spells = new SpellViews(this.scene, rules, this.particles, (ownerId) => {
      const look = this.wizardLooks.get(ownerId);
      return look ? new WizardView({ ...look, isPlayer: false }, rules) : null;
    });
    this.creatures = new CreatureViews(this.scene, rules);
    this.effects = new EffectsView(this.scene, this.particles, playerId);
    this.scene.add(this.aimGuide.mesh, this.targetMarker.group, this.lantern);

    this.previewKey.position.set(-1.6, 2.8, -2.6);
    this.previewRim.position.set(1.4, 2.4, 1.8);
    // Apagadas del todo fuera del Vestidor: una luz en 0 igual se calcula en cada píxel.
    this.previewKey.visible = false;
    this.previewRim.visible = false;
    this.scene.add(this.previewKey, this.previewRim);
    this.setLantern(false);
    this.resize();
  }

  /** Cambia el mapa que se dibuja (plaza en el 1v1, jungla en los equipos). */
  useRules(rules: GameRules): void {
    this.maps.apply(rules);
  }

  /** Alta: todo el ambiente. Liviana: sin sombras, luces de brasero, resplandor ni estelas. */
  applyQuality(quality: QualityName): void {
    const full = quality === 'alta';
    if (full === this.post.enabled && this.arena.lit === full) return;
    this.post.enabled = full;
    this.arena.setLight(full);
    this.spells.trailsEnabled = full;
    // Las sombras y las luces cambian el sombreador de cada material: se recompila todo. Se
    // hace sin bloquear, y mientras tanto queda el último cuadro a la vista.
    this.holding = true;
    void Promise.race([this.warmUp(true), wait(MAX_HOLD_MS)]).then(() => {
      // Con el último cuadro todavía a la vista: que los hechizos no traben al aparecer.
      this.primeSpells();
      this.holding = false;
    });
  }

  /**
   * Compila sin bloquear los sombreadores de todos los hechizos con las luces de ahora (y, con
   * `withScene`, los de lo que ya está en escena). Se llama al empezar cada partida (por si se
   * pasó por el Vestidor) y al cambiar la calidad. Si nada cambió, no hace nada.
   */
  warmUp(withScene = false): Promise<void> {
    const spells = this.warmup.compile(this.scene, this.camera, this.lightKey);
    if (!withScene) return spells;
    const scene = compileFor(this.renderer, this.post.sceneTarget, this.scene, this.camera).then(
      () => undefined,
      () => undefined,
    );
    return Promise.all([scene, spells]).then(() => undefined);
  }

  /**
   * Dibuja una vez, en un píxel, cada hechizo de muestra con las luces de ahora (ver
   * `ShaderWarmup.prime`): lo que no se cebó en el menú se paga aquí y no al lanzarlo.
   */
  primeSpells(): void {
    this.warmup.prime(this.scene, this.camera, this.lightKey);
    // Las reservas de estallidos y proyectiles (ver `stockPaintedPools`): three.js arma lo de
    // cada material nuevo la primera vez que lo ve, y mejor que sea ahora que en el primer golpe.
    if (!paintedStyle.on) return;
    const stock = stockPaintedPools();
    if (stock.length === 0) return;
    const holder = new THREE.Group();
    holder.add(...stock);
    void compileFor(this.renderer, this.post.sceneTarget, holder, this.camera, this.scene).catch(
      () => undefined,
    );
    holder.remove(...stock);
  }

  /**
   * Lo que de las luces cambia el sombreador de cada material: las sombras (calidad) y las luces
   * del Vestidor. La linterna y los braseros cuentan siempre (se apagan con la intensidad).
   */
  get lightKey(): string {
    return `${this.arena.lit}|${this.previewKey.visible}`;
  }

  /**
   * La linterna se apaga bajando su intensidad, sin esconderla: cambiar cuántas luces hay en la
   * escena obliga a recompilar el sombreador de cada material (un tirón largo al empezar cada
   * partida) y dejaría inútiles los sombreadores compilados en el menú.
   */
  setLantern(on: boolean): void {
    this.lantern.intensity = on ? 5 : 0;
  }

  /** Sigue a quien se mira: la linterna, la niebla de la arena y los braseros encendidos. */
  follow(pos: Vec2): void {
    this.arena.focus(pos.x, pos.z);
    this.lantern.position.set(pos.x, 3.2, pos.z);
    this.arena.lightBraziersNear(pos.x, pos.z);
  }

  /** Saca los hechizos, bestias y la marca de objetivo de la escena (al volver al menú). */
  clearMatch(): void {
    this.targetMarker.update(null, 0);
    this.creatures.clear();
    this.spells.sync([], NO_SPELL_WORLD);
  }

  /** Limpia los hechizos (al empezar una partida o ronda). */
  clearSpells(): void {
    this.spells.sync([], NO_SPELL_WORLD);
  }

  /** Cuánto hay en pantalla, para el informe de rendimiento. */
  get load(): SceneLoad {
    return { spells: this.spells.count, particles: this.particles.alive };
  }

  get previewing(): boolean {
    return this.preview !== null;
  }

  /** El mago del Vestidor; `silhouette` lo muestra en sombra (un hechicero que no tienes). */
  showPreview(look: WizardLook, rules: GameRules, silhouette = false): void {
    this.preview?.view.dispose();
    const state = createMatch(
      { seed: 1, deathRule: 'out', wizards: [{ team: 0, spawn: { x: 0, z: 0 } }] },
      rules,
    );
    const wizard = state.wizards[0];
    if (!wizard) return;
    const view = new WizardView(look, rules, PORTRAIT_LIGHTING);
    // Sin el anillo de partida (un aro blanco plano): lo reemplaza el charco de luz del estudio.
    view.showRing = false;
    if (silhouette) view.makeSilhouette();
    this.scene.add(view.group);
    const entering = this.preview === null;
    this.preview = { view, wizard };
    if (entering) this.setStudio(true);
    this.previewKey.intensity = 8;
    this.previewRim.intensity = 6;
    this.previewKey.visible = true;
    this.previewRim.visible = true;
  }

  hidePreview(): void {
    const leaving = this.preview !== null;
    this.preview?.view.dispose();
    this.preview = null;
    if (leaving) this.setStudio(false);
    this.previewKey.intensity = 0;
    this.previewRim.intensity = 0;
    this.previewKey.visible = false;
    this.previewRim.visible = false;
  }

  /**
   * Compila de antemano, sin bloquear, lo que dibuja el Vestidor. Sus dos luces de estudio
   * cambian el sombreador de cada material de la escena: sin esto, el primer cuadro del Vestidor
   * compilaba todo de una vez (en el celular, más de un segundo con la pantalla congelada justo
   * al tocar el botón). Se llama en un rato libre del menú y de nuevo al cambiar la calidad; si
   * ya está hecho para la calidad de ahora, no hace nada. `idle` dice si se sigue fuera de
   * partida (el cuadro de mentira llega un rato después, cuando terminó de compilar).
   */
  prewarmStudio(look: WizardLook, rules: GameRules, idle: () => boolean): Promise<void> {
    if (this.preview || this.studioWarmFor === this.arena.lit) return Promise.resolve();
    const keeper = this.studioKeeper ?? new WizardView(look, rules, PORTRAIT_LIGHTING);
    // Sin el modelo de Meshy no hay qué compilar del mago: se intentará la próxima vez.
    if (!keeper.hasModel) {
      keeper.dispose();
      return Promise.resolve();
    }
    this.studioKeeper = keeper;
    this.studioWarmFor = this.arena.lit;
    keeper.showRing = false;
    // three.js arma los sombreadores al llamar y la compilación sigue sola, sin dibujar nada.
    const restore = this.enterStudioState(keeper);
    let compiling: Promise<unknown>;
    try {
      compiling = compileFor(this.renderer, this.post.sceneTarget, this.scene, this.camera);
    } finally {
      restore();
    }
    // Ya compilado, un cuadro de mentira deja lista también la parte de la tarjeta gráfica.
    return compiling.then(
      () => {
        if (idle()) this.dryRenderStudio(keeper, rules);
      },
      () => undefined,
    );
  }

  /**
   * El Vestidor como estudio: fondo oscuro y neblinoso (sin columnas ni jungla de polígonos) y
   * dibujo más fino y con bordes suaves. Nada de esto cambia los sombreadores.
   */
  private setStudio(on: boolean): void {
    this.arena.setStudio(on);
    this.maps.jungle.group.visible = !on;
    this.post.setSamples(on ? PREVIEW_SAMPLES : this.matchSamples);
    this.resize();
  }

  /**
   * El menú principal también se dibuja fino: ahí está el retrato de tu mago y no hay partida
   * que cuidar. Al entrar a una partida vuelve la resolución adaptable.
   */
  setMenuSharp(on: boolean): void {
    if (on === this.menuSharp) return;
    this.menuSharp = on;
    this.resize();
  }

  /** Cuántos píxeles por punto se dibujan: más en el Vestidor y el menú, lo adaptable en partida. */
  private get pixelRatio(): number {
    if (!this.preview && !this.menuSharp) return this.resolution.pixelRatio;
    const max = gpuInfo().modest ? MODEST_PREVIEW_PIXEL_RATIO : PREVIEW_PIXEL_RATIO;
    return Math.max(this.resolution.pixelRatio, Math.min(window.devicePixelRatio, max));
  }

  /** Mueve al mago del Vestidor y encuadra la cámara (ver `placeStudioCamera`). */
  updatePreview(
    time: number,
    delta: number,
    rules: GameRules,
    stageWidth: number,
    turntable: { readonly touched: boolean; step(deltaSeconds: number): number },
  ): void {
    if (!this.preview) return;
    const { view, wizard } = this.preview;
    // Quieto de tres cuartos hasta que el jugador lo gira con el dedo; desde ahí manda el dedo.
    const turn = turntable.step(delta);
    this.previewTurn = turntable.touched ? this.previewTurn + turn : PREVIEW_REST_TURN;
    const angle = Math.PI + this.previewTurn;
    wizard.facing = { x: Math.sin(angle), z: Math.cos(angle) };
    view.update(wizard, 0, 0, time, delta, rules);
    placeStudioCamera(this.camera, stageWidth);
    this.arena.fitStudioBackdrop(this.camera.aspect);
  }

  /**
   * Un cuadro del estudio dibujado en una textura de un píxel, que nadie ve. Compilar no basta:
   * la tarjeta gráfica arma lo suyo para cada combinación de sombreador y destino recién al
   * dibujar (en el iPhone, al pasar por Metal), y así también salen los sombreadores de las
   * sombras, que no se compilan aparte. Solo con calidad Alta: en Liviana la escena va directo
   * a la pantalla y un destino aparte compilaría otros sombreadores.
   */
  private dryRenderStudio(keeper: WizardView, rules: GameRules): void {
    const source = this.post.sceneTarget;
    if (!source || this.preview) return;
    const target = new THREE.WebGLRenderTarget(1, 1, {
      type: source.texture.type,
      samples: PREVIEW_SAMPLES,
    });
    target.texture.colorSpace = source.texture.colorSpace;
    const camera = this.camera.clone();
    placeStudioCamera(camera, 0.5);
    const wizard = createMatch(
      { seed: 1, deathRule: 'out', wizards: [{ team: 0, spawn: { x: 0, z: 0 } }] },
      rules,
    ).wizards[0];
    const restore = this.enterStudioState(keeper);
    const previous = this.renderer.getRenderTarget();
    try {
      if (wizard) keeper.update(wizard, 0, 0, 0, 0, rules);
      this.renderer.setRenderTarget(target);
      this.renderer.render(this.scene, camera);
    } finally {
      this.renderer.setRenderTarget(previous);
      restore();
      target.dispose();
    }
  }

  /**
   * Deja la escena como en el Vestidor (luces, piso y lo escondido) con `keeper` en el centro,
   * solo mientras dura la preparación. Devuelve cómo volver a como estaba.
   */
  private enterStudioState(keeper: WizardView): () => void {
    const jungle = this.maps.jungle.group.visible;
    this.scene.add(keeper.group);
    this.arena.setStudio(true);
    this.maps.jungle.group.visible = false;
    this.previewKey.visible = true;
    this.previewRim.visible = true;
    return () => {
      this.previewKey.visible = false;
      this.previewRim.visible = false;
      this.maps.jungle.group.visible = jungle;
      this.arena.setStudio(false);
      // Se saca sin liberarlo: liberarlo borraría los sombreadores recién armados.
      this.scene.remove(keeper.group);
    };
  }

  /**
   * Ajusta el dibujo al tamaño con que el lienzo se ve de verdad. Safari en iPhone avisa el
   * cambio de tamaño (al girar, al cerrar el teclado, al volver de otra app) a veces antes de
   * actualizar `innerWidth` e `innerHeight`: con esas medidas viejas el dibujo quedaba con la
   * forma del celular en vertical, estirado y corrido (el mago gigante y la tarjeta del menú
   * vacía). Por eso se mide el lienzo mismo, y un observador lo vuelve a medir cuando cambia.
   */
  resize(): void {
    const canvas = this.renderer.domElement;
    const width = canvas.clientWidth || window.innerWidth;
    const height = canvas.clientHeight || window.innerHeight;
    if (width <= 0 || height <= 0) return;
    this.size = { width, height };
    const pixelRatio = this.pixelRatio;
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(width, height, false);
    this.post.setSize(width, height, pixelRatio);
    this.particles.setViewportHeight(height * pixelRatio);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  /**
   * Lo común de cada cuadro, después de mover la partida: el ambiente, la jungla, los efectos
   * y el dibujo final. `simDelta` es 0 con la partida en pausa (los efectos se congelan).
   */
  render(elapsed: number, delta: number, simDelta: number, player: Vec2 | null): void {
    if (!player) this.maps.jungle.setBurned([]);
    this.arena.update(elapsed, delta);
    if (player) {
      this.backlightTarget.set(player.x, 1, player.z);
      this.arena.backlightFrom(this.camera.position, this.backlightTarget);
    }
    const grade = this.arena.moodGrade;
    this.post.shadowTint.value.copy(grade.shadowTint);
    this.post.heat.value = grade.heat;
    this.maps.jungle.update(elapsed, this.camera.position, player);
    this.effects.update(simDelta);
    this.particles.update(simDelta);
    if (this.holding) return;
    // A 60 cuadros las sombras se rearman uno de cada dos: ese pase vuelve a dibujar cada mago,
    // bestia, árbol y roca desde la luna. Una sombra que se atrasa 16 ms no se nota, y la tarjeta
    // gráfica se ahorra ese trabajo la mitad de las veces (menos calor). Con cuadros más largos
    // (30 por segundo, un celular lento) se rearman siempre, para que no se despeguen de los pies.
    // Fuera de aquí (retrato, preparación) las sombras se rearman siempre.
    const shadows = this.renderer.shadowMap;
    shadows.autoUpdate = false;
    shadows.needsUpdate =
      this.warmup.takeStaleShadows() ||
      delta > SLOW_FRAME_S ||
      this.shadowFrame++ % SHADOW_EVERY === 0;
    try {
      this.post.render();
    } finally {
      shadows.autoUpdate = true;
    }
  }
}

/**
 * Cámara del Vestidor: el mago entero (de los pies a la punta del sombrero) centrado en la franja
 * libre a la izquierda del panel. `stageWidth` es esa franja como parte del ancho de la pantalla
 * (0 a 1). La distancia se calcula con la proporción de la pantalla, así el mago no queda cortado
 * ni debajo del panel en ningún celular.
 */
function placeStudioCamera(camera: THREE.PerspectiveCamera, stageWidth: number): void {
  const tanHalf = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const aspect = camera.aspect;
  const stage = Math.min(Math.max(stageWidth, 0.2), 1);
  // Que quepa a lo alto (con aire arriba y abajo) y a lo ancho de la franja libre.
  const byHeight = PREVIEW_HEIGHT / 2 / (tanHalf * PREVIEW_FILL);
  const byWidth = PREVIEW_WIDTH / 2 / (tanHalf * aspect * stage * PREVIEW_FILL);
  const distance = Math.max(byHeight, byWidth);
  // El centro de la franja, en coordenadas de pantalla (-1 a 1); la derecha de la cámara es -x.
  const center = stage - 1;
  const sideways = center * distance * tanHalf * aspect;
  camera.position.set(sideways, PREVIEW_MIDDLE + 0.2, -distance);
  camera.lookAt(sideways, PREVIEW_MIDDLE, 0);
}

/** El giro del mago del Vestidor mientras nadie lo toca (radianes): de tres cuartos. */
const PREVIEW_REST_TURN = 0.35;

/** Cuánto se espera a que el navegador devuelva el dibujo antes de ofrecer recargar. */
const LOST_GRACE_MS = 3000;
/** Los avisos que oye `main`: el dibujo se perdió y no volvió, o volvió. */
export const DRAWING_LOST = 'crisol-dibujo-perdido';
export const DRAWING_BACK = 'crisol-dibujo-vuelto';

/**
 * Safari en iPhone puede quitarle la tarjeta gráfica a la página cuando le falta memoria: el
 * dibujo queda negro y la interfaz sigue viva, sin ninguna excepción que lo delate. three.js pide
 * recuperarla y vuelve a subir todo si el navegador la devuelve. Aquí se anota en el registro de
 * errores cuándo se perdió y si volvió, y si a los 3 s no volvió se avisa para ofrecer recargar.
 */
function watchContext(canvas: HTMLCanvasElement): void {
  let lostAt = 0;
  let timer = 0;
  canvas.addEventListener('webglcontextlost', () => {
    lostAt = performance.now();
    reportProblem('error', 'Se perdió el dibujo (WebGL): pantalla negra');
    window.clearTimeout(timer);
    timer = window.setTimeout(() => window.dispatchEvent(new Event(DRAWING_LOST)), LOST_GRACE_MS);
  });
  canvas.addEventListener('webglcontextrestored', () => {
    window.clearTimeout(timer);
    const seconds = ((performance.now() - lostAt) / 1000).toFixed(1);
    reportProblem('error', 'Volvió el dibujo (WebGL)', `tras ${seconds} s`);
    window.dispatchEvent(new Event(DRAWING_BACK));
  });
}
