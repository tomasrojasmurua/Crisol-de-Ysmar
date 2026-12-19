import type { Strike } from '@crisol/core';
import * as THREE from 'three';
import { shared } from './dispose';
import type { Particles } from './Particles';
import { brushTexture, RAMP, setUniform } from './paintedBolt';
import { lightHalo, lightPool, WATER_LIGHT } from './paintedGlow';
import { paintedStyle } from './paintedMagic';
import { FOAM_LIGHT, FOAM_TONES, foamMaterial, WATER_TONES } from './paintedWave';

/**
 * El Géiser pintado (ver `paintedMagic.ts`). Mientras avisa, el suelo se moja y se oscurece en
 * el círculo, burbujea y escupe chorritos cada vez más seguidos. Al reventar, una columna de
 * agua pintada sale de golpe a seis metros, con una corona de espuma arriba que se abre como un
 * paraguas y cae; la columna se sostiene un instante, se desploma y deja el suelo mojado, que
 * se seca. Es la misma agua del Maremoto (tonos, pincel y espuma).
 *
 * La vista es la del aviso y sigue después del golpe (`userData.linger`, ver `SpellViews`): la
 * columna sale justo cuando el núcleo quita el aviso.
 */

/** Alto de la columna y cuánto tarda en subir, sostenerse, caer y secarse el suelo. */
const HEIGHT = 5.6;
const RISE = 0.14;
const HOLD = 0.45;
const FALL = 0.5;
const DRY = 2.6;
/** El ancho de la columna, en fracción del radio del golpe (el muñeco queda adentro). */
const COLUMN_WIDTH = 0.42;

/** La luna de la arena (ver `ArenaView`). */
const MOON = new THREE.Vector3(-12, 22, 10).normalize();
const SPRAY_MATTE = new THREE.Color('#cfe6ff');
const SPRAY_DEEP_MATTE = new THREE.Color('#6aa6ea');
/** Con luz, las gotas brillan (pasan el umbral del resplandor) como las de antes. */
const SPRAY_LIT = new THREE.Color('#bfeaff').multiplyScalar(1.7);
const SPRAY_DEEP_LIT = WATER_LIGHT.clone().multiplyScalar(1.5);
let SPRAY = SPRAY_MATTE;
let SPRAY_DEEP = SPRAY_DEEP_MATTE;
/** Las gotas del estilo elegido (con luz o mate). */
function sprayTones(): void {
  SPRAY = paintedStyle.glow ? SPRAY_LIT : SPRAY_MATTE;
  SPRAY_DEEP = paintedStyle.glow ? SPRAY_DEEP_LIT : SPRAY_DEEP_MATTE;
}
const RING_INK = new THREE.Color('#1c5cc8');

function smoothstep(edge0: number, edge1: number, v: number): number {
  const t = Math.min(1, Math.max(0, (v - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** Un número fijo entre 0 y 1 por índice. */
function hash(i: number): number {
  const x = Math.sin(i * 91.7 + 47.3) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * La columna, de alto 1: ancha y abierta en el pie, angosta al subir y con un bulto arriba, donde
 * el agua frena y se abre. Abierta arriba y abajo (la tapa la pone la corona de espuma).
 */
const columnGeometry = shared(
  new THREE.LatheGeometry(
    [
      [1.6, 0],
      [1.4, 0.012],
      [1.18, 0.035],
      [1.0, 0.075],
      [0.84, 0.16],
      [0.74, 0.32],
      [0.66, 0.52],
      [0.62, 0.7],
      [0.7, 0.82],
      [0.86, 0.91],
      [0.8, 0.97],
      [0.4, 1.01],
    ].map(([r, y]) => new THREE.Vector2(r, y)),
    48,
  ),
);

/** El agua de la columna: los tonos y el pincel del Maremoto, corriendo hacia arriba. */
function columnMaterial(): THREE.ShaderMaterial {
  const [t0, t1, t2, t3] = WATER_TONES;
  const [f0, f1, f2] = FOAM_TONES;
  const material = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uWater: { value: null },
        uCloud: { value: null },
        uTime: { value: 0 },
        uFade: { value: 1 },
        uHeight: { value: HEIGHT },
        uMagic: { value: paintedStyle.glow ? 1 : 0 },
        uGlowColor: { value: WATER_LIGHT.clone().multiplyScalar(1.6) },
        uLight: { value: MOON.clone() },
        uTone0: { value: new THREE.Color(t0) },
        uTone1: { value: new THREE.Color(t1) },
        uTone2: { value: new THREE.Color(t2) },
        uTone3: { value: new THREE.Color(t3) },
        uFoam0: { value: new THREE.Color(f0) },
        uFoam1: { value: new THREE.Color(f1) },
        uFoam2: { value: new THREE.Color(f2).multiplyScalar(FOAM_LIGHT) },
      },
    ]),
    vertexShader: /* glsl */ `
      #include <fog_pars_vertex>
      uniform sampler2D uCloud;
      uniform float uTime;
      varying vec3 vWorld;
      varying vec3 vNormalW;
      varying vec2 vUv;
      varying float vUp;
      void main() {
        vUv = uv;
        vUp = position.y;
        // Se mece y se abulta: el agua que sale a presión no es un tubo liso.
        float lump = texture2D( uCloud, vec2( uv.x * 2.0, position.y * 0.8 - uTime * 1.6 ) ).r;
        float lump2 = texture2D( uCloud, vec2( uv.x * 4.0 + 0.4, position.y * 1.6 - uTime * 2.4 ) ).r;
        // La falda del pie queda lisa contra el suelo: abultada se ve como estrella de hielo.
        float skirt = smoothstep( 0.03, 0.14, position.y );
        vec3 p = position + normal * ( ( lump - 0.45 ) * 0.42 + ( lump2 - 0.5 ) * 0.2 ) * skirt;
        // La falda se ondula despacio, como agua que corre por el suelo.
        p.xz *= 1.0 + ( 1.0 - skirt ) * ( lump - 0.5 ) * 0.25;
        p.x += sin( position.y * 5.0 + uTime * 9.0 ) * 0.1 * position.y;
        p.z += cos( position.y * 4.0 + uTime * 7.0 ) * 0.1 * position.y;
        vec4 world = modelMatrix * vec4( p, 1.0 );
        vWorld = world.xyz;
        vNormalW = normalize( mat3( modelMatrix ) * normal );
        vec4 mvPosition = viewMatrix * world;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <fog_pars_fragment>
      uniform sampler2D uWater;
      uniform sampler2D uCloud;
      uniform float uTime;
      uniform float uFade;
      uniform float uHeight;
      uniform float uMagic;
      uniform vec3 uGlowColor;
      uniform vec3 uLight;
      uniform vec3 uTone0;
      uniform vec3 uTone1;
      uniform vec3 uTone2;
      uniform vec3 uTone3;
      uniform vec3 uFoam0;
      uniform vec3 uFoam1;
      uniform vec3 uFoam2;
      varying vec3 vWorld;
      varying vec3 vNormalW;
      varying vec2 vUv;
      varying float vUp;
      ${RAMP}
      void main() {
        vec3 n = normalize( vNormalW ) * ( gl_FrontFacing ? 1.0 : -1.0 );
        float facing = clamp( dot( n, normalize( cameraPosition - vWorld ) ), 0.0, 1.0 );
        float lambert = dot( n, uLight );
        float light = 0.5 * smoothstep( -0.2, -0.08, lambert ) + 0.5 * smoothstep( 0.32, 0.44, lambert );
        // Vetas que suben rápido, estiradas a lo alto.
        float flow = texture2D( uWater, vec2( vUv.x * 3.0, vUp * 0.5 - uTime * 1.6 ) ).r;
        float swirl = texture2D( uWater, vec2( vUv.x * 5.0 + 0.3, vUp * 0.9 - uTime * 2.3 ) ).r;
        float v = 0.02 + light * 0.26 + vUp * 0.36 + ( flow - 0.5 ) * 0.34 + ( swirl - 0.5 ) * 0.12;
        vec3 color = ramp( v );
        float streak = smoothstep( 0.8, 0.9, flow ) * smoothstep( -0.1, 0.3, lambert );
        color = mix( color, uTone2, streak * 0.5 );
        float rim = smoothstep( 0.4, 0.12, facing );
        color = mix( color, uTone2, rim * 0.45 );
        // Espuma en el pie (donde el agua revienta el suelo) y en el bulto de arriba.
        float cloud = texture2D( uCloud, vec2( vUv.x * 2.5, vUp * 1.2 - uTime * 0.9 ) ).r;
        float foamZone = max( 1.0 - smoothstep( 0.06, 0.24, vUp ), smoothstep( 0.78, 0.92, vUp ) );
        // Agua blanca: vetas de espuma que suben por la columna, más hacia arriba.
        float white = smoothstep( 0.74, 0.84, flow * 0.7 + cloud * 0.45 ) * smoothstep( 0.15, 0.6, vUp );
        float foam = max( smoothstep( 0.5, 0.6, foamZone + ( cloud - 0.5 ) * 0.8 ), white * 0.85 );
        float foamLight = clamp( cloud * 0.6 + light * 0.36 + facing * 0.1, 0.0, 1.0 );
        vec3 foamColor = mix( uFoam0, uFoam1, smoothstep( 0.3, 0.42, foamLight ) );
        foamColor = mix( foamColor, uFoam2, smoothstep( 0.62, 0.72, foamLight ) );
        color = mix( color, foamColor, foam );
        // Con luz: el agua brilla por el borde y en las vetas, y la espuma se enciende un poco.
        float shine = rim * 0.9 + streak * 0.8 + smoothstep( 0.7, 0.95, flow ) * 0.35 + foam * 0.3;
        color += uGlowColor * shine * uMagic;
        // Se deshace en pinceladas al caer, primero arriba.
        float soft = texture2D( uCloud, vec2( vUv.x * 2.5, vUp * 1.2 - uTime * 0.9 ), 2.0 ).r;
        if ( soft * 0.7 + vUp * 0.35 > uFade * 1.05 ) discard;
        // Agua delgada al centro de la columna: se adivina lo que queda adentro.
        float alpha = mix( 0.62, 1.0, max( rim, foam ) );
        gl_FragColor = vec4( color, alpha );
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
    fog: true,
    side: THREE.DoubleSide,
    transparent: true,
  });
  setUniform(material, 'uWater', brushTexture('agua'));
  setUniform(material, 'uCloud', brushTexture('humo'));
  return material;
}

/**
 * El suelo del géiser: mientras avisa, un círculo de agua oscura que se llena desde el centro,
 * con el borde marcado en tinta de Marea; después del golpe, suelo mojado que se seca por manchas.
 */
function poolMaterial(): THREE.ShaderMaterial {
  const material = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uCloud: { value: null },
        uTime: { value: 0 },
        uProgress: { value: 0 },
        uWet: { value: 0 },
        uRing: { value: 1 },
        uInk: { value: RING_INK },
        uDark: { value: new THREE.Color('#081a3c') },
        uGlint: { value: new THREE.Color('#7fb0e8').multiplyScalar(0.6) },
      },
    ]),
    vertexShader: /* glsl */ `
      #include <fog_pars_vertex>
      varying vec2 vLocal;
      void main() {
        vLocal = position.xz;
        vec4 mvPosition = modelViewMatrix * vec4( position, 1.0 );
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <fog_pars_fragment>
      uniform sampler2D uCloud;
      uniform float uTime;
      uniform float uProgress;
      uniform float uWet;
      uniform float uRing;
      uniform vec3 uInk;
      uniform vec3 uDark;
      uniform vec3 uGlint;
      varying vec2 vLocal;
      void main() {
        // vLocal en radios del golpe: 1 es el borde del círculo.
        float r = length( vLocal );
        float blot = texture2D( uCloud, vLocal * 0.35 + 0.2 ).r;
        float fine = texture2D( uCloud, vLocal * 0.9 - vec2( 0.0, uTime * 0.05 ) ).r;
        // El agua sube desde el centro mientras avisa.
        float fill = 1.0 - smoothstep( uProgress * 1.05 - 0.1, uProgress * 1.05 + 0.1, r + ( blot - 0.5 ) * 0.35 );
        // El borde del aviso: un anillo de tinta quebrado por el pincel.
        float ring = smoothstep( 0.86, 0.94, r + ( fine - 0.5 ) * 0.08 ) * ( 1.0 - smoothstep( 0.98, 1.04, r + ( fine - 0.5 ) * 0.08 ) );
        // Después, mojado hasta pasado el borde, que se seca por manchas.
        float wetEdge = 1.0 - smoothstep( 1.05, 1.45, r + ( blot - 0.5 ) * 0.6 );
        float wet = wetEdge * smoothstep( 0.0, 0.3, uWet * 1.3 - ( 1.0 - blot ) * 0.6 );
        float water = max( fill, wet );
        float glint = smoothstep( 0.72, 0.8, fine ) * water;
        vec3 color = mix( uDark, uGlint, glint );
        float alpha = water * ( 0.6 + glint * 0.25 ) + fill * 0.12;
        color = mix( color, uInk, ring * uRing );
        alpha = max( alpha, ring * 0.8 * uRing );
        if ( alpha < 0.01 ) discard;
        gl_FragColor = vec4( color, alpha );
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
    fog: true,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
  });
  setUniform(material, 'uCloud', brushTexture('humo'));
  return material;
}

const poolGeometry = shared(new THREE.PlaneGeometry(3, 3).rotateX(-Math.PI / 2));
const blobGeometry = shared(new THREE.SphereGeometry(1, 12, 9));

/**
 * Una nube de espuma de la corona: hacia dónde sale y cuánto mide. La espuma del pie la pinta la
 * columna misma (su falda ancha): en bolas aplastadas se ve como hielo.
 */
interface Blob {
  readonly angle: number;
  readonly out: number;
  readonly size: number;
  readonly turn: THREE.Quaternion;
}
const BLOBS: readonly Blob[] = Array.from({ length: 10 }, (_, i) => ({
  angle: (i / 10) * Math.PI * 2 + (hash(i) - 0.5) * 0.5,
  out: 0.7 + hash(i + 11) * 0.5,
  size: 0.36 * (0.6 + hash(i + 23) * 0.8),
  turn: new THREE.Quaternion().setFromEuler(
    new THREE.Euler(hash(i + 3) * 6, hash(i + 5) * 6, hash(i + 7) * 6),
  ),
}));

interface Geyser {
  readonly radius: number;
  readonly column: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  readonly foam: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  readonly pool: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  /** Con luz: la mancha de luz en el suelo y el halo de la columna. */
  readonly light: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> | null;
  readonly halo: THREE.Sprite | null;
  /** Segundos desde el golpe; negativo mientras avisa. */
  after: number;
  lastTime: number;
  particles: Particles | null;
}

const blobMatrix = new THREE.Matrix4();
const blobAt = new THREE.Vector3();
const blobScale = new THREE.Vector3();

/** La vista del Géiser mientras avisa (y la columna, que sigue después del golpe). */
export function createPaintedGeyser(strike: Strike): THREE.Object3D {
  const group = new THREE.Group();
  group.position.set(strike.pos.x, 0, strike.pos.z);
  const radius = strike.radius;
  const pool = new THREE.Mesh(poolGeometry, poolMaterial());
  // El plano mide 3 de lado: en el sombreador, 1 es el borde del círculo.
  pool.scale.setScalar(radius);
  pool.position.y = 0.03;
  pool.renderOrder = 1;
  const column = new THREE.Mesh(columnGeometry, columnMaterial());
  column.visible = false;
  column.renderOrder = 2;
  const foam = new THREE.InstancedMesh(blobGeometry, foamMaterial(), BLOBS.length);
  setUniform(foam.material, 'uCloud', brushTexture('humo'));
  foam.visible = false;
  foam.frustumCulled = false;
  group.add(pool, column, foam);
  const light = paintedStyle.glow
    ? lightPool(WATER_LIGHT.clone().multiplyScalar(0.8), radius * 4)
    : null;
  const halo = paintedStyle.glow ? lightHalo(WATER_LIGHT.clone().multiplyScalar(0.5), 5) : null;
  if (light) group.add(light);
  if (halo) {
    halo.position.y = HEIGHT * 0.45;
    halo.scale.set(radius * 2.6, HEIGHT * 1.3, 1);
    group.add(halo);
  }
  const geyser: Geyser = {
    radius,
    column,
    foam,
    pool,
    light,
    halo,
    after: -1,
    lastTime: -1,
    particles: null,
  };
  group.userData.geyser = geyser;
  group.userData.linger = (delta: number, time: number) => {
    if (geyser.after < 0) {
      geyser.after = 0;
      erupt(geyser, group);
    } else geyser.after += delta;
    return stepEruption(geyser, group, time);
  };
  return group;
}

/** La vista pintada del Géiser, si lo es. */
export function isPaintedGeyser(view: THREE.Object3D): boolean {
  return view.userData.geyser !== undefined;
}

/** Mientras avisa: el agua sube desde el centro, burbujea y escupe chorritos. */
export function updatePaintedGeyser(
  view: THREE.Object3D,
  progress: number,
  time: number,
  particles: Particles,
): void {
  const geyser = view.userData.geyser as Geyser | undefined;
  if (!geyser) return;
  geyser.particles = particles;
  sprayTones();
  if (geyser.light)
    geyser.light.material.opacity = progress * 0.55 * (0.85 + 0.15 * Math.sin(time * 18));
  const pool = geyser.pool.material;
  setUniform(pool, 'uTime', time);
  setUniform(pool, 'uProgress', progress);
  // Burbujas y chorritos: más seguidos y más altos a medida que se acerca el golpe.
  const { x, z } = view.position;
  const count = Math.random() < 0.3 + progress ? 1 + Math.round(progress * 2) : 0;
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const d = Math.sqrt(Math.random()) * geyser.radius * Math.max(0.2, progress) * 0.9;
    const spurt = Math.random() < 0.35;
    particles.emit({
      x: x + Math.cos(angle) * d,
      y: 0.1,
      z: z + Math.sin(angle) * d,
      vx: Math.cos(angle) * 0.4,
      vy: spurt ? 3 + progress * 4 : 1 + Math.random(),
      vz: Math.sin(angle) * 0.4,
      color: Math.random() < 0.6 ? SPRAY : SPRAY_DEEP,
      life: spurt ? 0.45 : 0.3,
      size: spurt ? 0.3 + progress * 0.25 : 0.35,
      gravity: -14,
      shape: spurt ? 'drop' : 'splash',
    });
  }
}

/** El golpe: agua que sale disparada hacia arriba y hacia los lados desde el pie. */
function erupt(geyser: Geyser, view: THREE.Object3D): void {
  sprayTones();
  geyser.column.visible = true;
  geyser.foam.visible = true;
  const particles = geyser.particles;
  if (!particles) return;
  const { x, z } = view.position;
  const r = geyser.radius * COLUMN_WIDTH;
  for (let i = 0; i < 36; i++) {
    const angle = Math.random() * Math.PI * 2;
    const up = i < 20;
    const out = up ? 0.8 + Math.random() * 1.2 : 3 + Math.random() * 3;
    particles.emit({
      x: x + Math.cos(angle) * r,
      y: up ? 1 + Math.random() * 3 : 0.3,
      z: z + Math.sin(angle) * r,
      vx: Math.cos(angle) * out,
      vy: up ? 9 + Math.random() * 6 : 4 + Math.random() * 3,
      vz: Math.sin(angle) * out,
      color: Math.random() < 0.65 ? SPRAY : SPRAY_DEEP,
      life: up ? 0.9 + Math.random() * 0.3 : 0.6 + Math.random() * 0.2,
      size: 0.35 + Math.random() * 0.35,
      gravity: -16,
      shape: Math.random() < 0.3 ? 'splash' : 'drop',
    });
  }
}

/** La columna: sube de golpe, se sostiene meciéndose, se desploma y deja el suelo mojado. */
function stepEruption(geyser: Geyser, view: THREE.Object3D, time: number): boolean {
  const t = geyser.after;
  const rise = Math.min(1, t / RISE);
  // Sube pasándose un poco y vuelve, y se sostiene latiendo con la presión.
  const overshoot = rise < 1 ? 1 - (1 - rise) ** 3 : 1;
  const pulse = 1 + Math.sin(t * 22) * 0.03 + Math.sin(t * 13 + 1) * 0.03;
  const fallT = smoothstep(RISE + HOLD, RISE + HOLD + FALL, t);
  const height =
    HEIGHT *
    overshoot *
    (rise < 1 ? 1 + 0.12 * Math.sin(rise * Math.PI) : pulse) *
    (1 - fallT * 0.85);
  const width = geyser.radius * COLUMN_WIDTH * (0.85 + 0.15 * overshoot) * (1 + fallT * 0.35);
  const { column, foam, pool } = geyser;
  column.visible = fallT < 1;
  column.scale.set(width, Math.max(0.01, height), width);
  const water = column.material;
  setUniform(water, 'uTime', time);
  setUniform(water, 'uFade', 1 - smoothstep(0.1, 0.95, fallT));
  // La corona: la espuma de arriba sube con la columna, se abre como paraguas y se deshace en gotas.
  const spill = smoothstep(RISE + 0.05, RISE + HOLD + FALL * 0.6, t);
  BLOBS.forEach((blob, i) => {
    let size = blob.size * geyser.radius * 0.55;
    const out = (0.5 + spill * 1.4) * blob.out * width;
    const fall = spill * spill * height * 0.5;
    blobAt.set(
      Math.cos(blob.angle) * out,
      Math.max(size * 0.3, height * 0.97 - fall + Math.sin(spill * Math.PI) * 0.4),
      Math.sin(blob.angle) * out,
    );
    // Se achica al abrirse: lo que cae es lluvia (las gotas), no bolas.
    size *= Math.min(1, rise * 1.5) * (1 - smoothstep(0.25, 0.85, spill));
    blobScale.setScalar(Math.max(0.001, size));
    blobMatrix.compose(blobAt, blob.turn, blobScale);
    foam.setMatrixAt(i, blobMatrix);
  });
  foam.instanceMatrix.needsUpdate = true;
  foam.visible = t < RISE + HOLD + FALL + 0.2;
  setUniform(foam.material, 'uTime', time);
  setUniform(foam.material, 'uFade', 1 - smoothstep(RISE + HOLD, RISE + HOLD + FALL + 0.2, t));
  // Con luz: un golpe de luz al salir, que sigue latiendo mientras sube agua y se apaga al caer.
  const glowing = (1 - smoothstep(0, 0.9, fallT)) * (1 + 0.8 * Math.max(0, 1 - t / 0.15));
  if (geyser.light) geyser.light.material.opacity = glowing * (0.85 + 0.15 * Math.sin(t * 30));
  if (geyser.halo) {
    geyser.halo.material.opacity = glowing * 0.5 * Math.min(1, rise * 2);
    geyser.halo.position.y = height * 0.5;
    geyser.halo.scale.set(width * 5, height * 1.25, 1);
  }
  // El suelo: el aviso se apaga y queda mojado, que se seca.
  const ground = pool.material;
  setUniform(ground, 'uTime', time);
  setUniform(ground, 'uProgress', 1);
  setUniform(ground, 'uRing', 1 - smoothstep(0, 0.2, t));
  setUniform(ground, 'uWet', 1 - smoothstep(DRY * 0.3, DRY, t));
  const particles = geyser.particles;
  // Arriba la columna se abre en un paraguas de gotas que caen hacia afuera.
  if (particles && t > RISE * 0.6 && fallT < 0.6) {
    const { x, z } = view.position;
    for (let i = 0; i < 4; i++) {
      const angle = Math.random() * Math.PI * 2;
      const out = 2 + Math.random() * 2.5;
      particles.emit({
        x: x + Math.cos(angle) * width * 0.7,
        y: height * 0.96,
        z: z + Math.sin(angle) * width * 0.7,
        vx: Math.cos(angle) * out,
        vy: 1.5 + Math.random() * 2.5,
        vz: Math.sin(angle) * out,
        color: Math.random() < 0.65 ? SPRAY : SPRAY_DEEP,
        life: 0.7 + Math.random() * 0.3,
        size: 0.3 + Math.random() * 0.3,
        gravity: -16,
        shape: Math.random() < 0.25 ? 'splash' : 'drop',
      });
    }
  }
  // Con luz: destellos que titilan alrededor de la columna.
  if (particles && paintedStyle.glow && rise >= 1 && fallT < 0.8 && Math.random() < 0.7) {
    const { x, z } = view.position;
    const angle = Math.random() * Math.PI * 2;
    const d = width * (0.9 + Math.random() * 0.8);
    particles.emit({
      x: x + Math.cos(angle) * d,
      y: 0.4 + Math.random() * height * 0.9,
      z: z + Math.sin(angle) * d,
      vy: 0.6,
      color: SPRAY_LIT,
      life: 0.35,
      size: 0.35 + Math.random() * 0.3,
      shape: 'star',
    });
  }
  // Mientras se desploma, llueve agua de la columna.
  if (particles && fallT > 0 && fallT < 1) {
    const { x, z } = view.position;
    for (let i = 0; i < 3; i++) {
      const angle = Math.random() * Math.PI * 2;
      const d = width * (0.6 + Math.random() * 1.2);
      particles.emit({
        x: x + Math.cos(angle) * d,
        y: height * (0.4 + Math.random() * 0.6),
        z: z + Math.sin(angle) * d,
        vx: Math.cos(angle) * 1.5,
        vy: -1 - Math.random() * 2,
        vz: Math.sin(angle) * 1.5,
        color: Math.random() < 0.6 ? SPRAY : SPRAY_DEEP,
        life: 0.5,
        size: 0.3 + Math.random() * 0.25,
        gravity: -16,
        shape: 'drop',
      });
    }
  }
  return t < DRY;
}
