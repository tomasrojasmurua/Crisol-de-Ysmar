import type { Sweeper } from '@crisol/core';
import * as THREE from 'three';
import { shared } from './dispose';
import type { Particles } from './Particles';
import { brushTexture, RAMP, setUniform } from './paintedBolt';
import { lightPool, WATER_LIGHT } from './paintedGlow';
import { paintedStyle } from './paintedMagic';

/**
 * El Maremoto pintado (piloto de los Grandes, ver `paintedMagic.ts`): una ola de verdad en 3D,
 * no un medio cilindro. De costado, un perfil que sube por la espalda, se curva en un labio que
 * cae hacia adelante y forma un tubo; ese perfil se repite a lo ancho, más bajo en los costados.
 * Cada tramo rompe a su tiempo, así la ola no se ve como una pieza rígida. El agua lleva el
 * pincel de agua corriendo hacia la cresta, la espuma es pintada y en volumen (nubes en la
 * cresta, el labio y el pie), salta agua del labio y deja el suelo mojado, que se seca. Al
 * terminar, el labio revienta contra el suelo y la ola se hunde.
 *
 * La forma se arma en el procesador en cada cuadro (unos 1.600 vértices, menos de un
 * milisegundo): así cada tramo puede tener su propia curva sin sombreadores complicados.
 */

/** Alto de la cresta al centro, en metros (un mago mide unos 1,8). */
const CREST = 2.8;
/** Columnas a lo ancho y filas a lo largo del perfil. */
const COLUMNS = 36;
const ROWS = 44;
/** Lo que tarda en levantarse del suelo, en reventar al final y en secarse el suelo. */
const RISE_SECONDS = 0.35;
const CRASH_SECONDS = 0.55;
const DRY_SECONDS = 3.2;
/** Cuánto se curva en cada momento: recién levantada, curvándose, rompiendo, reventada. */
const CURLS = [0, 0.5, 1, 1.3];
/**
 * El perfil (de costado) en esos cuatro momentos: 14 puntos (z, y) desde el pie de atrás, por la
 * cresta y el labio, hasta el pie de adelante. En metros para una cresta de 1 m; la ola avanza
 * hacia +z. Entre dos momentos, cada punto se mezcla.
 */
const PROFILES: readonly (readonly number[])[] = [
  // Recién levantada: un lomo con la cresta apenas volcada.
  [
    -2.3, -0.05, -1.6, 0.12, -1.0, 0.42, -0.5, 0.74, -0.05, 0.9, 0.25, 0.88, 0.42, 0.8, 0.5, 0.7,
    0.42, 0.68, 0.36, 0.66, 0.38, 0.55, 0.46, 0.38, 0.6, 0.16, 0.85, -0.05,
  ],
  // Se curva: el labio sale hacia adelante.
  [
    -2.4, -0.05, -1.65, 0.14, -1.05, 0.48, -0.55, 0.82, -0.05, 1.0, 0.42, 0.98, 0.78, 0.84, 0.98,
    0.62, 0.82, 0.66, 0.55, 0.74, 0.3, 0.62, 0.24, 0.4, 0.34, 0.16, 0.62, -0.05,
  ],
  // Rompe: el labio cae y forma el tubo.
  [
    -2.4, -0.05, -1.7, 0.15, -1.1, 0.5, -0.6, 0.86, -0.05, 1.05, 0.5, 1.02, 0.98, 0.8, 1.12, 0.38,
    0.95, 0.5, 0.7, 0.72, 0.32, 0.66, 0.16, 0.42, 0.24, 0.16, 0.5, -0.05,
  ],
  // Revienta: el labio pega en el suelo.
  [
    -2.3, -0.05, -1.6, 0.12, -1.0, 0.4, -0.5, 0.68, 0.05, 0.8, 0.6, 0.72, 1.1, 0.45, 1.35, 0.02,
    1.15, 0.18, 0.85, 0.42, 0.45, 0.5, 0.25, 0.32, 0.28, 0.12, 0.5, -0.05,
  ],
];
const POINTS = 14;
/** Cuánta espuma lleva cada punto: la cresta, el labio y el pie de adelante. */
const FOAM = [0.3, 0.04, 0, 0.05, 0.3, 0.38, 0.62, 1, 0.86, 0.3, 0.08, 0.04, 0.3, 0.75];
/** Qué tan adentro del tubo queda cada punto: lo más oscuro de la ola. */
const DEPTH = [0, 0, 0, 0, 0, 0, 0, 0, 0.25, 0.6, 0.95, 0.85, 0.5, 0.15];
/** Cuánto se corre el perfil hacia atrás: el golpe (el centro de la ola) cae bajo el labio. */
const SHIFT = 0.2;
/** La espalda, más corta que en el perfil: una ola alta y con masa, no una sábana larga. */
const BACK = 0.55;

/** La luna de la arena (ver `ArenaView`): de arriba, desde la izquierda y adelante. */
const MOON = new THREE.Vector3(-12, 22, 10).normalize();
/** Los tonos del agua, de lo hondo a la luz (los de Marea), y los de la espuma. */
export const WATER_TONES = ['#0a2a6e', '#1c5cc8', '#4a98e6', '#a6daf6'];
export const FOAM_TONES = ['#3468b8', '#86b6e6', '#d2e7fb'];
/** La espuma más clara queda bajo el umbral del resplandor: es agua, no luz. */
export const FOAM_LIGHT = 0.8;

/** Un número fijo entre 0 y 1 por índice. */
function hash(i: number): number {
  const x = Math.sin(i * 91.7 + 47.3) * 43758.5453;
  return x - Math.floor(x);
}

function clamp(v: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, v));
}

function smoothstep(edge0: number, edge1: number, v: number): number {
  const t = clamp((v - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Sube pasándose un poco y vuelve: el agua que se levanta de golpe. */
function easeOutBack(t: number): number {
  const s = 1.6;
  const u = t - 1;
  return 1 + (s + 1) * u * u * u + s * u * u;
}

/** Para cada fila, los cuatro puntos del perfil que la definen y su peso (curva suave). */
interface RowWeights {
  readonly index: readonly [number, number, number, number];
  readonly weight: readonly [number, number, number, number];
  /** Entre qué puntos cae (para la espuma y la hondura, que se mezclan en línea recta). */
  readonly point: number;
  readonly t: number;
}
const ROW_WEIGHTS: readonly RowWeights[] = Array.from({ length: ROWS }, (_, row) => {
  const s = (row / (ROWS - 1)) * (POINTS - 1);
  const k = Math.min(Math.floor(s), POINTS - 2);
  const t = s - k;
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    index: [Math.max(k - 1, 0), k, k + 1, Math.min(k + 2, POINTS - 1)],
    weight: [
      0.5 * (-t3 + 2 * t2 - t),
      0.5 * (3 * t3 - 5 * t2 + 2),
      0.5 * (-3 * t3 + 4 * t2 + t),
      0.5 * (t3 - t2),
    ],
    point: k,
    t,
  };
});

/** La fila más cerca de un punto del perfil. */
function rowAt(point: number): number {
  return Math.round((point / (POINTS - 1)) * (ROWS - 1));
}

/** Las caras de la ola: dos triángulos por casilla, con la cara de afuera hacia el aire. */
const waveIndex = (() => {
  const index: number[] = [];
  for (let col = 0; col < COLUMNS - 1; col++) {
    for (let row = 0; row < ROWS - 1; row++) {
      const a = col * ROWS + row;
      const b = a + ROWS;
      const c = a + 1;
      const d = b + 1;
      index.push(a, c, b, b, c, d);
    }
  }
  return index;
})();

/** Una nube de espuma: dónde va (a lo ancho y en qué fila del perfil) y su tamaño. */
interface Blob {
  readonly u: number;
  readonly row: number;
  readonly size: number;
  /** El labio se infla con la curva; la cresta y el pie, no tanto. */
  readonly tip: boolean;
  readonly turn: THREE.Quaternion;
}
const BLOBS: readonly Blob[] = (() => {
  const blobs: Blob[] = [];
  // En el labio y en el pie, montadas unas sobre otras: juntas se leen como una franja de
  // espuma. La de la cresta la pinta el agua misma (ver `waterMaterial`).
  // Tamaños y alturas desparejos: si no, se ven como un collar de perlas.
  const rows = [
    { point: 6.9, count: 18, size: 0.4, tip: true },
    { point: 12.5, count: 18, size: 0.36, tip: false },
  ];
  let i = 0;
  for (const line of rows) {
    for (let k = 0; k < line.count; k++) {
      i += 1;
      const u = -0.92 + (k + 0.5 + (hash(i) - 0.5) * 0.9) * (1.84 / line.count);
      blobs.push({
        u,
        row: rowAt(line.point + (hash(i + 30) - 0.5) * 0.8),
        size: line.size * (0.6 + hash(i + 50) * 0.9),
        tip: line.tip,
        turn: new THREE.Quaternion().setFromEuler(
          new THREE.Euler(hash(i + 7) * 6, hash(i + 13) * 6, hash(i + 21) * 6),
        ),
      });
    }
  }
  return blobs;
})();

/** La nube de espuma: una esfera que hierve con el pincel de humo (compartida). */
const blobGeometry = shared(new THREE.SphereGeometry(1, 12, 9));

const FOG_UNIFORMS = THREE.UniformsLib.fog;

/** El agua: pintada en los tonos de Marea, con la luz en tres escalones como lo demás. */
function waterMaterial(): THREE.ShaderMaterial {
  const [t0, t1, t2, t3] = WATER_TONES;
  const [f0, f1, f2] = FOAM_TONES;
  return new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      FOG_UNIFORMS,
      {
        uWater: { value: null },
        uCloud: { value: null },
        uTime: { value: 0 },
        uFade: { value: 1 },
        uCrest: { value: CREST },
        uMagic: { value: paintedStyle.glow ? 1 : 0 },
        uGlowColor: { value: WATER_LIGHT.clone().multiplyScalar(1.5) },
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
      attribute vec4 aWave;
      varying vec4 vWave;
      varying vec3 vWorld;
      varying vec3 vNormalW;
      varying float vAcross;
      void main() {
        vWave = aWave;
        vAcross = position.x;
        // Donde hay espuma la superficie se abulta en nubes: la cresta se ve festoneada.
        float lump = texture2D( uCloud, vec2( position.x * 0.18, aWave.z * 0.22 - uTime * 0.3 ) ).r;
        vec3 p = position + normal * ( lump - 0.4 ) * 0.5 * clamp( aWave.x, 0.0, 1.0 ) * aWave.w;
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
      uniform float uCrest;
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
      varying vec4 vWave;
      varying vec3 vWorld;
      varying vec3 vNormalW;
      varying float vAcross;
      ${RAMP}
      void main() {
        vec3 n = normalize( vNormalW ) * ( gl_FrontFacing ? 1.0 : -1.0 );
        vec3 toCamera = normalize( cameraPosition - vWorld );
        float facing = clamp( dot( n, toCamera ), 0.0, 1.0 );
        float lambert = dot( n, uLight );
        // Tres escalones de luz, como los modelos pintados: sombra, media luz y luz.
        float light = 0.5 * smoothstep( -0.2, -0.08, lambert ) + 0.5 * smoothstep( 0.32, 0.44, lambert );
        // El pincel de agua sube por la ola hacia la cresta (vWave.z es el recorrido en metros).
        // Estirado a lo largo de la corriente: vetas que suben, no sellos de remolinos.
        float flow = texture2D( uWater, vec2( vAcross * 0.22, vWave.z * 0.07 - uTime * 0.32 ) ).r;
        float swirl = texture2D( uWater, vec2( vAcross * 0.4 + 0.31, vWave.z * 0.15 - uTime * 0.55 ) ).r;
        // Hondo y oscuro abajo, claro arriba, donde el agua es delgada.
        float height = clamp( vWorld.y / uCrest, 0.0, 1.2 );
        float v = -0.04 + light * 0.22 + height * 0.42 + ( flow - 0.5 ) * 0.28 + ( swirl - 0.5 ) * 0.1
          - vWave.y * 0.38;
        vec3 color = ramp( v );
        // Vetas de luz: lo más claro del pincel, donde da la luna (no dentro del tubo).
        float streak = smoothstep( 0.82, 0.92, flow ) * smoothstep( -0.1, 0.3, lambert ) * ( 1.0 - vWave.y );
        color = mix( color, uTone2, streak * 0.45 );
        // El borde se aclara: el agua delgada deja pasar la luz.
        float rim = smoothstep( 0.36, 0.16, facing ) * ( 1.0 - vWave.y );
        color = mix( color, uTone2, rim * 0.5 );
        // La espuma: nubes pintadas donde rompe (la cresta, el labio y el pie).
        float cloud = texture2D( uCloud, vec2( vAcross * 0.22, vWave.z * 0.3 - uTime * 0.35 ) ).r;
        float foam = smoothstep( 0.5, 0.6, vWave.x + ( cloud - 0.5 ) * 0.7 );
        // Blanca donde le da la luz y celeste en la sombra de cada nube del pincel.
        float foamLight = clamp( cloud * 0.62 + light * 0.34 + facing * 0.1, 0.0, 1.0 );
        vec3 foamColor = mix( uFoam0, uFoam1, smoothstep( 0.3, 0.42, foamLight ) );
        foamColor = mix( foamColor, uFoam2, smoothstep( 0.62, 0.72, foamLight ) );
        color = mix( color, foamColor, foam );
        // Con luz: el agua brilla por el borde fino y en las vetas, y la espuma se enciende; el
        // tubo queda oscuro, así la ola no pierde su forma.
        float shine = ( rim * 0.85 + streak * 0.8 + foam * 0.3 + 0.12 + smoothstep( 0.6, 0.9, flow ) * 0.3 )
          * ( 1.0 - vWave.y * 0.8 ) * height;
        color += uGlowColor * shine * uMagic;
        // Al hundirse se deshace en pinceladas; el pie de atrás, siempre, con el borde roto.
        if ( cloud * 0.6 + swirl * 0.4 > uFade * 1.1 ) discard;
        if ( cloud > vWave.z * 1.6 + 0.15 ) discard;
        gl_FragColor = vec4( color, 1.0 );
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
    fog: true,
    side: THREE.DoubleSide,
  });
}

/**
 * La espuma en volumen: nubes que hierven, blancas arriba y celestes en la sombra (para una
 * malla de instancias; también la usa el Géiser). Falta ponerle `uCloud`.
 */
export function foamMaterial(): THREE.ShaderMaterial {
  const [f0, f1, f2] = FOAM_TONES;
  return new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      FOG_UNIFORMS,
      {
        uCloud: { value: null },
        uTime: { value: 0 },
        uFade: { value: 1 },
        uLight: { value: MOON.clone() },
        uFoam0: { value: new THREE.Color(f0) },
        uFoam1: { value: new THREE.Color(f1) },
        uFoam2: { value: new THREE.Color(f2).multiplyScalar(FOAM_LIGHT) },
      },
    ]),
    vertexShader: /* glsl */ `
      #include <fog_pars_vertex>
      uniform sampler2D uCloud;
      uniform float uTime;
      varying vec3 vNormalW;
      varying vec3 vWorld;
      varying vec2 vUv;
      varying float vSeed;
      void main() {
        vUv = uv;
        // Cada nube hierve a su ritmo: la semilla sale de su posición en el mundo.
        mat4 model = modelMatrix * instanceMatrix;
        vSeed = fract( model[3].x * 0.37 + model[3].z * 0.61 );
        float boil = texture2D( uCloud, uv * vec2( 2.0, 1.0 ) + vec2( uTime * 0.25 + vSeed, -uTime * 0.6 ) ).r;
        vec3 p = position * ( 1.0 + ( boil - 0.5 ) * 0.35 );
        vec4 world = model * vec4( p, 1.0 );
        vWorld = world.xyz;
        vNormalW = normalize( mat3( model ) * normal );
        vec4 mvPosition = viewMatrix * world;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <fog_pars_fragment>
      uniform sampler2D uCloud;
      uniform float uTime;
      uniform float uFade;
      uniform vec3 uLight;
      uniform vec3 uFoam0;
      uniform vec3 uFoam1;
      uniform vec3 uFoam2;
      varying vec3 vNormalW;
      varying vec3 vWorld;
      varying vec2 vUv;
      varying float vSeed;
      void main() {
        vec3 n = normalize( vNormalW );
        float facing = clamp( dot( n, normalize( cameraPosition - vWorld ) ), 0.0, 1.0 );
        float lambert = dot( n, uLight );
        float cloud = texture2D( uCloud, vUv * vec2( 2.0, 1.0 ) + vec2( vSeed, -uTime * 0.6 ) ).r;
        float v = 0.22 + 0.42 * smoothstep( -0.25, 0.35, lambert ) + 0.12 * facing + ( cloud - 0.5 ) * 0.45;
        vec3 color = mix( uFoam0, uFoam1, smoothstep( 0.34, 0.46, v ) );
        color = mix( color, uFoam2, smoothstep( 0.64, 0.74, v ) );
        // El borde se rompe con el pincel de nubes: espuma festoneada, no bolas lisas.
        if ( cloud * 0.55 + ( 1.0 - facing ) * 0.75 > 0.82 * uFade ) discard;
        gl_FragColor = vec4( color, 1.0 );
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
    fog: true,
  });
}

/**
 * El suelo mojado donde pasó la ola: más oscuro, en manchas suaves, con algún brillo de agua.
 * Se seca desde donde nació la ola hacia adelante, por manchas.
 */
function wetMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      FOG_UNIFORMS,
      {
        uCloud: { value: null },
        uFront: { value: 0 },
        uSpeed: { value: 9 },
        uAfter: { value: 0 },
        uHalf: { value: 5 },
        uDry: { value: DRY_SECONDS },
        uDark: { value: new THREE.Color('#081a3c') },
        uGlint: { value: new THREE.Color('#7fb0e8').multiplyScalar(0.6) },
        uFilm: { value: new THREE.Color('#cfe6ff').multiplyScalar(0.7) },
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
      uniform float uFront;
      uniform float uSpeed;
      uniform float uAfter;
      uniform float uHalf;
      uniform float uDry;
      uniform vec3 uDark;
      uniform vec3 uGlint;
      uniform vec3 uFilm;
      varying vec2 vLocal;
      void main() {
        // vLocal.y: metros desde donde nació la ola. Lo de adelante todavía no se moja.
        float behind = uFront - vLocal.y;
        if ( behind < 0.2 ) discard;
        float age = behind / uSpeed + uAfter;
        float wet = 1.0 - smoothstep( uDry * 0.25, uDry, age );
        float blot = texture2D( uCloud, vLocal * 0.09 ).r;
        float fine = texture2D( uCloud, vLocal * 0.31 + 0.5 ).r;
        float side = 1.0 - smoothstep( uHalf * 0.7, uHalf * 1.05, abs( vLocal.x ) + ( blot - 0.5 ) * 2.0 );
        // Se seca por manchas: lo más claro del pincel queda mojado hasta el final.
        float a = side * smoothstep( 0.0, 0.3, wet * 1.3 - ( 1.0 - blot ) * 0.6 );
        if ( a < 0.01 ) discard;
        // Brillos de agua quieta mientras está bien mojado, y justo detrás de la ola, una
        // película de espuma que se deshace en un momento.
        float glint = smoothstep( 0.72, 0.8, fine ) * smoothstep( 0.45, 0.9, wet );
        float film = ( 1.0 - smoothstep( 0.0, 0.45, age ) ) * smoothstep( 0.5, 0.62, fine );
        vec3 color = mix( uDark, uGlint, glint );
        color = mix( color, uFilm, film );
        gl_FragColor = vec4( color, a * ( 0.55 + glint * 0.25 + film * 0.35 ) );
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
}

interface Wave {
  readonly body: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  readonly foam: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  readonly trail: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  /** Con luz: la luz que la ola echa en el suelo. */
  readonly light: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> | null;
  readonly position: Float32Array;
  readonly normal: Float32Array;
  /** Por vértice: espuma, hondura (dentro del tubo), recorrido por el perfil (m) y alto. */
  readonly extra: Float32Array;
  readonly heights: Float32Array;
  readonly curls: Float32Array;
  readonly halfWidth: number;
  readonly seed: number;
  /** Dónde nació y hacia dónde va. */
  readonly start: { readonly x: number; readonly z: number };
  readonly dir: { readonly x: number; readonly z: number };
  readonly speed: number;
  readonly maxRange: number;
  age: number;
  /** Metros desde donde nació. */
  travelled: number;
  /** Segundos desde que terminó su camino (negativo mientras avanza). */
  ending: number;
  particles: Particles | null;
}

/** Crea la ola de un Maremoto. La mueve `updatePaintedWave`; al terminar revienta sola. */
export function createPaintedWave(sweeper: Sweeper): THREE.Group {
  const group = new THREE.Group();
  const count = COLUMNS * ROWS;
  const position = new Float32Array(count * 3);
  const normal = new Float32Array(count * 3);
  const extra = new Float32Array(count * 4);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  geometry.setAttribute('aWave', new THREE.BufferAttribute(extra, 4));
  geometry.setIndex(waveIndex);
  // La forma cambia en cada cuadro: una esfera fija que la contiene siempre.
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.5, -1.5), 10);
  const water = waterMaterial();
  setUniform(water, 'uWater', brushTexture('agua'));
  setUniform(water, 'uCloud', brushTexture('humo'));
  const body = new THREE.Mesh(geometry, water);
  body.castShadow = true;
  body.frustumCulled = false;

  const foamPaint = foamMaterial();
  setUniform(foamPaint, 'uCloud', brushTexture('humo'));
  const foam = new THREE.InstancedMesh(blobGeometry, foamPaint, BLOBS.length);
  foam.frustumCulled = false;
  foam.castShadow = true;

  // El suelo mojado: desde donde nació la ola hasta el final de su camino.
  const width = (sweeper.halfWidth + 0.6) * 2;
  const length = sweeper.maxRange + 4;
  const trailGeometry = new THREE.PlaneGeometry(width, length)
    .rotateX(-Math.PI / 2)
    .translate(0, 0, length / 2 - 1);
  const wet = wetMaterial();
  setUniform(wet, 'uCloud', brushTexture('humo'));
  setUniform(wet, 'uHalf', sweeper.halfWidth);
  const speed = Math.hypot(sweeper.velocity.x, sweeper.velocity.z) || 1;
  setUniform(wet, 'uSpeed', speed);
  const trail = new THREE.Mesh(trailGeometry, wet);
  trail.renderOrder = 1;
  trail.frustumCulled = false;

  group.add(trail, body, foam);
  // Con luz: la ola alumbra el suelo bajo ella y adelante.
  const light = paintedStyle.glow ? lightPool(WATER_LIGHT.clone().multiplyScalar(0.7), 1) : null;
  if (light) {
    light.scale.set(sweeper.halfWidth * 2.6, 1, 9);
    light.position.z = -1.2;
    group.add(light);
  }
  SPRAY = paintedStyle.glow ? SPRAY_LIT : SPRAY_MATTE;
  SPRAY_DEEP = paintedStyle.glow ? SPRAY_DEEP_LIT : SPRAY_DEEP_MATTE;
  const dir = { x: sweeper.velocity.x / speed, z: sweeper.velocity.z / speed };
  const wave: Wave = {
    body,
    foam,
    trail,
    light,
    position,
    normal,
    extra,
    heights: new Float32Array(COLUMNS),
    curls: new Float32Array(COLUMNS),
    halfWidth: sweeper.halfWidth,
    seed: hash(sweeper.id) * 6.28,
    start: {
      x: sweeper.pos.x - dir.x * sweeper.travelled,
      z: sweeper.pos.z - dir.z * sweeper.travelled,
    },
    dir,
    speed,
    maxRange: sweeper.maxRange,
    age: 0,
    travelled: sweeper.travelled,
    ending: -1,
    particles: null,
  };
  group.userData.wave = wave;
  // Cuando el núcleo la quita, la vista sigue un rato: el labio revienta y el suelo se seca.
  group.userData.linger = (delta: number, time: number): boolean => endWave(wave, delta, time);
  shapeWave(wave);
  return group;
}

/** La ola de una vista (si es una ola pintada). */
export function paintedWaveOf(view: THREE.Object3D): Wave | undefined {
  return view.userData.wave as Wave | undefined;
}

/** Mueve la ola: avanza, se curva, rompe por tramos y suelta agua. */
export function updatePaintedWave(
  view: THREE.Object3D,
  pos: { readonly x: number; readonly z: number },
  time: number,
  delta: number,
  particles: Particles,
): void {
  const wave = paintedWaveOf(view);
  if (!wave) return;
  const first = wave.particles === null;
  wave.particles = particles;
  wave.age += delta;
  wave.travelled = Math.max(
    0,
    (pos.x - wave.start.x) * wave.dir.x + (pos.z - wave.start.z) * wave.dir.z,
  );
  shapeWave(wave);
  paint(wave, time);
  if (first) surge(wave, view, particles);
  spray(wave, view, particles);
}

/** El final: el labio revienta contra el suelo, la ola se hunde y el suelo se seca. */
function endWave(wave: Wave, delta: number, time: number): boolean {
  const view = wave.body.parent;
  if (!view) return false;
  if (wave.ending < 0) {
    wave.ending = 0;
    if (wave.particles) crash(wave, view, wave.particles);
  }
  wave.ending += delta;
  wave.age += delta;
  const crashing = wave.ending < CRASH_SECONDS + 0.3;
  wave.body.visible = crashing;
  wave.foam.visible = wave.ending < CRASH_SECONDS + 0.3;
  if (crashing) shapeWave(wave);
  // Mientras el labio cae, sigue saltando agua a lo ancho.
  if (wave.particles && wave.ending < CRASH_SECONDS * 0.7) crashSpray(wave, view, wave.particles);
  paint(wave, time);
  return wave.ending < DRY_SECONDS;
}

/** Arma la forma de la ola en este cuadro: el perfil de cada columna y sus normales. */
function shapeWave(wave: Wave): void {
  const { position, extra, heights, curls } = wave;
  const birth = easeOutBack(Math.min(1, wave.age / RISE_SECONDS));
  const crash = wave.ending < 0 ? 0 : Math.min(1, wave.ending / CRASH_SECONDS);
  // Al reventar, el labio cae primero y después baja todo, mientras se deshace en pinceladas
  // (ver `paint`): no se aplasta hasta quedar como una lámina.
  const sink = 1 - 0.45 * smoothstep(0.2, 1, crash);
  const progress = Math.min(1, wave.travelled / wave.maxRange);
  const curlBase = 0.15 + 0.95 * smoothstep(0.02, 0.95, progress);
  const width = wave.halfWidth + 0.4;
  const control = profileScratch;
  for (let col = 0; col < COLUMNS; col++) {
    const u = (col / (COLUMNS - 1)) * 2 - 1;
    const taper = (1 - smoothstep(0.66, 1, Math.abs(u))) ** 0.65;
    // Cada tramo se curva a su tiempo: así la ola rompe por partes y no de una pieza.
    let curl =
      curlBase +
      0.28 * Math.sin(u * 2.6 + wave.seed) +
      0.14 * Math.sin(u * 7.3 + wave.seed * 2.1 + wave.age * 1.3);
    curl = clamp(curl, 0, 1.3) * (0.55 + 0.45 * taper);
    curl += (1.3 - curl) * crash;
    // Lo que ya reventó queda más bajo y lleno de espuma.
    const broken = Math.max(0, curl - 1) / 0.3;
    // La cresta sube y baja a lo ancho: picos y valles, no una pared pareja.
    const sway =
      0.84 +
      0.1 * Math.sin(u * 4.1 + wave.age * 2.3 + wave.seed) +
      0.06 * Math.sin(u * 9.7 - wave.age * 1.7 + wave.seed * 1.3);
    const h = CREST * taper * sway * birth * (1 - 0.18 * broken) * sink;
    heights[col] = h;
    curls[col] = curl;
    blendProfile(curl, control);
    // La espalda no pasa de donde nació la ola (si no, taparía a quien la lanzó).
    const backLength = 2.4 * BACK * h;
    const back = backLength > 0.01 ? Math.min(1, (wave.travelled + 0.8) / backLength) : 1;
    // Los costados quedan atrás: el frente se abre en arco, como una ola que avanza.
    const lag = -1.3 * u * u - 0.6 * (1 - taper);
    const x = u * width;
    const foamBoost = broken * 0.22 + crash * 0.6;
    const depthWeight = smoothstep(0.3, 0.8, Math.min(curl, 1));
    let arc = 0;
    let lastY = 0;
    let lastZ = 0;
    for (let row = 0; row < ROWS; row++) {
      const w = ROW_WEIGHTS[row];
      if (!w) continue;
      let cz = 0;
      let cy = 0;
      for (let q = 0; q < 4; q++) {
        const index = w.index[q] ?? 0;
        const weight = w.weight[q] ?? 0;
        cz += (control[index * 2] ?? 0) * weight;
        cy += (control[index * 2 + 1] ?? 0) * weight;
      }
      const shifted = cz - SHIFT;
      const z = (shifted < 0 ? shifted * BACK * back : shifted) * h + lag;
      const y = cy * h;
      if (row > 0) arc += Math.hypot(y - lastY, z - lastZ);
      lastY = y;
      lastZ = z;
      const v = col * ROWS + row;
      position[v * 3] = x;
      position[v * 3 + 1] = y;
      position[v * 3 + 2] = z;
      const foamHere = mix(FOAM, w.point, w.t);
      extra[v * 4] = Math.min(1.2, foamHere + foamBoost * (0.4 + foamHere));
      extra[v * 4 + 1] = mix(DEPTH, w.point, w.t) * depthWeight * (1 - crash);
      extra[v * 4 + 2] = arc;
      extra[v * 4 + 3] = h / CREST;
    }
  }
  computeNormals(position, wave.normal);
  const geometry = wave.body.geometry;
  for (const name of ['position', 'normal', 'aWave'])
    geometry.getAttribute(name).needsUpdate = true;
  placeFoam(wave, birth, crash);
}

const profileScratch = new Float32Array(POINTS * 2);

/** El perfil para una curva dada, mezclando los dos momentos más cercanos. */
function blendProfile(curl: number, out: Float32Array): void {
  let k = 0;
  while (k < CURLS.length - 2 && curl > (CURLS[k + 1] ?? 0)) k++;
  const from = CURLS[k] ?? 0;
  const to = CURLS[k + 1] ?? 1;
  const t = clamp((curl - from) / (to - from), 0, 1);
  const a = PROFILES[k] ?? [];
  const b = PROFILES[k + 1] ?? a;
  for (let i = 0; i < POINTS * 2; i++) {
    const va = a[i] ?? 0;
    out[i] = va + ((b[i] ?? va) - va) * t;
  }
}

/** El valor de una lista por punto del perfil, entre el punto `point` y el siguiente. */
function mix(values: readonly number[], point: number, t: number): number {
  const a = values[point] ?? 0;
  return a + ((values[point + 1] ?? a) - a) * t;
}

/** Normales por diferencias con los vecinos de la grilla: suaves y sin costuras. */
function computeNormals(position: Float32Array, normal: Float32Array): void {
  const at = (col: number, row: number, k: number): number =>
    position[(col * ROWS + row) * 3 + k] ?? 0;
  for (let col = 0; col < COLUMNS; col++) {
    const left = Math.max(col - 1, 0);
    const right = Math.min(col + 1, COLUMNS - 1);
    for (let row = 0; row < ROWS; row++) {
      const down = Math.max(row - 1, 0);
      const up = Math.min(row + 1, ROWS - 1);
      // A lo largo del perfil (s) y a lo ancho (u): la normal es s × u, hacia el aire.
      const sx = at(col, up, 0) - at(col, down, 0);
      const sy = at(col, up, 1) - at(col, down, 1);
      const sz = at(col, up, 2) - at(col, down, 2);
      const ux = at(right, row, 0) - at(left, row, 0);
      const uy = at(right, row, 1) - at(left, row, 1);
      const uz = at(right, row, 2) - at(left, row, 2);
      let nx = sy * uz - sz * uy;
      let ny = sz * ux - sx * uz;
      let nz = sx * uy - sy * ux;
      const length = Math.hypot(nx, ny, nz);
      if (length < 1e-6) {
        nx = 0;
        ny = 1;
        nz = 0;
      } else {
        nx /= length;
        ny /= length;
        nz /= length;
      }
      const v = (col * ROWS + row) * 3;
      normal[v] = nx;
      normal[v + 1] = ny;
      normal[v + 2] = nz;
    }
  }
}

const blobMatrix = new THREE.Matrix4();
const blobAt = new THREE.Vector3();
const blobScale = new THREE.Vector3();

/** Pone cada nube de espuma sobre su fila del perfil, a su lugar a lo ancho. */
function placeFoam(wave: Wave, birth: number, crash: number): void {
  const { position, normal, heights, curls } = wave;
  const sample = (array: Float32Array, col: number, row: number, k: number): number =>
    array[(col * ROWS + row) * 3 + k] ?? 0;
  BLOBS.forEach((blob, i) => {
    const place = ((blob.u + 1) / 2) * (COLUMNS - 1);
    const c0 = Math.floor(place);
    const c1 = Math.min(c0 + 1, COLUMNS - 1);
    const f = place - c0;
    const lerp = (array: Float32Array, k: number) =>
      sample(array, c0, blob.row, k) * (1 - f) + sample(array, c1, blob.row, k) * f;
    const h = (heights[c0] ?? 0) * (1 - f) + (heights[c1] ?? 0) * f;
    const curl = (curls[c0] ?? 0) * (1 - f) + (curls[c1] ?? 0) * f;
    let size = blob.size * (h / CREST) * (blob.tip ? 0.55 + 0.6 * Math.min(curl, 1.2) : 1);
    // Al reventar la espuma se abre un poco y se va con el agua, sin quedar en fila en el suelo.
    size *= 1 + crash * 0.25 - smoothstep(0.6, 1, crash) * 0.6;
    size *= Math.min(1, birth * 1.2);
    // Medio hundida en el agua: asoma, no flota.
    const lift = size * 0.1;
    blobAt.set(
      lerp(position, 0) + lerp(normal, 0) * lift,
      Math.max(size * 0.3, lerp(position, 1) + lerp(normal, 1) * lift) * (1 - crash * 0.7),
      lerp(position, 2) + lerp(normal, 2) * lift,
    );
    blobScale.setScalar(Math.max(0.001, size));
    blobMatrix.compose(blobAt, blob.turn, blobScale);
    wave.foam.setMatrixAt(i, blobMatrix);
  });
  wave.foam.instanceMatrix.needsUpdate = true;
}

/** Pasa el tiempo a los materiales y el avance al suelo mojado. */
function paint(wave: Wave, time: number): void {
  const water = wave.body.material;
  const foam = wave.foam.material;
  const wet = wave.trail.material;
  setUniform(water, 'uTime', time);
  setUniform(foam, 'uTime', time);
  // Al final se deshace en pinceladas mientras se hunde.
  const fade = wave.ending < 0 ? 1 : 1 - smoothstep(0.12, CRASH_SECONDS + 0.1, wave.ending);
  setUniform(water, 'uFade', fade);
  if (wave.light) {
    const birth = Math.min(1, wave.age / RISE_SECONDS);
    wave.light.material.opacity = birth * fade * (0.85 + 0.15 * Math.sin(time * 9));
  }
  const foamFade = wave.ending < 0 ? 1 : 1 - smoothstep(0.2, CRASH_SECONDS + 0.15, wave.ending);
  setUniform(foam, 'uFade', foamFade);
  setUniform(wet, 'uFront', wave.travelled);
  setUniform(wet, 'uAfter', Math.max(0, wave.ending));
  // El suelo mojado se queda donde nació la ola (la vista avanza con ella).
  wave.trail.position.set(0, 0.03, -wave.travelled);
}

/** Pasa un punto de la ola (x a lo ancho, y, z hacia adelante) al mundo. */
function toWorld(
  view: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  out: THREE.Vector3,
): THREE.Vector3 {
  return out.set(x, y, z).applyMatrix4(view.matrixWorld);
}

const sprayAt = new THREE.Vector3();
const SPRAY_MATTE = new THREE.Color('#cfe6ff');
const SPRAY_DEEP_MATTE = new THREE.Color('#6aa6ea');
/** Con luz, las gotas brillan como las de antes. */
const SPRAY_LIT = new THREE.Color('#bfeaff').multiplyScalar(1.7);
const SPRAY_DEEP_LIT = WATER_LIGHT.clone().multiplyScalar(1.5);
let SPRAY = SPRAY_MATTE;
let SPRAY_DEEP = SPRAY_DEEP_MATTE;

/** Un punto de la grilla en el mundo. */
function gridPoint(wave: Wave, view: THREE.Object3D, col: number, row: number): THREE.Vector3 {
  const v = (col * ROWS + row) * 3;
  return toWorld(
    view,
    wave.position[v] ?? 0,
    wave.position[v + 1] ?? 0,
    wave.position[v + 2] ?? 0,
    sprayAt,
  );
}

const TIP_ROW = rowAt(7);
const CREST_ROW = rowAt(4.4);
const FOOT_ROW = rowAt(12.8);

/** Agua que salta mientras avanza: del labio que rompe, del pie y de los costados. */
function spray(wave: Wave, view: THREE.Object3D, particles: Particles): void {
  view.updateMatrixWorld();
  const forward = wave.speed;
  const { dir } = wave;
  // Del labio, donde el tramo ya está rompiendo: gotas que salen por delante y caen.
  for (let i = 0; i < 2; i++) {
    const col = 2 + Math.floor(Math.random() * (COLUMNS - 4));
    const curl = wave.curls[col] ?? 0;
    if (curl < 0.65 || Math.random() > curl - 0.4) continue;
    const at = gridPoint(wave, view, col, TIP_ROW);
    at.x += dir.x * 0.4;
    at.z += dir.z * 0.4;
    const push = forward * (1.05 + Math.random() * 0.4);
    particles.emit({
      x: at.x,
      y: at.y,
      z: at.z,
      vx: dir.x * push + (Math.random() - 0.5) * 1.5,
      vy: 0.5 + Math.random() * 2.5,
      vz: dir.z * push + (Math.random() - 0.5) * 1.5,
      color: Math.random() < 0.7 ? SPRAY : SPRAY_DEEP,
      life: 0.5 + Math.random() * 0.25,
      size: 0.3 + Math.random() * 0.3,
      gravity: -14,
      shape: Math.random() < 0.6 ? 'drop' : 'splash',
    });
  }
  // La cresta suelta agua hacia atrás y arriba: se queda atrás mientras la ola sigue.
  for (let i = 0; i < 2; i++) {
    const col = 3 + Math.floor(Math.random() * (COLUMNS - 6));
    if ((wave.heights[col] ?? 0) < CREST * 0.5) continue;
    const at = gridPoint(wave, view, col, CREST_ROW);
    const push = forward * (0.35 + Math.random() * 0.3);
    particles.emit({
      x: at.x,
      y: at.y + 0.15,
      z: at.z,
      vx: dir.x * push + (Math.random() - 0.5),
      vy: 2.5 + Math.random() * 2,
      vz: dir.z * push + (Math.random() - 0.5),
      color: SPRAY,
      life: 0.45 + Math.random() * 0.2,
      size: 0.3 + Math.random() * 0.25,
      gravity: -9,
      shape: Math.random() < 0.5 ? 'splash' : 'drop',
    });
  }
  // El pie revuelto: espuma que salta adelante, al ras del suelo.
  for (let i = 0; i < 2; i++) {
    const col = 2 + Math.floor(Math.random() * (COLUMNS - 4));
    const at = gridPoint(wave, view, col, FOOT_ROW);
    particles.emit({
      x: at.x,
      y: 0.15,
      z: at.z,
      vx: dir.x * forward * 1.05,
      vy: 1 + Math.random() * 1.5,
      vz: dir.z * forward * 1.05,
      color: SPRAY,
      life: 0.35,
      size: 0.45 + Math.random() * 0.3,
      gravity: -10,
      shape: 'splash',
    });
  }
  // Los costados: el agua se derrama hacia afuera.
  for (const side of [0, COLUMNS - 1]) {
    if (Math.random() > 0.5) continue;
    const at = gridPoint(wave, view, side === 0 ? 2 : COLUMNS - 3, rowAt(8));
    const out = side === 0 ? -1 : 1;
    particles.emit({
      x: at.x,
      y: Math.max(0.3, at.y),
      z: at.z,
      vx: dir.x * forward * 0.8 + -dir.z * out * 2.5,
      vy: 1.5 + Math.random() * 1.5,
      vz: dir.z * forward * 0.8 + dir.x * out * 2.5,
      color: SPRAY,
      life: 0.5,
      size: 0.35,
      gravity: -12,
      shape: 'drop',
    });
  }
}

/** Al nacer: el agua brota del suelo frente a quien la lanzó, a todo lo ancho. */
function surge(wave: Wave, view: THREE.Object3D, particles: Particles): void {
  view.updateMatrixWorld();
  for (let i = 0; i < 26; i++) {
    const u = (i / 25) * 2 - 1;
    const at = toWorld(view, u * wave.halfWidth, 0.1, 0.3, sprayAt);
    particles.emit({
      x: at.x,
      y: at.y,
      z: at.z,
      vx: wave.dir.x * (2 + Math.random() * 3),
      vy: 4 + Math.random() * 4,
      vz: wave.dir.z * (2 + Math.random() * 3),
      color: Math.random() < 0.6 ? SPRAY : SPRAY_DEEP,
      life: 0.55 + Math.random() * 0.25,
      size: 0.4 + Math.random() * 0.35,
      gravity: -14,
      shape: Math.random() < 0.5 ? 'splash' : 'drop',
    });
  }
}

/** El golpe final: el labio pega en el suelo a todo lo ancho y el agua salta lejos. */
function crash(wave: Wave, view: THREE.Object3D, particles: Particles): void {
  view.updateMatrixWorld();
  const { dir } = wave;
  for (let i = 0; i < 44; i++) {
    const u = (Math.random() * 2 - 1) * 0.95;
    const col = Math.round(((u + 1) / 2) * (COLUMNS - 1));
    const h = wave.heights[col] ?? 0;
    if (h < 0.3) continue;
    const at = toWorld(view, u * (wave.halfWidth + 0.4), 0.3, 1.2 * (h / CREST) + 1, sprayAt);
    const push = 2 + Math.random() * 4;
    const splash = i % 4 === 0;
    particles.emit({
      x: at.x,
      y: at.y,
      z: at.z,
      vx: dir.x * push + (Math.random() - 0.5) * 2,
      vy: 3 + Math.random() * 5,
      vz: dir.z * push + (Math.random() - 0.5) * 2,
      color: Math.random() < 0.65 ? SPRAY : SPRAY_DEEP,
      life: 0.6 + Math.random() * 0.35,
      size: splash ? 0.8 + Math.random() * 0.4 : 0.35 + Math.random() * 0.3,
      gravity: -13,
      shape: splash ? 'splash' : 'drop',
    });
  }
  // Columnas de espuma que suben donde pega el labio.
  for (let i = 0; i < 14; i++) {
    const u = (i / 13) * 1.7 - 0.85;
    const at = toWorld(view, u * wave.halfWidth, 0.4, 1.6, sprayAt);
    particles.emit({
      x: at.x,
      y: at.y,
      z: at.z,
      vx: dir.x * (1 + Math.random() * 2),
      vy: 6 + Math.random() * 4,
      vz: dir.z * (1 + Math.random() * 2),
      color: SPRAY,
      life: 0.75 + Math.random() * 0.25,
      size: 1 + Math.random() * 0.5,
      gravity: -14,
      shape: 'splash',
    });
  }
}

/** Mientras revienta: agua que salta del labio que cae, en tramos al azar. */
function crashSpray(wave: Wave, view: THREE.Object3D, particles: Particles): void {
  view.updateMatrixWorld();
  const { dir } = wave;
  for (let i = 0; i < 3; i++) {
    const col = 2 + Math.floor(Math.random() * (COLUMNS - 4));
    if ((wave.heights[col] ?? 0) < 0.4) continue;
    const at = gridPoint(wave, view, col, TIP_ROW);
    particles.emit({
      x: at.x,
      y: Math.max(0.3, at.y),
      z: at.z,
      vx: dir.x * (2 + Math.random() * 3) + (Math.random() - 0.5) * 2,
      vy: 3 + Math.random() * 4,
      vz: dir.z * (2 + Math.random() * 3) + (Math.random() - 0.5) * 2,
      color: Math.random() < 0.7 ? SPRAY : SPRAY_DEEP,
      life: 0.5 + Math.random() * 0.3,
      size: 0.5 + Math.random() * 0.4,
      gravity: -13,
      shape: Math.random() < 0.5 ? 'splash' : 'drop',
    });
  }
}
