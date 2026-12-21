import type { Summon } from '@crisol/core';
import * as THREE from 'three';
import { shared } from './dispose';
import type { Particles } from './Particles';
import { brushTexture, createPaintedBolt, updatePaintedBolt } from './paintedBolt';
import { flowSap, ICE_LIGHT, lightPool, SAP_LIGHT, sapVeins } from './paintedGlow';
import {
  crystalClusterGeometry,
  MAGIC_TONES,
  paintedSolidMaterial,
  paintedStyle,
} from './paintedMagic';
import { meteorRockGeometry, rockChunkGeometry } from './paintedRock';
import { leafClumpGeometry, limbGeometry } from './paintedTree';

/**
 * Las invocaciones en el estilo pintado (ver `paintedMagic.ts`): las de los Grandes (Gólem de
 * magma, Glaciar vivo, Planta carnívora, Hongo gigante, Chispas errantes, Enjambre, Centinela y
 * Muñeco vudú) y las de dos elementos (Fuego fatuo, Pararrayos y Guardián de musgo). El Árbol
 * ancestral tiene su propio archivo (`paintedTree.ts`). Cada una se arma con pocas piezas de
 * material pintado y se mueve en `updatePaintedSummon`.
 */

export type PaintedSummonKind =
  | 'magmaGolem'
  | 'glacier'
  | 'carnivore'
  | 'mushroom'
  | 'wisp'
  | 'lightningRod'
  | 'mossGuardian'
  | 'wanderingSpark'
  | 'swarm'
  | 'sentinel'
  | 'voodooDoll';

const PAINTED: ReadonlySet<string> = new Set<PaintedSummonKind>([
  'magmaGolem',
  'glacier',
  'carnivore',
  'mushroom',
  'wisp',
  'lightningRod',
  'mossGuardian',
  'wanderingSpark',
  'swarm',
  'sentinel',
  'voodooDoll',
]);

/** Si la invocación tiene vista pintada. */
export function hasPaintedSummon(kind: string): kind is PaintedSummonKind {
  return PAINTED.has(kind);
}

/** Lo que cada vista guarda para moverse. */
interface Rig {
  readonly kind: PaintedSummonKind;
  readonly body: THREE.Group;
  readonly parts: Readonly<Record<string, THREE.Object3D>>;
  readonly materials: Readonly<Record<string, THREE.Material>>;
  readonly pool: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> | null;
  /** Dónde estaba en el cuadro anterior, para saber si camina. */
  last: { x: number; z: number } | null;
  /** Cuánto camina (0 quieto, 1 andando), suavizado. */
  walk: number;
  /** Fase del paso, que solo avanza al caminar. */
  stride: number;
}

function rigOf(view: THREE.Object3D): Rig | undefined {
  return view.userData.paintedSummon as Rig | undefined;
}

/** La vista pintada de una invocación de los Grandes, si lo es. */
export function isPaintedSummon(view: THREE.Object3D): boolean {
  return rigOf(view) !== undefined;
}

const sphere = shared(new THREE.SphereGeometry(1, 14, 10));
const halfSphere = shared(new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2));
const toothGeometry = shared(new THREE.ConeGeometry(0.05, 0.2, 5));

/** Una hoja plana de 1 de largo (hacia +z), con la base en el origen y la punta afilada. */
const padGeometry = shared(
  (() => {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.bezierCurveTo(0.35, 0.2, 0.32, 0.72, 0, 1);
    shape.bezierCurveTo(-0.32, 0.72, -0.35, 0.2, 0, 0);
    return new THREE.ShapeGeometry(shape, 8).rotateX(Math.PI / 2);
  })(),
);

function rig(
  kind: PaintedSummonKind,
  group: THREE.Group,
  body: THREE.Group,
  parts: Record<string, THREE.Object3D>,
  materials: Record<string, THREE.Material>,
  pool: Rig['pool'] = null,
): THREE.Group {
  group.userData.paintedSummon = {
    kind,
    body,
    parts,
    materials,
    pool,
    last: null,
    walk: 0,
    stride: 0,
  } satisfies Rig;
  return group;
}

export function createPaintedSummon(kind: PaintedSummonKind, summon: Summon): THREE.Object3D {
  switch (kind) {
    case 'magmaGolem':
      return createGolem();
    case 'glacier':
      return createGlacier();
    case 'carnivore':
      return createCarnivore();
    case 'mushroom':
      return createMushroom(summon.radius);
    case 'wisp':
      return createWisp();
    case 'lightningRod':
      return createRod();
    case 'mossGuardian':
      return createGuardian();
    case 'wanderingSpark':
      return createSpark();
    case 'swarm':
      return createSwarm();
    case 'sentinel':
      return createSentinel();
    case 'voodooDoll':
      return createDoll();
  }
}

// ---------- Gólem de magma ----------

const MAGMA_CORE = new THREE.Color('#ffb347');

/**
 * Gólem de magma: roca de basalto apilada en forma de bruto, con lava en las vetas, un corazón
 * de magma en el pecho y puños enormes. Camina pesado; cuanto más herido, más arde (va a
 * estallar).
 */
function createGolem(): THREE.Group {
  const group = new THREE.Group();
  const body = new THREE.Group();
  const rock = paintedSolidMaterial({
    base: '#2e2420',
    rim: '#e0642a',
    rimStrength: 0.75,
    glow: '#5a1a06',
    glowMap: brushTexture('fuego'),
    map: brushTexture('humo'),
  });
  const piece = (
    geometry: THREE.BufferGeometry,
    sx: number,
    sy: number,
    sz: number,
    x: number,
    y: number,
    z: number,
    parent: THREE.Object3D = body,
  ) => {
    const mesh = new THREE.Mesh(geometry, rock);
    mesh.scale.set(sx, sy, sz);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  };
  // Torso ancho y encorvado, con la cabeza hundida entre los hombros.
  const torso = new THREE.Group();
  torso.position.y = 1.2;
  body.add(torso);
  piece(meteorRockGeometry(), 0.62, 0.58, 0.5, 0, 0.1, 0, torso);
  piece(rockChunkGeometry(0), 0.42, 0.34, 0.4, 0, -0.42, 0.02, torso);
  piece(rockChunkGeometry(1), 0.26, 0.24, 0.26, 0, 0.72, 0.2, torso);
  const heart = new THREE.MeshBasicMaterial({ color: MAGMA_CORE.clone().multiplyScalar(1.6) });
  const core = new THREE.Mesh(sphere, heart);
  core.scale.set(0.16, 0.2, 0.1);
  core.position.set(0.05, 0.12, 0.44);
  torso.add(core);
  const eyes = new THREE.MeshBasicMaterial({ color: MAGMA_CORE.clone().multiplyScalar(2.2) });
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(sphere, eyes);
    eye.scale.set(0.06, 0.03, 0.03);
    eye.position.set(side * 0.1, 0.74, 0.44);
    torso.add(eye);
  }
  // Brazos colgando hasta las rodillas, con puños de roca.
  const arms: THREE.Group[] = [];
  for (const side of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(side * 0.72, 0.42, 0);
    piece(rockChunkGeometry(2), 0.3, 0.3, 0.3, 0, 0, 0, arm);
    piece(rockChunkGeometry(1), 0.2, 0.36, 0.2, side * 0.08, -0.45, 0.05, arm);
    piece(meteorRockGeometry(), 0.3, 0.28, 0.3, side * 0.1, -0.88, 0.1, arm);
    torso.add(arm);
    arms.push(arm);
  }
  const legs: THREE.Group[] = [];
  for (const side of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(side * 0.3, 0.62, 0);
    piece(rockChunkGeometry(side > 0 ? 0 : 2), 0.24, 0.36, 0.26, 0, -0.32, 0, leg);
    body.add(leg);
    legs.push(leg);
  }
  group.add(body);
  const pool = paintedStyle.glow
    ? lightPool(new THREE.Color('#ff6a1f').multiplyScalar(0.25), 3)
    : null;
  if (pool) group.add(pool);
  return rig(
    'magmaGolem',
    group,
    body,
    {
      torso,
      core,
      armL: arms[0] as THREE.Object3D,
      armR: arms[1] as THREE.Object3D,
      legL: legs[0] as THREE.Object3D,
      legR: legs[1] as THREE.Object3D,
    },
    { rock, heart },
    pool,
  );
}

// ---------- Glaciar vivo ----------

/**
 * Glaciar vivo: un témpano bajo que se arrastra, erizado de cristales y con una luz fría por
 * dentro; deja escarcha y niebla por donde pasa.
 */
function createGlacier(): THREE.Group {
  const group = new THREE.Group();
  const body = new THREE.Group();
  const lit = paintedStyle.glow;
  const ice = paintedSolidMaterial({
    base: '#86bfe4',
    rim: '#eefaff',
    rimStrength: lit ? 1.25 : 1,
    glow: lit ? '#2f6aa0' : '#1c3a5a',
    map: brushTexture('agua'),
  });
  const mound = new THREE.Mesh(meteorRockGeometry(), ice);
  mound.scale.set(0.75, 0.45, 0.85);
  mound.position.y = 0.3;
  mound.castShadow = true;
  body.add(mound);
  const spikes = new THREE.Group();
  const CRYSTALS = 6;
  for (let i = 0; i < CRYSTALS; i++) {
    const crystal = new THREE.Mesh(crystalClusterGeometry(), ice);
    const angle = (i / CRYSTALS) * Math.PI * 2 + 0.3;
    const out = i === 0 ? 0 : 0.42;
    crystal.position.set(Math.sin(angle) * out, 0.45, Math.cos(angle) * out - (i === 0 ? 0.1 : 0));
    crystal.rotation.set(Math.cos(angle) * 0.5, angle, -Math.sin(angle) * 0.5);
    crystal.scale.setScalar(i === 0 ? 1.15 : 0.55 + (i % 3) * 0.12);
    crystal.castShadow = true;
    spikes.add(crystal);
  }
  body.add(spikes);
  // Dos ojos de escarcha en el frente.
  const eyes = new THREE.MeshBasicMaterial({ color: ICE_LIGHT.clone().multiplyScalar(1.8) });
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(sphere, eyes);
    eye.scale.set(0.07, 0.05, 0.04);
    eye.position.set(side * 0.18, 0.5, 0.66);
    body.add(eye);
  }
  group.add(body);
  const pool = lit ? lightPool(ICE_LIGHT.clone().multiplyScalar(0.5), 2.6) : null;
  if (pool) group.add(pool);
  return rig('glacier', group, body, { spikes, mound }, { ice }, pool);
}

// ---------- Planta carnívora ----------

/**
 * Planta carnívora: un tallo grueso de savia con hojas anchas al pie y una cabeza de dos
 * mandíbulas con dientes; por dentro arde como una brasa violeta. Espera abierta y meciéndose;
 * cuando se traga a alguien, la cabeza se hincha y mastica.
 */
function createCarnivore(): THREE.Group {
  const group = new THREE.Group();
  const body = new THREE.Group();
  const lit = paintedStyle.glow;
  const stemMaterial = paintedSolidMaterial({
    base: '#3f6a2c',
    rim: '#a8f07a',
    rimStrength: 1,
    map: brushTexture('hojas'),
    ...(lit ? sapVeins(SAP_LIGHT, 0.7, true) : {}),
  });
  const stem = new THREE.Mesh(
    limbGeometry(
      [
        new THREE.Vector3(0, -0.1, 0),
        new THREE.Vector3(0.1, 0.5, -0.05),
        new THREE.Vector3(-0.08, 1.0, 0.05),
        new THREE.Vector3(0, 1.4, 0.15),
      ],
      (u, a) => (0.22 * (1 - u) ** 0.5 + 0.1) * (1 + 0.06 * Math.sin(a * 4 + u * 6)),
      10,
      8,
    ),
    stemMaterial,
  );
  stem.castShadow = true;
  body.add(stem);
  const pad = paintedSolidMaterial({
    base: '#356024',
    rim: '#a8f07a',
    rimStrength: 0.9,
    map: brushTexture('hojas'),
  });
  pad.side = THREE.DoubleSide;
  for (let i = 0; i < 4; i++) {
    const leaf = new THREE.Mesh(padGeometry, pad);
    const angle = (i / 4) * Math.PI * 2 + 0.5;
    leaf.rotation.set(-0.25, angle, 0, 'YXZ');
    leaf.position.y = 0.05;
    leaf.scale.setScalar(1.1);
    body.add(leaf);
  }
  const jawMaterial = paintedSolidMaterial({
    base: '#7a2438',
    rim: '#ff9a5a',
    rimStrength: 1.1,
    map: brushTexture('hojas'),
  });
  jawMaterial.side = THREE.DoubleSide;
  const mouth = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#b04aff').multiplyScalar(lit ? 1.3 : 0.8),
    side: THREE.BackSide,
  });
  const teeth = paintedSolidMaterial({ base: '#efe2c4', rim: '#ffffff', rimStrength: 0.8 });
  const head = new THREE.Group();
  head.position.set(0, 1.5, 0.15);
  const jaws: THREE.Group[] = [];
  for (const side of [1, -1]) {
    const jaw = new THREE.Group();
    const shell = new THREE.Mesh(halfSphere, jawMaterial);
    shell.scale.set(0.6, 0.42, 0.62);
    shell.rotation.x = side > 0 ? 0 : Math.PI;
    shell.castShadow = true;
    const inner = new THREE.Mesh(halfSphere, mouth);
    inner.scale.set(0.55, 0.36, 0.57);
    inner.rotation.x = shell.rotation.x;
    jaw.add(shell, inner);
    for (let i = 0; i < 9; i++) {
      const angle = (i / 9) * Math.PI * 2;
      const tooth = new THREE.Mesh(toothGeometry, teeth);
      tooth.position.set(Math.cos(angle) * 0.52, side * -0.02, Math.sin(angle) * 0.54);
      tooth.rotation.x = side > 0 ? Math.PI : 0;
      jaw.add(tooth);
    }
    jaw.userData.side = side;
    jaws.push(jaw);
    head.add(jaw);
  }
  body.add(head);
  body.userData.size = 1.2;
  group.add(body);
  return rig(
    'carnivore',
    group,
    body,
    { head, upper: jaws[0] as THREE.Object3D, lower: jaws[1] as THREE.Object3D },
    { stem: stemMaterial, mouth },
  );
}

// ---------- Hongo gigante ----------

/**
 * Hongo gigante: tallo pálido y torcido con anillo, sombrero ancho violeta con manchas de luz
 * y laminillas que brillan por debajo; suelta esporas que flotan.
 */
function createMushroom(radius: number): THREE.Group {
  const group = new THREE.Group();
  const body = new THREE.Group();
  const lit = paintedStyle.glow;
  const stemMaterial = paintedSolidMaterial({
    base: '#e8dcc0',
    rim: '#c9a8ff',
    rimStrength: 0.8,
    map: brushTexture('humo'),
  });
  const stem = new THREE.Mesh(
    limbGeometry(
      [
        new THREE.Vector3(0, -0.1, 0),
        new THREE.Vector3(0.12, 0.8, 0),
        new THREE.Vector3(-0.08, 1.6, 0.05),
        new THREE.Vector3(0, 2.3, 0),
      ],
      (u) => radius * (0.36 * (1 - u) ** 2 + 0.2) + 0.03 * Math.exp(-(((u - 0.62) / 0.04) ** 2)),
      12,
      10,
    ),
    stemMaterial,
  );
  stem.castShadow = true;
  body.add(stem);
  const cap = new THREE.Group();
  cap.position.y = 2.25;
  const capMaterial = paintedSolidMaterial({
    base: '#9a46a6',
    rim: '#d79cff',
    rimStrength: lit ? 0.85 : 0.7,
    map: brushTexture('sombra'),
  });
  const dome = new THREE.Mesh(halfSphere, capMaterial);
  dome.scale.set(radius * 1.35, radius * 0.75, radius * 1.35);
  dome.castShadow = true;
  // Laminillas: un disco por debajo que brilla suave.
  const gills = new THREE.Mesh(
    shared(new THREE.CircleGeometry(1, 28).rotateX(Math.PI / 2)),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color('#9fe07a').multiplyScalar(lit ? 0.9 : 0.5),
      side: THREE.DoubleSide,
    }),
  );
  gills.scale.setScalar(radius * 1.3);
  gills.position.y = 0.01;
  cap.add(dome, gills);
  const spots = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#b8ff8a').multiplyScalar(lit ? 1.5 : 1),
  });
  for (let i = 0; i < 9; i++) {
    const spot = new THREE.Mesh(sphere, spots);
    const angle = i * 2.4;
    const d = (0.25 + (i % 3) * 0.25) * radius * 1.15;
    const k = d / (radius * 1.35);
    spot.position.set(
      Math.cos(angle) * d,
      radius * 0.75 * Math.sqrt(Math.max(0, 1 - k * k)),
      Math.sin(angle) * d,
    );
    // Plana contra el sombrero: `lookAt` deja su eje z hacia afuera.
    spot.scale.set(0.22, 0.22, 0.05).multiplyScalar(1 + (i % 2) * 0.4);
    spot.lookAt(spot.position.clone().multiply(new THREE.Vector3(2, 3, 2)));
    cap.add(spot);
  }
  body.add(cap);
  group.add(body);
  const pool = lit ? lightPool(new THREE.Color('#9fe07a').multiplyScalar(0.35), radius * 4) : null;
  if (pool) group.add(pool);
  return rig('mushroom', group, body, { cap }, { spots }, pool);
}

// ---------- Fuego fatuo y Chispas errantes ----------

/** El azul frío del corazón del Fuego fatuo. */
const WISP_BLUE = new THREE.Color('#6fb4ff');

/**
 * Fuego fatuo: una llama pintada que flota, con un corazón azul frío; deja chispas al moverse.
 * Las lenguas de la llama quedan hacia atrás, como si la arrastrara el aire.
 */
function createWisp(): THREE.Group {
  const group = new THREE.Group();
  const body = new THREE.Group();
  const flame = createPaintedBolt('brasa', 0.28, { pool: false, stretch: 0.7 });
  const heart = new THREE.Mesh(
    sphere,
    new THREE.MeshBasicMaterial({ color: WISP_BLUE.clone().multiplyScalar(1.6) }),
  );
  heart.scale.setScalar(0.1);
  body.add(flame, heart);
  group.add(body);
  const pool = paintedStyle.glow
    ? lightPool(new THREE.Color('#ff7a2a').multiplyScalar(0.35), 2)
    : null;
  if (pool) group.add(pool);
  return rig('wisp', group, body, { flame, heart }, {}, pool);
}

/** Chispa errante: una brasa chica con chispas de trueno que gira alrededor de su dueño. */
function createSpark(): THREE.Group {
  const group = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 1.3;
  const flame = createPaintedBolt('brasa', 0.16, { pool: false, stretch: 0.6 });
  body.add(flame);
  group.add(body);
  return rig('wanderingSpark', group, body, { flame }, {});
}

// ---------- Pararrayos ----------

/**
 * Pararrayos: un tótem de madera torcida atado con bandas de cobre, con un cristal de tormenta
 * en la punta que chisporrotea.
 */
function createRod(): THREE.Group {
  const group = new THREE.Group();
  const body = new THREE.Group();
  const wood = paintedSolidMaterial({
    base: '#6a4a30',
    rim: '#9fd8ff',
    rimStrength: 0.8,
    map: brushTexture('hojas'),
  });
  const pole = new THREE.Mesh(
    limbGeometry(
      [
        new THREE.Vector3(0, -0.1, 0),
        new THREE.Vector3(0.06, 0.8, 0.03),
        new THREE.Vector3(-0.05, 1.5, -0.02),
        new THREE.Vector3(0, 2.05, 0),
      ],
      (u, a) => (0.2 * (1 - u) ** 0.6 + 0.08) * (1 + 0.1 * Math.sin(a * 3 + u * 10)),
      10,
      7,
    ),
    wood,
  );
  pole.castShadow = true;
  body.add(pole);
  const copper = paintedSolidMaterial({ base: '#b8743a', rim: '#ffd9a0', rimStrength: 0.9 });
  for (const [y, r] of [
    [0.7, 0.2],
    [1.45, 0.16],
  ] as const) {
    const band = new THREE.Mesh(shared(new THREE.TorusGeometry(1, 0.22, 6, 14)), copper);
    band.scale.setScalar(r);
    band.rotation.x = Math.PI / 2;
    band.position.y = y;
    body.add(band);
  }
  const crystalMaterial = paintedSolidMaterial({
    base: '#7fc4ff',
    rim: '#f6fcff',
    rimStrength: 1.3,
    glow: '#3f8fd8',
  });
  const crystal = new THREE.Mesh(crystalClusterGeometry(), crystalMaterial);
  crystal.scale.set(0.45, 0.6, 0.45);
  crystal.position.y = 2;
  body.add(crystal);
  group.add(body);
  const pool = paintedStyle.glow
    ? lightPool(new THREE.Color('#8fd3ff').multiplyScalar(0.3), 2.4)
    : null;
  if (pool) group.add(pool);
  return rig('lightningRod', group, body, { crystal }, { crystal: crystalMaterial }, pool);
}

// ---------- Guardián de musgo ----------

/**
 * Guardián de musgo: una bestia baja de piedra con lomo de musgo, cuatro patas de roca y ojos
 * verdes que brillan. Trota detrás de su dueño.
 */
function createGuardian(): THREE.Group {
  const group = new THREE.Group();
  const body = new THREE.Group();
  const stone = paintedSolidMaterial({
    base: '#7a7d72',
    rim: '#a8f07a',
    rimStrength: 0.7,
    map: brushTexture('humo'),
  });
  const moss = paintedSolidMaterial({
    base: '#4f8a34',
    rim: '#9fdc6e',
    rimStrength: 0.55,
    map: brushTexture('hojas'),
  });
  const torso = new THREE.Group();
  torso.position.y = 0.72;
  body.add(torso);
  const trunk = new THREE.Mesh(meteorRockGeometry(), stone);
  trunk.scale.set(0.58, 0.42, 0.72);
  trunk.castShadow = true;
  const back = new THREE.Mesh(leafClumpGeometry(5), moss);
  back.scale.set(0.5, 0.26, 0.62);
  back.position.set(0, 0.3, -0.05);
  back.castShadow = true;
  const head = new THREE.Mesh(rockChunkGeometry(1), stone);
  head.scale.set(0.3, 0.26, 0.32);
  head.position.set(0, 0.12, 0.72);
  const tuft = new THREE.Mesh(leafClumpGeometry(9), moss);
  tuft.scale.set(0.2, 0.12, 0.2);
  tuft.position.set(0, 0.36, 0.66);
  torso.add(trunk, back, head, tuft);
  const eyes = new THREE.MeshBasicMaterial({
    color: new THREE.Color(SAP_LIGHT).multiplyScalar(1.8),
  });
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(sphere, eyes);
    eye.scale.set(0.05, 0.035, 0.03);
    eye.position.set(side * 0.13, 0.18, 1.0);
    torso.add(eye);
  }
  const legs: THREE.Object3D[] = [];
  for (const [lx, lz] of [
    [-0.36, 0.38],
    [0.36, 0.38],
    [-0.36, -0.38],
    [0.36, -0.38],
  ] as const) {
    const leg = new THREE.Group();
    leg.position.set(lx, 0.55, lz);
    const foot = new THREE.Mesh(rockChunkGeometry(lx > 0 ? 0 : 2), stone);
    foot.scale.set(0.15, 0.3, 0.16);
    foot.position.y = -0.3;
    foot.castShadow = true;
    leg.add(foot);
    body.add(leg);
    legs.push(leg);
  }
  group.add(body);
  return rig(
    'mossGuardian',
    group,
    body,
    {
      torso,
      leg0: legs[0] as THREE.Object3D,
      leg1: legs[1] as THREE.Object3D,
      leg2: legs[2] as THREE.Object3D,
      leg3: legs[3] as THREE.Object3D,
    },
    {},
  );
}

// ---------- Enjambre ----------

const BUGS = 16;
const bugGeometry = shared(new THREE.SphereGeometry(1, 6, 4));
const wingGeometry = shared(
  new THREE.PlaneGeometry(1, 0.5).translate(0.5, 0, 0).rotateX(-Math.PI / 2),
);

/**
 * Enjambre: escarabajos de caparazón verde y alas que relumbran, en una nube que zumbea
 * alrededor de su presa.
 */
function createSwarm(): THREE.Group {
  const group = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 1.2;
  const shell = paintedSolidMaterial({ base: '#2f5a24', rim: '#c8ff8a', rimStrength: 1 });
  const wing = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#c8ff8a').multiplyScalar(0.9),
    transparent: true,
    opacity: 0.4,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  for (let i = 0; i < BUGS; i++) {
    const bug = new THREE.Group();
    const back = new THREE.Mesh(bugGeometry, shell);
    back.scale.set(0.05, 0.04, 0.08);
    bug.add(back);
    for (const side of [-1, 1]) {
      const w = new THREE.Mesh(wingGeometry, wing);
      w.scale.set(side * 0.12, 1, 0.12);
      w.position.y = 0.03;
      w.userData.side = side;
      bug.add(w);
    }
    bug.userData.phase = i * 1.7;
    bug.userData.radius = 0.25 + (i % 5) * 0.12;
    body.add(bug);
  }
  group.add(body);
  return rig('swarm', group, body, {}, {});
}

// ---------- Centinela ----------

/**
 * Centinela: un ojo de sombra que flota, con párpados de piedra oscura e iris violeta, y jirones
 * de sombra que cuelgan debajo y se mecen.
 */
function createSentinel(): THREE.Group {
  const group = new THREE.Group();
  const body = new THREE.Group();
  const eye = new THREE.Group();
  eye.position.y = 2.2;
  const lid = paintedSolidMaterial({
    base: '#4a3560',
    rim: '#c08aff',
    rimStrength: 1.1,
    map: brushTexture('sombra'),
  });
  const ball = new THREE.Mesh(
    sphere,
    paintedSolidMaterial({ base: '#d8cfe6', rim: '#ffffff', rimStrength: 0.6 }),
  );
  ball.scale.setScalar(0.3);
  const iris = new THREE.Mesh(
    sphere,
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(MAGIC_TONES.umbra[1]).multiplyScalar(1.5),
    }),
  );
  iris.scale.set(0.15, 0.15, 0.05);
  iris.position.z = 0.27;
  const pupil = new THREE.Mesh(sphere, new THREE.MeshBasicMaterial({ color: '#0a0610' }));
  pupil.scale.set(0.05, 0.09, 0.03);
  pupil.position.z = 0.31;
  const lids: THREE.Mesh[] = [];
  for (const side of [1, -1]) {
    const half = new THREE.Mesh(halfSphere, lid);
    half.scale.setScalar(0.34);
    half.rotation.x = side > 0 ? -0.55 : Math.PI + 0.55;
    eye.add(half);
    lids.push(half);
  }
  eye.add(ball, iris, pupil);
  const tendrilMaterial = paintedSolidMaterial({
    base: '#1e1030',
    rim: '#a35cff',
    rimStrength: 1,
    map: brushTexture('sombra'),
  });
  const tendrils = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    const angle = (i / 4) * Math.PI * 2 + 0.4;
    const t = new THREE.Mesh(
      limbGeometry(
        [
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(Math.sin(angle) * 0.18, -0.35, Math.cos(angle) * 0.18),
          new THREE.Vector3(Math.sin(angle) * 0.1, -0.75, Math.cos(angle) * 0.1),
          new THREE.Vector3(Math.sin(angle) * 0.22, -1.05, Math.cos(angle) * 0.22),
        ],
        (u) => 0.07 * (1 - u) + 0.01,
        8,
        5,
      ),
      tendrilMaterial,
    );
    t.position.y = -0.2;
    tendrils.add(t);
  }
  eye.add(tendrils);
  body.add(eye);
  group.add(body);
  return rig('sentinel', group, body, { eye, tendrils }, {});
}

// ---------- Muñeco vudú ----------

/**
 * Muñeco vudú: un muñeco de arpillera cosido, con botones por ojos, una costura en el pecho y
 * dos alfileres de cabeza violeta clavados.
 */
function createDoll(): THREE.Group {
  const group = new THREE.Group();
  const body = new THREE.Group();
  const cloth = paintedSolidMaterial({
    base: '#a07a4c',
    rim: '#c08aff',
    rimStrength: 0.9,
    map: brushTexture('humo'),
  });
  const trunk = new THREE.Mesh(
    limbGeometry(
      [
        new THREE.Vector3(0, 0.15, 0),
        new THREE.Vector3(0, 0.45, 0.02),
        new THREE.Vector3(0, 0.72, 0),
      ],
      (u) => 0.2 - 0.05 * u,
      6,
      8,
    ),
    cloth,
  );
  trunk.castShadow = true;
  const head = new THREE.Mesh(sphere, cloth);
  head.scale.set(0.24, 0.22, 0.22);
  head.position.y = 0.92;
  const limbs: THREE.Mesh[] = [];
  for (const [x, y, rz] of [
    [-0.24, 0.55, 0.9],
    [0.24, 0.55, -0.9],
    [-0.1, 0.12, 0.15],
    [0.1, 0.12, -0.15],
  ] as const) {
    const limb = new THREE.Mesh(sphere, cloth);
    limb.scale.set(0.07, 0.18, 0.07);
    limb.position.set(x, y, 0);
    limb.rotation.z = rz;
    limbs.push(limb);
  }
  const button = new THREE.MeshBasicMaterial({ color: '#16101c' });
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(sphere, button);
    eye.scale.set(0.05, 0.05, 0.02);
    eye.position.set(side * 0.08, 0.95, 0.2);
    body.add(eye);
  }
  const stitch = new THREE.Mesh(
    sphere,
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(MAGIC_TONES.umbra[1]).multiplyScalar(1.2),
    }),
  );
  stitch.scale.set(0.12, 0.012, 0.01);
  stitch.position.set(0, 0.5, 0.19);
  stitch.rotation.z = 0.4;
  const pinMaterial = paintedSolidMaterial({ base: '#c8c8d0', rim: '#ffffff', rimStrength: 0.7 });
  const pinHead = new THREE.MeshBasicMaterial({
    color: new THREE.Color(MAGIC_TONES.umbra[1]).multiplyScalar(1.6),
  });
  for (const [x, y, tilt] of [
    [0.08, 0.98, -0.5],
    [-0.1, 0.48, 0.6],
  ] as const) {
    const pin = new THREE.Group();
    pin.position.set(x, y, 0.15);
    pin.rotation.set(tilt, 0, tilt);
    const shaft = new THREE.Mesh(
      shared(new THREE.CylinderGeometry(0.012, 0.012, 0.42, 4)),
      pinMaterial,
    );
    shaft.position.y = 0.1;
    const tip = new THREE.Mesh(sphere, pinHead);
    tip.scale.setScalar(0.045);
    tip.position.y = 0.31;
    pin.add(shaft, tip);
    body.add(pin);
  }
  body.add(trunk, head, stitch, ...limbs);
  group.add(body);
  const pool = paintedStyle.glow
    ? lightPool(new THREE.Color('#a35cff').multiplyScalar(0.35), 1.8)
    : null;
  if (pool) group.add(pool);
  return rig('voodooDoll', group, body, { head }, { pinHead }, pool);
}

// ---------- Movimiento ----------

/** Brota del suelo en `seconds` con un rebote; devuelve de 0 a 1. */
function sprout(summon: Summon, seconds: number): number {
  const age = (summon.durationTicks - summon.ticksLeft) / 30;
  const t = Math.min(1, age / seconds);
  const back = 1.6;
  return 1 + (back + 1) * (t - 1) ** 3 + back * (t - 1) ** 2;
}

export function updatePaintedSummon(
  view: THREE.Object3D,
  summon: Summon,
  time: number,
  particles: Particles,
): void {
  const rig = rigOf(view);
  if (!rig) return;
  const { x, z } = view.position;
  const last = rig.last ?? { x, z };
  const moved = Math.hypot(x - last.x, z - last.z);
  rig.last = { x, z };
  rig.walk += ((moved > 0.005 ? 1 : 0) - rig.walk) * 0.2;
  rig.stride += moved * 3.2;
  const grown = Math.max(0.05, sprout(summon, 0.5));
  const size = (rig.body.userData.size as number | undefined) ?? 1;
  const wide = Math.min(1, 0.5 + grown * 0.5) * size;
  rig.body.scale.set(wide, grown * size, wide);
  if (rig.pool) rig.pool.material.opacity = Math.min(1, grown);
  const hurt = 1 - summon.hp / summon.maxHp;
  switch (rig.kind) {
    case 'magmaGolem': {
      const p = rig.parts;
      const step = Math.sin(rig.stride);
      const breathe = Math.sin(time * 2.2) * 0.03;
      (p.torso as THREE.Object3D).position.y = 1.2 + Math.abs(step) * 0.06 * rig.walk + breathe;
      (p.torso as THREE.Object3D).rotation.z = step * 0.05 * rig.walk;
      (p.armL as THREE.Object3D).rotation.x = step * 0.6 * rig.walk + breathe;
      (p.armR as THREE.Object3D).rotation.x = -step * 0.6 * rig.walk - breathe;
      (p.legL as THREE.Object3D).rotation.x = -step * 0.5 * rig.walk;
      (p.legR as THREE.Object3D).rotation.x = step * 0.5 * rig.walk;
      // Cuanto más herido, más arde la lava y más rápido late el corazón: está por estallar.
      const beat = 0.5 + 0.5 * Math.sin(time * (4 + hurt * 14));
      const rock = rig.materials.rock as THREE.MeshToonMaterial;
      rock.emissiveIntensity = 0.15 + hurt * 1.2 + beat * 0.15 * (1 + hurt);
      const heart = rig.materials.heart as THREE.MeshBasicMaterial;
      heart.color.copy(MAGMA_CORE).multiplyScalar(1.4 + beat * (0.6 + hurt));
      (p.core as THREE.Object3D).scale.set(0.16, 0.2, 0.1).multiplyScalar(1 + beat * 0.15);
      if (rig.pool) rig.pool.material.opacity = Math.min(1, grown) * (0.6 + 0.4 * beat);
      if (Math.random() < 0.25 + hurt * 0.4) {
        particles.emit({
          x: x + (Math.random() - 0.5) * 0.9,
          y: 1 + Math.random() * 1.1,
          z: z + (Math.random() - 0.5) * 0.9,
          vy: 1.2,
          color: new THREE.Color('#ff7a2a').multiplyScalar(1.6),
          life: 0.6,
          size: 0.2,
          gravity: 1,
          shape: 'ember',
        });
      }
      if (Math.random() < 0.06) {
        particles.emit({
          x: x + (Math.random() - 0.5) * 0.4,
          y: 2.1,
          z: z + (Math.random() - 0.5) * 0.4,
          vy: 0.8,
          color: new THREE.Color('#3a2e2a'),
          life: 1.4,
          size: 0.5,
          gravity: 0.4,
          shape: 'smoke',
        });
      }
      return;
    }
    case 'glacier': {
      // Se arrastra: el cuerpo se estira y se encoge, y los cristales se mecen.
      const crawl = Math.sin(rig.stride * 1.5) * rig.walk;
      rig.body.scale.y *= 1 + crawl * 0.06;
      rig.body.scale.z *= 1 - crawl * 0.05;
      (rig.parts.spikes as THREE.Object3D).rotation.z = Math.sin(time * 2) * 0.04;
      (rig.parts.mound as THREE.Object3D).rotation.y = Math.sin(time * 0.7) * 0.1;
      if (Math.random() < 0.15) {
        particles.emit({
          x: x + (Math.random() - 0.5) * 1.3,
          y: 0.1,
          z: z + (Math.random() - 0.5) * 1.3,
          vx: (Math.random() - 0.5) * 0.3,
          vy: 0.25,
          vz: (Math.random() - 0.5) * 0.3,
          color: new THREE.Color('#9cc4e8').multiplyScalar(0.45),
          life: 1.1,
          size: 0.7,
          gravity: 0.1,
          shape: 'smoke',
        });
      }
      if (Math.random() < 0.12) {
        particles.emit({
          x: x + (Math.random() - 0.5) * 0.9,
          y: 0.9 + Math.random() * 0.6,
          z: z + (Math.random() - 0.5) * 0.9,
          vy: -0.3,
          color: ICE_LIGHT.clone().multiplyScalar(1.4),
          life: 0.7,
          size: 0.16,
          shape: 'shard',
        });
      }
      return;
    }
    case 'carnivore': {
      const head = rig.parts.head as THREE.Object3D;
      const full = summon.targetId !== null;
      // Abierta y esperando, o cerrada y masticando.
      const open = full
        ? 0.04 + 0.05 * Math.abs(Math.sin(time * 8))
        : 0.42 + 0.1 * Math.sin(time * 3);
      (rig.parts.upper as THREE.Object3D).rotation.x = -open;
      (rig.parts.lower as THREE.Object3D).rotation.x = open * 0.6;
      head.scale.setScalar(full ? 1.25 + 0.05 * Math.sin(time * 8) : 1);
      head.rotation.z = Math.sin(time * 2) * 0.1;
      head.position.x = Math.sin(time * 1.3) * 0.08;
      flowSap(rig.materials.stem as THREE.MeshToonMaterial, time * (full ? 2 : 1));
      if (Math.random() < (full ? 0.3 : 0.05)) {
        particles.emit({
          x: x + (Math.random() - 0.5) * 0.4,
          y: 1.4,
          z: z + (Math.random() - 0.5) * 0.4,
          vy: full ? 1 : -0.6,
          color: new THREE.Color('#c070ff').multiplyScalar(1.3),
          life: 0.6,
          size: 0.18,
          gravity: full ? 0 : -3,
          shape: full ? 'ember' : 'drop',
        });
      }
      return;
    }
    case 'mushroom': {
      const cap = rig.parts.cap as THREE.Object3D;
      // Cuando lo golpean, el sombrero se encoge un instante y se sacude.
      const squash = 1 - hurt * 0.08;
      cap.scale.set(squash, 1 + Math.sin(time * 1.6) * 0.03, squash);
      cap.rotation.z = Math.sin(time * 0.9 + summon.id) * 0.04;
      const spots = rig.materials.spots as THREE.MeshBasicMaterial;
      spots.color.setRGB(0.72, 1, 0.54).multiplyScalar(0.85 + 0.15 * Math.sin(time * 2.5));
      if (Math.random() < 0.18) {
        const angle = Math.random() * Math.PI * 2;
        const d = Math.random() * summon.radius * 1.6;
        particles.emit({
          x: x + Math.cos(angle) * d,
          y: 2 + Math.random() * 0.4,
          z: z + Math.sin(angle) * d,
          vx: (Math.random() - 0.5) * 0.3,
          vy: -0.25,
          vz: (Math.random() - 0.5) * 0.3,
          color: new THREE.Color('#c8ff9a').multiplyScalar(1.3),
          life: 2.2,
          size: 0.14,
        });
      }
      return;
    }

    case 'wisp': {
      const y = 1.1 + Math.sin(time * 5 + summon.id) * 0.15;
      rig.body.position.y = y;
      updatePaintedBolt(rig.parts.flame as THREE.Object3D, time);
      (rig.parts.heart as THREE.Object3D).scale.setScalar(0.1 + 0.02 * Math.sin(time * 14));
      if (Math.random() < 0.5) {
        particles.emit({
          x: x + (Math.random() - 0.5) * 0.2,
          y: y + (Math.random() - 0.5) * 0.2,
          z: z + (Math.random() - 0.5) * 0.2,
          vy: 0.8,
          color:
            Math.random() < 0.6
              ? new THREE.Color('#ff8a3a').multiplyScalar(1.4)
              : WISP_BLUE.clone().multiplyScalar(1.3),
          life: 0.45,
          size: 0.18,
          shape: 'ember',
        });
      }
      return;
    }
    case 'wanderingSpark': {
      updatePaintedBolt(rig.parts.flame as THREE.Object3D, time + summon.slot);
      if (Math.random() < 0.3) {
        particles.emit({
          x,
          y: 1.3,
          z,
          vx: (Math.random() - 0.5) * 1.5,
          vy: (Math.random() - 0.5) * 1.5,
          vz: (Math.random() - 0.5) * 1.5,
          color: new THREE.Color(Math.random() < 0.7 ? '#ff8a3a' : '#bfe6ff').multiplyScalar(1.4),
          life: 0.2,
          size: 0.14,
          shape: 'spark',
        });
      }
      return;
    }
    case 'lightningRod': {
      const crystal = rig.parts.crystal as THREE.Object3D;
      crystal.rotation.y = time * 0.8;
      const flicker = Math.random() < 0.15 ? 1 : 0;
      (rig.materials.crystal as THREE.MeshToonMaterial).emissiveIntensity = 0.9 + flicker * 0.8;
      if (rig.pool) rig.pool.material.opacity = Math.min(1, grown) * (0.6 + flicker * 0.4);
      if (Math.random() < 0.25) {
        const angle = Math.random() * Math.PI * 2;
        particles.emit({
          x: x + Math.cos(angle) * 0.2,
          y: 2.3,
          z: z + Math.sin(angle) * 0.2,
          vx: Math.cos(angle) * 2,
          vy: (Math.random() - 0.5) * 2,
          vz: Math.sin(angle) * 2,
          color: new THREE.Color('#bfe6ff').multiplyScalar(1.4),
          life: 0.15,
          size: 0.16,
          shape: 'bolt',
        });
      }
      return;
    }
    case 'mossGuardian': {
      const step = Math.sin(rig.stride * 1.4);
      const torso = rig.parts.torso as THREE.Object3D;
      torso.position.y = 0.72 + Math.abs(step) * 0.07 * rig.walk + Math.sin(time * 2) * 0.015;
      // Se sacude más cuanto menos vida le queda: se está agrietando.
      torso.rotation.z = hurt * 0.12 * Math.sin(time * 20);
      for (let i = 0; i < 4; i++) {
        const leg = rig.parts[`leg${i}`] as THREE.Object3D;
        leg.rotation.x = (i === 0 || i === 3 ? 1 : -1) * step * 0.55 * rig.walk;
      }
      return;
    }
    case 'swarm': {
      rig.body.position.y = 1.2;
      for (const bug of rig.body.children) {
        const phase = bug.userData.phase as number;
        const r = bug.userData.radius as number;
        const a = time * 9 + phase;
        bug.position.set(
          Math.cos(a) * r,
          Math.sin(time * 13 + phase * 2) * 0.35,
          Math.sin(time * 11 + phase) * r,
        );
        bug.rotation.y = -a;
        // Las alas baten rápido.
        const beat = Math.sin(time * 60 + phase) * 0.9;
        for (const wing of bug.children) {
          const side = wing.userData.side as number | undefined;
          if (side) wing.rotation.z = side * beat;
        }
      }
      if (Math.random() < 0.2) {
        particles.emit({
          x: x + (Math.random() - 0.5) * 0.8,
          y: 1.2 + (Math.random() - 0.5) * 0.5,
          z: z + (Math.random() - 0.5) * 0.8,
          color: new THREE.Color('#c8ff8a').multiplyScalar(1.2),
          life: 0.3,
          size: 0.08,
        });
      }
      return;
    }
    case 'sentinel': {
      const eye = rig.parts.eye as THREE.Object3D;
      eye.position.y = 2.2 + Math.sin(time * 1.5 + summon.id) * 0.12;
      // Mira de un lado a otro, despacio.
      eye.rotation.y = Math.sin(time * 0.6 + summon.id) * Math.PI;
      const tendrils = rig.parts.tendrils as THREE.Object3D;
      tendrils.children.forEach((t, i) => {
        t.rotation.x = Math.sin(time * 1.8 + i * 1.3) * 0.18;
        t.rotation.z = Math.cos(time * 1.5 + i) * 0.15;
      });
      if (Math.random() < 0.12) {
        particles.emit({
          x: x + (Math.random() - 0.5) * 0.4,
          y: eye.position.y - 1,
          z: z + (Math.random() - 0.5) * 0.4,
          vy: -0.3,
          color: new THREE.Color(MAGIC_TONES.umbra[0]).multiplyScalar(0.9),
          life: 0.9,
          size: 0.35,
          shape: 'shadow',
        });
      }
      return;
    }
    case 'voodooDoll': {
      const head = rig.parts.head as THREE.Object3D;
      head.rotation.z = Math.sin(time * 5) * 0.25;
      // Cada golpe que recibe lo sacude.
      rig.body.rotation.z = Math.sin(time * 3) * 0.05;
      const pin = rig.materials.pinHead as THREE.MeshBasicMaterial;
      pin.color.set(MAGIC_TONES.umbra[1]).multiplyScalar(1.3 + 0.4 * Math.sin(time * 4));
      if (Math.random() < 0.1) {
        particles.emit({
          x,
          y: 1.1,
          z,
          vy: 0.6,
          color: new THREE.Color(MAGIC_TONES.umbra[1]).multiplyScalar(1.1),
          life: 0.7,
          size: 0.22,
          shape: 'shadow',
        });
      }
      return;
    }
  }
}
