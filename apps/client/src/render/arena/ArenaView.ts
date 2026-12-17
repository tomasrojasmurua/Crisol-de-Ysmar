import { MAP_DECOR, MAP_RADIUS } from '@crisol/content';
import type { RoundPhase } from '@crisol/core';
import * as THREE from 'three';
import type { Particles } from '../Particles';
import { elementColor } from '../palette';
import { Ambience } from './Ambience';
import { createFireLights, type FireLights } from './fireLight';
import {
  FLOOR_IMAGE_SIZE,
  type GroundBake,
  type GroundPaths,
  jungleGround,
  leafLitter,
  mossGround,
  paintGround,
  paintPlaza,
  pathGround,
  plazaStone,
} from './floorTextures';
import { createGroundDecals } from './groundDecals';
import { matte } from './matte';
import { MoodBlend } from './mood';
import { bySector, type PropPlacement, placeHash, propMesh } from './props';
import { createGround, TERRAIN_EXTENT, terrainHeights, terrainMaps } from './terrain';
import { createGlowTexture, createGroundTexture, createRuneCircleTexture } from './textures';

const BACKGROUND = '#0d0d18';
/** La niebla de siempre: la jungla se pierde a lo lejos. */
const FOG_DENSITY = 0.02;
/**
 * La niebla del Vestidor: espesa, para que el mago quede solo sobre la piedra y todo lo demás
 * (las columnas, los árboles) se funda en lo oscuro. Los braseros siguen brillando a lo lejos.
 */
const STUDIO_FOG_DENSITY = 0.085;
/** Color de esa niebla: el del cielo a media altura, para que no quede una línea de horizonte. */
const STUDIO_FOG_COLOR = '#131628';
/**
 * La pintura de fondo del Vestidor (la sala de vestir de la torre). Con ella se esconden el cielo,
 * el suelo y la plaza: el mago queda parado sobre el piso pintado, con su sombra de contacto.
 */
const STUDIO_BACKDROP_URL = '/vestidor.webp';
/** Con la pintura detrás, apenas un velo de niebla: si no, el mago se tiñe del azul de la noche. */
const STUDIO_PAINTED_FOG_DENSITY = 0.012;
/** Cuánto de la pintura se guarda abajo al recortar en pantallas anchas (0 centro, 1 todo abajo). */
const STUDIO_BACKDROP_FLOOR_BIAS = 0.35;
/** En una zona de la aventura la niebla cierra más: el lugar se pierde a lo lejos. */
const WILD_FOG_DENSITY = 0.05;
const PILLAR_COUNT = 10;
const BACKLIGHT_INTENSITY = 1.6;
/** Alto del brasero de Meshy: la llama, las brasas y la luz salen del cuenco. */
const BRAZIER_HEIGHT = 1.05;
/** Largo de un tramo del muro de Meshy, en metros. */
const WALL_LENGTH = 3.6;
/** Lado de la zona con sombras alrededor del jugador: en el celular no alcanza para todo el mapa. */
const SHADOW_EXTENT = 24;

interface Brazier {
  readonly color: THREE.Color;
  readonly position: THREE.Vector3;
  readonly phase: number;
}

/**
 * El Crisol: una plaza de piedra en ruinas bajo la luna, con un círculo rúnico al centro y
 * braseros de los cinco elementos en su borde. Alrededor, la jungla y sus senderos de tierra.
 * La escena es oscura a propósito: la magia es lo que brilla.
 */
export class ArenaView {
  readonly scene = new THREE.Scene();
  private readonly braziers: Brazier[] = [];
  private fires: FireLights | null = null;
  /**
   * Las luces de los braseros: solo dos, puestas en los dos más cercanos a quien juega. Cada
   * luz encarece el sombreado de todo lo que se ve, y antes había cinco siempre encendidas.
   */
  private readonly brazierLights: THREE.PointLight[] = [];
  private readonly lightOwners: (Brazier | null)[] = [];
  private readonly runeMaterial: THREE.MeshBasicMaterial;
  private readonly rune: THREE.Mesh;
  private ambience: Ambience | null = null;
  private readonly stars: THREE.Points;
  private readonly moon = new THREE.DirectionalLight('#b8c2ff', 3.4);
  private readonly hemisphere = new THREE.HemisphereLight('#8a95c6', '#3a3024', 1.0);
  /**
   * Una luz fría a contraluz, del lado opuesto a la cámara y casi rasante: dibuja un borde claro
   * en los hombros y la capucha de los magos y los despega del fondo oscuro. Siempre encendida
   * (apagarla y prenderla obligaría a recompilar los sombreadores); en el Vestidor queda en 0.
   */
  private readonly backlight = new THREE.DirectionalLight('#8f9cff', BACKLIGHT_INTENSITY);
  private readonly mood = new MoodBlend();
  private readonly sky = createSky();
  private studio = false;
  /** El color de fondo que pinta el ánimo; la pintura del Vestidor lo reemplaza mientras está. */
  private readonly backgroundColor = new THREE.Color(BACKGROUND);
  private studioBackdrop: THREE.Texture | null = null;
  private studioBackdropLoading = false;
  private readonly moonSprite: THREE.Sprite;
  /** En una zona de la aventura: sin la plaza, sus braseros ni el borde de la arena. */
  private wild = false;
  /** La plaza de combate: las losas, su borde, el círculo rúnico y los braseros. */
  private readonly plaza = new THREE.Group();
  /** Lo que depende del tamaño de la arena: senderos, murete, columnas y ruinas lejanas. */
  private readonly layout = new THREE.Group();
  private readonly fog = new THREE.FogExp2(BACKGROUND, FOG_DENSITY);
  /** Un charco de luz cálida bajo el mago del Vestidor, como el de una vela. */
  private readonly studioPool: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private layoutKey = '';
  /** Los senderos se pintan en el sombreado del suelo (ver `paintGround`). */
  private readonly groundPaths: GroundPaths = { on: { value: 0 }, end: { value: 0 } };
  /** La luz horneada del suelo y la plaza: solo con la jungla (ver `terrain.ts`). */
  private readonly groundBake: GroundBake = {
    on: { value: 0 },
    light: terrainMaps().light,
    extent: TERRAIN_EXTENT,
  };
  /** El relieve del suelo: se aplana en el 1v1 y en las zonas de la aventura. */
  private readonly ground: ReturnType<typeof createGround>;
  private jungle = false;
  /** Los bordes ya armados, por radio y senderos (ver `setLayout`). */
  private readonly layouts = new Map<string, { group: THREE.Group; ambience: Ambience }>();
  private emberTimer = 0;

  constructor(
    arenaRadius: number,
    private readonly particles: Particles,
  ) {
    const scene = this.scene;
    scene.background = this.backgroundColor;
    scene.fog = this.fog;

    scene.add(this.sky);
    this.stars = createStars();
    scene.add(this.stars);
    this.moonSprite = createMoon();
    scene.add(this.moonSprite);

    // La plaza: losas pintadas en anillos alrededor del círculo rúnico (ver `paintPlaza`).
    const plaza = MAP_DECOR.plazaRadius;
    const floorMaterial = matte({ map: plazaStone() });
    paintPlaza(floorMaterial, { size: (plaza + 1.2) * 2, inner: 9, bake: this.groundBake });
    const floor = new THREE.Mesh(new THREE.CircleGeometry(plaza + 1.2, 96), floorMaterial);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0.02;
    floor.receiveShadow = true;
    scene.add(this.plaza);
    this.plaza.add(floor, createPlazaRim(plaza + 1.2));

    // La jungla: tierra con musgo que se pierde en la niebla.
    const groundTexture = jungleGround(createGroundTexture(FLOOR_IMAGE_SIZE));
    const groundSize = 2 * (arenaRadius + 60);
    groundTexture.repeat.set(groundSize / 7, groundSize / 7);
    const groundMaterial = matte({ map: groundTexture });
    paintGround(groundMaterial, mossGround(), pathGround(), {
      size: groundSize,
      repeat: groundSize / 7,
      ring: MAP_DECOR.ringPath,
      start: MAP_DECOR.plazaRadius,
      halfWidth: MAP_DECOR.pathHalfWidth * 0.8,
      angles: MAP_DECOR.pathAngles,
      paths: this.groundPaths,
      bake: this.groundBake,
      leaves: { texture: leafLitter(), amount: terrainMaps().relief },
    });
    // Con relieve: montículos bajo árboles y rocas, senderos apenas hundidos y cerros detrás del
    // muro. El juego sigue calculando sobre un plano; esto es solo lo que se dibuja.
    this.ground = createGround(groundSize, groundMaterial);
    scene.add(this.ground.mesh);

    this.runeMaterial = new THREE.MeshBasicMaterial({
      map: createRuneCircleTexture(),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      opacity: 0.8,
      // Pegado a las losas: sin este empujón de profundidad, en celular el círculo y el piso se
      // pelean cuadro a cuadro y el centro de la plaza parpadea.
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
    });
    const rune = new THREE.Mesh(new THREE.PlaneGeometry(8.5, 8.5), this.runeMaterial);
    this.rune = rune;
    rune.rotation.x = -Math.PI / 2;
    // Un pelo sobre las losas (0.02) y bajo los anillos y marcas de hechizos (desde 0.03).
    rune.position.y = 0.025;
    rune.renderOrder = 1;
    this.plaza.add(rune);

    this.studioPool = new THREE.Mesh(
      new THREE.PlaneGeometry(4.2, 4.2),
      new THREE.MeshBasicMaterial({
        map: createGlowTexture(),
        color: '#7a5a34',
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -4,
      }),
    );
    this.studioPool.rotation.x = -Math.PI / 2;
    this.studioPool.position.y = 0.027;
    this.studioPool.renderOrder = 1;
    // Y en el centro, una sombra suave a los pies: sin ella el mago parece flotar.
    const contact = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.MeshBasicMaterial({
        map: this.studioPool.material.map,
        color: '#000000',
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
      }),
    );
    contact.position.z = 0.001;
    // Después del charco (que suma luz): si no, el charco la borra.
    contact.renderOrder = 2;
    this.studioPool.add(contact);
    this.studioPool.visible = false;
    scene.add(this.studioPool);

    scene.add(this.layout);
    this.setLayout(arenaRadius, true);
    this.createBraziers();
    this.createLights();
  }

  /**
   * Ajusta el borde de la arena a la partida: el 1v1 cierra el murete alrededor de la plaza y
   * no dibuja senderos; la jungla lo abre a todo el mapa.
   */
  setLayout(arenaRadius: number, paths: boolean): void {
    const key = `${arenaRadius}|${paths}`;
    if (key === this.layoutKey) return;
    this.layoutKey = key;
    this.groundPaths.on.value = paths ? 1 : 0;
    this.groundPaths.end.value = arenaRadius;
    // El relieve y la luz horneada son del mapa de la jungla: el 1v1 queda plano y sin ellos.
    this.jungle = paths && arenaRadius === MAP_RADIUS;
    this.applyTerrain();
    // Cada borde se arma una sola vez y se guarda: el menú y la jungla usan uno y el 1v1 otro.
    // Antes se tiraba y se rearmaba al cambiar de mapa (cada partida desde el menú): se liberaban
    // los materiales y sus sombreadores, y el primer cuadro de la partida volvía a compilar unos
    // diez y a subir las imágenes del suelo (un tirón de casi un segundo en Android).
    let layout = this.layouts.get(key);
    if (!layout) {
      const group = new THREE.Group();
      group.add(
        createGroundDecals(arenaRadius),
        createLowWall(arenaRadius),
        createPillars(arenaRadius),
      );
      // En la jungla, los acantilados del kit v2 reemplazan a las siluetas de ruinas lejanas.
      group.add(
        paths && arenaRadius === MAP_RADIUS
          ? createCliffs(arenaRadius)
          : createDistantRuins(arenaRadius),
      );
      layout = { group, ambience: new Ambience(arenaRadius) };
      this.layouts.set(key, layout);
    }
    this.layout.clear();
    this.layout.add(layout.group);
    if (this.ambience) this.scene.remove(this.ambience.group);
    this.ambience = layout.ambience;
    this.scene.add(this.ambience.group);
  }

  /**
   * Vestidor: niebla espesa y sin el borde de la plaza (columnas, ruinas, manchas de color). Las
   * columnas y los árboles son de polígonos simples y desentonan con los magos de Meshy; así el
   * fondo queda oscuro y suave, como una pintura. Solo cambia la visibilidad y un número de la
   * niebla: no se recompila ningún sombreador.
   */
  setStudio(on: boolean): void {
    this.fog.color.set(on ? STUDIO_FOG_COLOR : BACKGROUND);
    this.studioPool.visible = on;
    this.studio = on;
    this.layout.visible = !on && !this.wild;
    this.backlight.intensity = on ? 0 : BACKLIGHT_INTENSITY;
    if (on) this.setPhase('hunt', true);
    if (on) this.loadStudioBackdrop();
    this.applyStudioBackdrop();
  }

  /**
   * Recorta la pintura del Vestidor para cubrir la pantalla sin deformarla (`aspect` es ancho
   * sobre alto de la cámara). En pantallas más anchas que la pintura se pierde arriba más que
   * abajo, para no cortar el piso donde está parado el mago.
   */
  fitStudioBackdrop(aspect: number): void {
    const texture = this.studioBackdrop;
    const image = texture?.image as { width: number; height: number } | undefined;
    if (!texture || !image?.width || !image.height) return;
    const painting = image.width / image.height;
    if (aspect >= painting) {
      const shown = painting / aspect;
      texture.repeat.set(1, shown);
      texture.offset.set(0, (1 - shown) * (0.5 - STUDIO_BACKDROP_FLOOR_BIAS / 2));
    } else {
      const shown = aspect / painting;
      texture.repeat.set(shown, 1);
      texture.offset.set((1 - shown) / 2, 0);
    }
  }

  /** Baja la pintura la primera vez que se abre el Vestidor; si falla, queda el estudio oscuro. */
  private loadStudioBackdrop(): void {
    if (this.studioBackdrop || this.studioBackdropLoading) return;
    this.studioBackdropLoading = true;
    new THREE.TextureLoader().load(
      STUDIO_BACKDROP_URL,
      (texture) => {
        texture.colorSpace = THREE.SRGBColorSpace;
        this.studioBackdrop = texture;
        this.applyStudioBackdrop();
      },
      undefined,
      () => {
        this.studioBackdropLoading = false;
      },
    );
  }

  /** Con la pintura lista y en el Vestidor, ella es el fondo; si no, la noche de la arena. */
  private applyStudioBackdrop(): void {
    const painted = this.studio && this.studioBackdrop !== null;
    this.scene.background = painted ? this.studioBackdrop : this.backgroundColor;
    this.sky.visible = !painted;
    this.stars.visible = !painted;
    this.moonSprite.visible = !painted;
    this.ground.mesh.visible = !painted;
    this.plaza.visible = !painted && !this.wild;
    this.fog.density = painted
      ? STUDIO_PAINTED_FOG_DENSITY
      : this.studio
        ? STUDIO_FOG_DENSITY
        : this.wild
          ? WILD_FOG_DENSITY
          : FOG_DENSITY;
  }

  /**
   * Una zona de la aventura: un lugar propio y no la arena. Se esconden la plaza, los braseros
   * (y sus luces se apagan) y el borde con columnas; queda el suelo y una niebla más cerrada.
   * Solo cambian visibilidades y números: no se recompila ningún sombreador.
   */
  setWild(on: boolean): void {
    if (on === this.wild) return;
    this.wild = on;
    this.plaza.visible = !on;
    this.layout.visible = !on && !this.studio;
    if (!this.studio) this.fog.density = on ? WILD_FOG_DENSITY : FOG_DENSITY;
    if (on) for (const light of this.brazierLights) light.intensity = 0;
    this.applyTerrain();
  }

  private applyTerrain(): void {
    const on = this.jungle && !this.wild;
    this.groundBake.on.value = on ? 1 : 0;
    this.ground.setRelief(on);
  }

  /** El ánimo de la fase de la ronda (ver `mood.ts`). `instant` salta sin transición. */
  setPhase(phase: RoundPhase, instant = false): void {
    this.mood.setPhase(phase, instant);
  }

  /**
   * Lo que el ánimo pinta en la escena: luces, niebla y fondo. Devuelve el tinte y el calor para
   * la pasada final de color (solo en Alta).
   */
  get moodGrade(): { readonly shadowTint: THREE.Vector3; readonly heat: number } {
    return this.mood.current;
  }

  /** La luz de contraluz se pone del lado opuesto a la cámara, casi a ras del suelo. */
  backlightFrom(camera: THREE.Vector3, target: THREE.Vector3): void {
    if (this.studio) return;
    const dx = target.x - camera.x;
    const dz = target.z - camera.z;
    const length = Math.hypot(dx, dz) || 1;
    this.backlight.position.set(target.x + (dx / length) * 10, 4, target.z + (dz / length) * 10);
    this.backlight.target.position.copy(target);
  }

  update(timeSeconds: number, deltaSeconds: number): void {
    if (this.mood.step(deltaSeconds)) {
      const mood = this.mood.current;
      this.hemisphere.color.copy(mood.sky);
      this.hemisphere.groundColor.copy(mood.ground);
      this.moon.color.copy(mood.moon);
      this.sky.material.uniforms.top?.value.copy(mood.skyTop);
      this.sky.material.uniforms.middle?.value.copy(mood.skyMiddle);
      this.sky.material.uniforms.bottom?.value.copy(mood.fog);
      if (!this.studio) this.fog.color.copy(mood.fog);
      this.backgroundColor.copy(mood.fog);
    }
    this.runeMaterial.opacity = 0.6 + 0.18 * Math.sin(timeSeconds * 0.8);
    // El círculo rúnico gira muy lento: la arena se siente viva sin distraer.
    this.rune.rotation.z = timeSeconds * 0.02;
    this.ambience?.update(timeSeconds);
    this.fires?.update(timeSeconds);
    for (const brazier of this.wild ? [] : this.braziers) {
      const flicker =
        0.85 + 0.1 * Math.sin(timeSeconds * 11 + brazier.phase) + 0.05 * Math.sin(timeSeconds * 23);
      const slot = this.lightOwners.indexOf(brazier);
      const light = slot >= 0 ? this.brazierLights[slot] : undefined;
      if (light) light.intensity = 7 * flicker;
    }
    this.stars.rotation.y = timeSeconds * 0.003;

    // Brasas que suben de los braseros.
    this.emberTimer += deltaSeconds;
    if (this.wild) this.emberTimer = 0;
    while (this.emberTimer > 0.05) {
      this.emberTimer -= 0.05;
      const brazier = this.braziers[Math.floor(Math.random() * this.braziers.length)];
      if (!brazier) continue;
      this.particles.emit({
        x: brazier.position.x + (Math.random() - 0.5) * 0.5,
        y: brazier.position.y + 0.3,
        z: brazier.position.z + (Math.random() - 0.5) * 0.5,
        vx: (Math.random() - 0.5) * 0.4,
        vy: 1 + Math.random() * 1.2,
        vz: (Math.random() - 0.5) * 0.4,
        color: brazier.color,
        life: 1.2 + Math.random(),
        size: 0.18,
        gravity: 0.3,
      });
    }
  }

  /** La luna sigue al jugador: así la sombra es nítida donde se juega sin pagar todo el mapa. */
  focus(x: number, z: number): void {
    this.moon.position.set(x - 12, 22, z + 10);
    this.moon.target.position.set(x, 0, z);
  }

  private createBraziers(): void {
    const bowlGeometry = new THREE.CylinderGeometry(0.5, 0.28, 0.36, 12, 1, true);
    const bowlMaterial = new THREE.MeshStandardMaterial({
      color: '#2a2622',
      roughness: 0.6,
      metalness: 0.5,
      side: THREE.DoubleSide,
      forceSinglePass: true,
    });
    const pedestalGeometry = new THREE.CylinderGeometry(0.32, 0.5, 1.2, 8);
    pedestalGeometry.translate(0, 0.6, 0);
    const pedestalMaterial = matte({ color: '#3b3733' });
    const count = MAP_DECOR.braziers.length;
    const pedestals = new THREE.InstancedMesh(pedestalGeometry, pedestalMaterial, count);
    const bowls = new THREE.InstancedMesh(bowlGeometry, bowlMaterial, count);
    pedestals.castShadow = true;
    this.plaza.add(pedestals, bowls);
    // El brasero de Meshy (ver `props.ts`): mismo lugar, cada uno girado distinto.
    const up = new THREE.Vector3(0, 1, 0);
    this.plaza.add(
      propMesh(
        'brasero',
        'brasero',
        MAP_DECOR.braziers.map((b, i) => ({
          matrix: new THREE.Matrix4().compose(
            new THREE.Vector3(b.x, 0, b.z),
            new THREE.Quaternion().setFromAxisAngle(up, i * 1.3),
            new THREE.Vector3(1, 1, 1),
          ),
        })),
        { fallback: [pedestals, bowls] },
      ),
    );
    const matrix = new THREE.Matrix4();
    MAP_DECOR.braziers.forEach((brazier, i) => {
      const color = elementColor(brazier.element);
      // A la altura del cuenco (el de Meshy mide 1,05 m).
      const position = new THREE.Vector3(brazier.x, BRAZIER_HEIGHT, brazier.z);
      pedestals.setMatrixAt(i, matrix.makeTranslation(brazier.x, 0, brazier.z));
      bowls.setMatrixAt(i, matrix.makeTranslation(position.x, position.y, position.z));

      this.braziers.push({ color, position, phase: i * 1.7 });
    });
    // Las llamas de los diez braseros, en una sola malla (antes, diez bolas de luz).
    this.fires = createFireLights(
      this.braziers.map((brazier) => ({
        position: brazier.position.clone().add(new THREE.Vector3(0, 0.12, 0)),
        color: brazier.color,
        width: 0.95,
        height: 1.45,
        halo: 2.6,
      })),
    );
    this.plaza.add(this.fires.mesh);
    for (let i = 0; i < 2; i++) {
      const light = new THREE.PointLight('#ffffff', 0, 14, 1.6);
      this.scene.add(light);
      this.brazierLights.push(light);
      this.lightOwners.push(null);
    }
    this.lightBraziersNear(0, 0);
  }

  /** Enciende los dos braseros más cercanos a ese punto (se llama con la posición del jugador). */
  lightBraziersNear(x: number, z: number): void {
    const nearest = [...this.braziers]
      .sort(
        (a, b) =>
          (a.position.x - x) ** 2 +
          (a.position.z - z) ** 2 -
          ((b.position.x - x) ** 2 + (b.position.z - z) ** 2),
      )
      .slice(0, this.brazierLights.length);
    this.brazierLights.forEach((light, i) => {
      const brazier = nearest[i] ?? null;
      if (this.lightOwners[i] === brazier) return;
      this.lightOwners[i] = brazier;
      if (!brazier) return;
      light.color.copy(brazier.color);
      light.position.copy(brazier.position).add(new THREE.Vector3(0, 1, 0));
    });
  }

  /**
   * Gráficos livianos: sin sombras de la luna ni luz propia en los braseros (sus llamas siguen
   * brillando). Cada luz encarece el sombreado de todo lo que se ve.
   */
  /** Si están las sombras y las luces de los braseros (calidad Alta). */
  get lit(): boolean {
    return this.moon.castShadow;
  }

  setLight(full: boolean): void {
    this.moon.castShadow = full;
    for (const light of this.brazierLights) light.visible = full;
  }

  private createLights(): void {
    this.scene.add(this.hemisphere);
    this.scene.add(this.backlight, this.backlight.target);
    // La luna proyecta las sombras de los magos sobre la piedra.
    const moon = this.moon;
    moon.position.set(-12, 22, 10);
    moon.castShadow = true;
    moon.shadow.mapSize.set(1024, 1024);
    const extent = SHADOW_EXTENT / 2;
    const shadowCamera = moon.shadow.camera;
    shadowCamera.left = -extent;
    shadowCamera.right = extent;
    shadowCamera.top = extent;
    shadowCamera.bottom = -extent;
    shadowCamera.near = 1;
    shadowCamera.far = 60;
    moon.shadow.bias = -0.0008;
    moon.shadow.normalBias = 0.03;
    this.scene.add(moon, moon.target);
    // Relleno cálido desde el lado opuesto, para que nadie quede negro de espaldas.
    const fill = new THREE.DirectionalLight('#9a8468', 0.9);
    fill.position.set(8, 10, -12);
    this.scene.add(fill);
  }
}

function createSky(): THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial> {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new THREE.Color('#141a33') },
      middle: { value: new THREE.Color('#151829') },
      bottom: { value: new THREE.Color(BACKGROUND) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 top;
      uniform vec3 middle;
      uniform vec3 bottom;
      varying vec3 vDir;
      void main() {
        float h = vDir.y;
        vec3 color = h > 0.0 ? mix(middle, top, smoothstep(0.0, 0.6, h)) : bottom;
        gl_FragColor = vec4(color, 1.0);
      }
    `,
  });
  return new THREE.Mesh(new THREE.SphereGeometry(150, 32, 16), material);
}

function createStars(): THREE.Points {
  const count = 700;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const theta = Math.random() * Math.PI * 2;
    const y = 0.15 + Math.random() * 0.85;
    const r = Math.sqrt(1 - y * y);
    positions.set([Math.cos(theta) * r * 140, y * 140, Math.sin(theta) * r * 140], i * 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  return new THREE.Points(
    geometry,
    new THREE.PointsMaterial({
      color: '#c9d0ff',
      size: 1.2,
      sizeAttenuation: false,
      fog: false,
      transparent: true,
      opacity: 0.5,
    }),
  );
}

function createMoon(): THREE.Sprite {
  const moon = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: createGlowTexture(),
      color: new THREE.Color('#dfe4ff').multiplyScalar(1.6),
      fog: false,
      depthWrite: false,
      transparent: true,
    }),
  );
  moon.position.set(-60, 75, 55);
  moon.scale.setScalar(26);
  return moon;
}

/**
 * El borde de la plaza: dos escalones bajos de piedra donde las losas terminan y empieza la
 * tierra. Son solo de vista (la partida no tiene alturas), así que miden pocos centímetros.
 */
function createPlazaRim(radius: number): THREE.Mesh {
  // Perfil de adentro hacia afuera: sube al primer escalón, al segundo y baja a la tierra.
  const profile = [
    [radius - 0.05, 0.0],
    [radius - 0.05, 0.1],
    [radius + 0.35, 0.1],
    [radius + 0.35, 0.05],
    [radius + 0.75, 0.05],
    [radius + 0.8, 0.0],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const geometry = new THREE.LatheGeometry(profile, 120);
  const rim = new THREE.Mesh(geometry, matte({ color: '#4a4540', side: THREE.DoubleSide }));
  rim.receiveShadow = true;
  return rim;
}

/**
 * Un murete bajo marca el borde de la arena: tramos de piedra de Meshy de tres tipos (entero,
 * derrumbado y con poste), mezclados al azar fijo y girados para que no se repitan. Los bloques
 * de polígonos simples quedan mientras bajan.
 */
function createLowWall(arenaRadius: number): THREE.Group {
  const group = new THREE.Group();
  const stone = matte({ color: '#3b3733' });
  const segments = 36;
  const geometry = new THREE.BoxGeometry(1, 0.6, 0.7);
  const blocks = new THREE.InstancedMesh(geometry, stone, segments);
  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const r = arenaRadius + 0.9;
  for (let i = 0; i < segments; i++) {
    const angle = (i / segments) * Math.PI * 2;
    const height = 0.5 + ((i * 37) % 7) * 0.06;
    quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -angle + Math.PI / 2);
    matrix.compose(
      new THREE.Vector3(Math.cos(angle) * r, height / 2, Math.sin(angle) * r),
      quaternion,
      new THREE.Vector3((Math.PI * 2 * r) / segments - 0.08, height / 0.6, 1),
    );
    blocks.setMatrixAt(i, matrix);
  }
  blocks.receiveShadow = true;
  group.add(blocks);

  // Cuántos tramos caben en la vuelta; cada uno se estira apenas para cerrar el anillo.
  const count = Math.ceil((Math.PI * 2 * r) / WALL_LENGTH);
  const stretch = (Math.PI * 2 * r) / count / WALL_LENGTH + 0.04;
  // Kit v2: la muralla caída (con su ventana) entra en la mezcla.
  const kinds = ['muro', 'muro', 'muro-b', 'muro-c', 'muralla'] as const;
  const byKind = new Map<string, PropPlacement[]>();
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2;
    const x = Math.cos(angle) * r;
    const z = Math.sin(angle) * r;
    const kind = kinds[Math.floor(placeHash(x, z, 21) * kinds.length)] ?? 'muro';
    // Dado vuelta la mitad de las veces: la cara de atrás también es de piedra.
    const flip = placeHash(x, z, 22) < 0.5 ? Math.PI : 0;
    const placements = byKind.get(kind) ?? [];
    placements.push({
      matrix: new THREE.Matrix4().compose(
        new THREE.Vector3(x, 0, z),
        new THREE.Quaternion().setFromAxisAngle(
          new THREE.Vector3(0, 1, 0),
          -angle + Math.PI / 2 + flip,
        ),
        new THREE.Vector3(stretch, 0.85 + placeHash(x, z, 23) * 0.3, 1),
      ),
      tint: WALL_TINTS[Math.floor(placeHash(x, z, 24) * WALL_TINTS.length)] ?? WHITE,
    });
    byKind.set(kind, placements);
  }
  // Por tajadas (ver `bySector`): en la jungla el anillo es grande y casi siempre se ve un trozo.
  const sectors = 1;
  for (const [kind, placements] of byKind) {
    for (const chunk of bySector(placements, positionOf, sectors)) {
      group.add(
        propMesh(kind as 'muro', kind, chunk, {
          fallback: kind === 'muro' ? [blocks] : [],
          castShadow: false,
        }),
      );
    }
  }
  return group;
}

const WALL_TINTS = ['#ffffff', '#e4dfd8', '#d6d8dc'].map((c) => new THREE.Color(c));
const WHITE = new THREE.Color('#ffffff');
const scratch = new THREE.Vector3();
const positionOf = (placement: PropPlacement): { x: number; z: number } =>
  scratch.setFromMatrixPosition(placement.matrix);

/**
 * Alrededor de la arena: arcos en ruinas (de ellos cuelgan los estandartes) alternados con
 * pilares rotos, todos de Meshy. Las columnas de polígonos simples quedan mientras bajan.
 */
function createPillars(arenaRadius: number): THREE.Group {
  const group = new THREE.Group();
  const material = matte({ color: '#34302c' });
  const shaft = new THREE.CylinderGeometry(0.55, 0.65, 1, 10);
  const base = new THREE.BoxGeometry(1.6, 0.5, 1.6);
  const shafts = new THREE.InstancedMesh(shaft, material, PILLAR_COUNT);
  const bases = new THREE.InstancedMesh(base, material, PILLAR_COUNT * 2);
  const matrix = new THREE.Matrix4();
  const r = arenaRadius + 3.2;
  const arches: PropPlacement[] = [];
  const broken: PropPlacement[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < PILLAR_COUNT; i++) {
    const angle = -Math.PI / 2 + (i / PILLAR_COUNT) * Math.PI * 2;
    const x = Math.cos(angle) * r;
    const z = Math.sin(angle) * r;
    // Las columnas pares sostienen braseros y están enteras; las impares están rotas.
    const height = i % 2 === 0 ? 3.8 : 1.6 + ((i * 53) % 10) * 0.25;
    matrix.compose(
      new THREE.Vector3(x, height / 2 + 0.25, z),
      new THREE.Quaternion(),
      new THREE.Vector3(1, height, 1),
    );
    shafts.setMatrixAt(i, matrix);
    matrix.makeTranslation(x, 0.25, z);
    bases.setMatrixAt(i * 2, matrix);
    matrix.makeTranslation(x, height + 0.25, z);
    bases.setMatrixAt(i * 2 + 1, i % 2 === 0 ? matrix : new THREE.Matrix4().makeScale(0, 0, 0));
    if (i % 2 === 0) {
      // El arco de frente a la arena: su ancho va a lo largo del borde.
      arches.push({
        matrix: new THREE.Matrix4().compose(
          new THREE.Vector3(x, 0, z),
          new THREE.Quaternion().setFromAxisAngle(up, -angle + Math.PI / 2),
          new THREE.Vector3(1, 1, 1),
        ),
      });
    } else {
      const size = 1.1 + placeHash(x, z, 31) * 0.3;
      broken.push({
        matrix: new THREE.Matrix4().compose(
          new THREE.Vector3(x, 0, z),
          new THREE.Quaternion().setFromAxisAngle(up, placeHash(x, z, 32) * Math.PI * 2),
          new THREE.Vector3(size, size, size),
        ),
      });
    }
  }
  shafts.castShadow = true;
  group.add(shafts, bases);
  group.add(propMesh('arco', 'arco', arches, { fallback: [shafts, bases] }));
  group.add(propMesh('pilar-roto', 'pilar-roto', broken));
  return group;
}

/**
 * Kit v2: acantilados de roca con musgo en los cerros detrás del muro (solo en la jungla, donde
 * hay relieve), mirando al centro. Esperan a que baje el relieve para apoyarse en el cerro.
 */
function createCliffs(arenaRadius: number): THREE.Group {
  const group = new THREE.Group();
  const up = new THREE.Vector3(0, 1, 0);
  void terrainHeights().then((heightAt) => {
    const placements: PropPlacement[] = [];
    for (let i = 0; i < CLIFF_COUNT; i++) {
      const angle = ((i + placeHash(i, 4, 14) * 0.4) / CLIFF_COUNT) * Math.PI * 2;
      const r = arenaRadius + 5.5 + placeHash(i, 5, 15) * 2.5;
      const x = Math.cos(angle) * r;
      const z = Math.sin(angle) * r;
      const size = 1.1 + placeHash(i, 6, 16) * 0.5;
      placements.push({
        matrix: new THREE.Matrix4().compose(
          new THREE.Vector3(x, heightAt(x, z) - 0.3, z),
          new THREE.Quaternion().setFromAxisAngle(up, -angle - Math.PI / 2),
          new THREE.Vector3(size, size, size),
        ),
      });
    }
    // Una sola malla: el anillo casi siempre se ve entero desde la cámara del juego.
    group.add(propMesh('acantilado', 'acantilado', placements, { castShadow: false }));
  });
  return group;
}
const CLIFF_COUNT = 24;

/** Siluetas de ruinas lejanas que se pierden en la niebla. */
function createDistantRuins(arenaRadius: number): THREE.InstancedMesh {
  const count = 46;
  const ruins = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    matte({ color: '#16151a' }),
    count,
  );
  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + Math.sin(i * 12.9) * 0.05;
    const r = arenaRadius + 8 + ((i * 29) % 17);
    const width = 2 + ((i * 7) % 5);
    const height = 3 + ((i * 13) % 11) * 1.4;
    quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -angle + ((i * 3) % 5) * 0.1);
    matrix.compose(
      new THREE.Vector3(Math.cos(angle) * r, height / 2, Math.sin(angle) * r),
      quaternion,
      new THREE.Vector3(width, height, 2),
    );
    ruins.setMatrixAt(i, matrix);
  }
  return ruins;
}
