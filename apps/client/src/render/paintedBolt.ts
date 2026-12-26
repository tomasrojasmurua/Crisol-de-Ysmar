import type { ElementId } from '@crisol/core';
import * as THREE from 'three';
import waterBrushUrl from '../assets/vfx/pincel-agua.webp';
import fireBrushUrl from '../assets/vfx/pincel-fuego.webp';
import leafBrushUrl from '../assets/vfx/pincel-hojas.webp';
import smokeBrushUrl from '../assets/vfx/pincel-humo.webp';
import stormBrushUrl from '../assets/vfx/pincel-rayo.webp';
import shadowBrushUrl from '../assets/vfx/pincel-sombra.webp';
import { createGlowTexture } from './arena/textures';
import { disposeTree, shared } from './dispose';
import { paintedStyle } from './paintedMagic';

/**
 * Proyectil pintado en 3D (prueba, ver `paintedMagic.ts`): en vez de un sprite que viaja, un
 * cuerpo con volumen que hierve, una cola de lenguas que se mecen detrás y, al chocar, un
 * estallido que se deshace en pinceladas. Todo pintado con degradados suaves y un pincel que
 * corre por la superficie, como las texturas del kit de la arena.
 *
 * Por ahora solo el fuego (Brasa); los tonos de los demás elementos ya están para probarlos.
 */

/**
 * En qué se convierte cada elemento al apagarse: humo para el fuego, sombra violeta para Umbra,
 * espuma para el agua, nube para la tormenta y polvo de tierra para la raíz.
 */
const AFTER_TONES: Readonly<Record<ElementId, string>> = {
  brasa: '#3a3032',
  tormenta: '#56617a',
  marea: '#9cc6e8',
  raiz: '#4a3c26',
  umbra: '#1c1028',
};

/** Los tonos de cada elemento, de la sombra al centro: borde, cuerpo, luz y centro. */
const BOLT_TONES: Readonly<Record<ElementId, readonly [string, string, string, string]>> = {
  brasa: ['#5a1206', '#d8401a', '#ff9a3c', '#ffe9a8'],
  tormenta: ['#1b3570', '#4f8fd8', '#8fc8f4', '#dcefff'],
  marea: ['#08245e', '#1f5fd0', '#4f9ee8', '#a8dcf8'],
  raiz: ['#173f16', '#3f9a3a', '#8fdc6a', '#eaffc4'],
  umbra: ['#14062a', '#5a2a9a', '#a46cf0', '#ecd8ff'],
};

/**
 * Cuánto brilla cada elemento: solo el centro más caliente pasa el umbral del resplandor, y un
 * halo corto lo rodea. El fuego y el rayo son luz; la sombra, apenas; el agua y la raíz son
 * materia y casi no brillan.
 */
export const MAGIC_GLOW: Readonly<Record<ElementId, number>> = {
  brasa: 1,
  tormenta: 1.1,
  umbra: 0.45,
  marea: 0.2,
  raiz: 0.1,
};

/** Con la luz de Marea y Raíz (`paintedStyle.glow`), el agua y la raíz brillan algo más. */
const MAGIC_GLOW_LIT: Readonly<Partial<Record<ElementId, number>>> = { marea: 0.45, raiz: 0.35 };

/** Cuánto brilla el centro de un elemento con el estilo elegido. */
export function magicGlow(element: ElementId): number {
  return (paintedStyle.glow ? MAGIC_GLOW_LIT[element] : undefined) ?? MAGIC_GLOW[element];
}

/** El pincel pintado de cada elemento (texturas grises pintadas en ChatGPT, 256 × 256). */
export type BrushName = 'fuego' | 'rayo' | 'agua' | 'hojas' | 'sombra' | 'humo';
const BRUSH_URLS: Readonly<Record<BrushName, string>> = {
  fuego: fireBrushUrl,
  rayo: stormBrushUrl,
  agua: waterBrushUrl,
  hojas: leafBrushUrl,
  sombra: shadowBrushUrl,
  humo: smokeBrushUrl,
};
export const ELEMENT_BRUSH: Readonly<Record<ElementId, BrushName>> = {
  brasa: 'fuego',
  tormenta: 'rayo',
  marea: 'agua',
  raiz: 'hojas',
  umbra: 'sombra',
};
const brushes = new Map<BrushName, THREE.Texture>();

/** El pincel pintado, compartido y repetible (baja con el resto de las imágenes de la magia). */
export function brushTexture(name: BrushName): THREE.Texture {
  let texture = brushes.get(name);
  if (!texture) {
    texture = new THREE.TextureLoader().load(BRUSH_URLS[name]);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.colorSpace = THREE.NoColorSpace;
    texture.anisotropy = 2;
    brushes.set(name, shared(texture));
  }
  return texture;
}

/** Empieza a bajar los seis pinceles, para que estén listos antes del primer hechizo. */
export function preloadBrushes(): void {
  for (const name of Object.keys(BRUSH_URLS) as BrushName[]) brushTexture(name);
}

const NOISE_SIZE = 128;
let noiseTexture: THREE.DataTexture | null = null;

/**
 * Un ruido suave que se repite sin costuras: el "pincel" que corre por la magia. Se arma una
 * vez en el celular (128 × 128, 16 kB) en vez de bajar otra imagen.
 */
export function brushNoise(): THREE.DataTexture {
  if (noiseTexture) return noiseTexture;
  const size = NOISE_SIZE;
  const data = new Uint8Array(size * size * 4);
  // Ruido de valor en tres octavas, cada una periódica en el tamaño de la imagen.
  const octaves = [
    { cells: 4, weight: 0.55 },
    { cells: 8, weight: 0.3 },
    { cells: 16, weight: 0.15 },
  ];
  const lattices = octaves.map(({ cells }) => {
    const values = new Float32Array(cells * cells);
    let seed = cells * 7919;
    for (let i = 0; i < values.length; i++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      values[i] = seed / 0x7fffffff;
    }
    return values;
  });
  const smooth = (t: number) => t * t * (3 - 2 * t);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let value = 0;
      octaves.forEach(({ cells, weight }, o) => {
        const lattice = lattices[o] as Float32Array;
        const fx = (x / size) * cells;
        const fy = (y / size) * cells;
        const x0 = Math.floor(fx);
        const y0 = Math.floor(fy);
        const at = (i: number, j: number) =>
          lattice[((j + cells) % cells) * cells + ((i + cells) % cells)] ?? 0;
        const tx = smooth(fx - x0);
        const ty = smooth(fy - y0);
        const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * tx;
        const bottom = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * tx;
        value += (top + (bottom - top) * ty) * weight;
      });
      const k = (y * size + x) * 4;
      const v = Math.round(Math.min(1, Math.max(0, value)) * 255);
      data[k] = v;
      data[k + 1] = v;
      data[k + 2] = v;
      data[k + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  noiseTexture = shared(texture);
  return texture;
}

/** Los degradados de la magia: borde → cuerpo → luz → centro, con tramos cortos y suaves. */
export const RAMP = /* glsl */ `
  vec3 ramp( float v ) {
    vec3 c = mix( uTone0, uTone1, smoothstep( 0.18, 0.32, v ) );
    c = mix( c, uTone2, smoothstep( 0.45, 0.6, v ) );
    c = mix( c, uTone3, smoothstep( 0.74, 0.86, v ) );
    return c;
  }
`;

function toneUniforms(element: ElementId) {
  const [a, b, c, d] = BOLT_TONES[element];
  return {
    uTone0: { value: new THREE.Color(a) },
    uTone1: { value: new THREE.Color(b) },
    uTone2: { value: new THREE.Color(c) },
    // El centro queda bajo el blanco: con el resplandor de la escena, pasarse lo quema a blanco
    // y deja de verse pintado (los tonos fríos, sobre todo).
    uTone3: { value: new THREE.Color(d).multiplyScalar(element === 'brasa' ? 1.2 : 0.95) },
    uGlow: { value: magicGlow(element) },
  };
}

/** El cuerpo: una esfera que hierve, con el pincel corriendo hacia atrás. */
export function coreMaterial(element: ElementId): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uNoise: { value: null },
        uTime: { value: 0 },
        uFade: { value: 1 },
        uHeat: { value: 1 },
        uSmoke: { value: new THREE.Color('#3a3032') },
        uSeed: { value: 0 },
        uBoil: { value: 0.35 },
      },
      toneUniforms(element),
    ]),
    vertexShader: /* glsl */ `
      #include <fog_pars_vertex>
      uniform sampler2D uNoise;
      uniform float uTime;
      uniform float uBoil;
      varying vec3 vNormal;
      varying vec3 vView;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        // Hierve: la superficie sube y baja con el pincel que corre.
        float boil = texture2D( uNoise, uv * vec2( 2.0, 1.0 ) + vec2( uTime * 0.35, -uTime * 0.9 ) ).r;
        vec3 displaced = position + normal * ( boil - 0.5 ) * uBoil;
        vec4 mvPosition = modelViewMatrix * vec4( displaced, 1.0 );
        vNormal = normalize( normalMatrix * normal );
        vView = -mvPosition.xyz;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <fog_pars_fragment>
      uniform sampler2D uNoise;
      uniform float uTime;
      uniform float uFade;
      uniform float uHeat;
      uniform vec3 uSmoke;
      uniform float uSeed;
      uniform vec3 uTone0;
      uniform vec3 uTone1;
      uniform vec3 uTone2;
      uniform vec3 uTone3;
      uniform float uGlow;
      varying vec3 vNormal;
      varying vec3 vView;
      varying vec2 vUv;
      ${RAMP}
      void main() {
        float facing = clamp( dot( normalize( vNormal ), normalize( vView ) ), 0.0, 1.0 );
        // Dos pinceladas que corren a distinta velocidad, estiradas como lenguas.
        vec2 seed = vec2( uSeed, uSeed * 0.37 );
        float a = texture2D( uNoise, vUv * vec2( 3.0, 1.2 ) + vec2( uTime * 0.25, -uTime * 1.4 ) + seed ).r;
        float b = texture2D( uNoise, vUv * vec2( 5.0, 2.0 ) - vec2( uTime * 0.4, uTime * 2.1 ) + seed ).r;
        // Al enfriarse (en el estallido) el fuego baja de tono y se vuelve humo desde el borde.
        float v = facing * 0.85 + ( a - 0.5 ) * 0.55 + ( b - 0.5 ) * 0.3 - ( 1.0 - uHeat ) * 0.55;
        // Se deshace en pinceladas al apagarse, primero por el borde.
        // El borde se lee en una versión borrosa del pincel (un mipmap más chico): se deshace en
        // manchas redondas, como pinceladas, y no en pelusa.
        float soft = texture2D( uNoise, vUv * vec2( 3.0, 1.2 ) + vec2( uTime * 0.25, -uTime * 1.4 ) + seed, 3.0 ).r;
        if ( soft + b * 0.25 + ( 1.0 - facing ) * 0.5 > uFade * 1.85 ) discard;
        vec3 fire = ramp( v );
        // El corazón caliente pasa del blanco y lo toma el resplandor; el borde sigue pintado.
        fire += uTone3 * uGlow * smoothstep( 0.8, 1.05, v ) * clamp( uHeat, 0.0, 1.2 ) * 0.9;
        float smoke = smoothstep( 0.15, 0.55, ( 1.0 - uHeat ) * 1.2 - facing * 0.35 + ( a - 0.5 ) * 0.5 );
        // El humo es pintura mate: oscuro en el borde, apenas más claro de frente.
        // y más claro arriba, donde le da la luz de la luna.
        vec3 smokeColor = uSmoke * ( 0.6 + facing * 0.45 + max( normalize( vNormal ).y, 0.0 ) * 0.5 );
        gl_FragColor = vec4( mix( fire, smokeColor, smoke ), 1.0 );
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
    fog: true,
  });
}

/**
 * Una lengua de la cola: un cono que sale del cuerpo hacia atrás, se mece como una llama y se
 * deshace en la punta con el pincel.
 */
function tongueMaterial(element: ElementId): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uNoise: { value: null },
        uTime: { value: 0 },
        uPhase: { value: 0 },
        uSway: { value: 1 },
      },
      toneUniforms(element),
    ]),
    vertexShader: /* glsl */ `
      #include <fog_pars_vertex>
      uniform float uTime;
      uniform float uPhase;
      uniform float uSway;
      varying vec2 vUv;
      varying float vAlong;
      void main() {
        vUv = uv;
        // 0 en el cuerpo y 1 en la punta (el cono va de +y a -y antes de girarlo).
        float along = clamp( 0.5 - position.y, 0.0, 1.0 );
        vAlong = along;
        vec3 p = position;
        float wave = uTime * 9.0 + uPhase;
        p.x += sin( wave - along * 5.0 ) * 0.22 * along * uSway;
        p.z += cos( wave * 0.8 - along * 4.0 ) * 0.16 * along * uSway;
        vec4 mvPosition = modelViewMatrix * vec4( p, 1.0 );
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <fog_pars_fragment>
      uniform sampler2D uNoise;
      uniform float uTime;
      uniform float uPhase;
      uniform vec3 uTone0;
      uniform vec3 uTone1;
      uniform vec3 uTone2;
      uniform vec3 uTone3;
      uniform float uGlow;
      varying vec2 vUv;
      varying float vAlong;
      ${RAMP}
      void main() {
        float n = texture2D( uNoise, vec2( vUv.x * 2.0 + uPhase, vAlong * 1.5 - uTime * 2.6 ) ).r;
        // Se come de la punta hacia el cuerpo: el borde de la pincelada, limpio.
        float edge = vAlong * 1.05 + ( n - 0.5 ) * 0.6;
        if ( edge > 0.78 ) discard;
        float v = ( 1.0 - vAlong ) * 0.95 + ( n - 0.5 ) * 0.4 - 0.08;
        // La raíz de la lengua, pegada al cuerpo, también brilla un poco.
        vec3 c = ramp( v ) + uTone3 * uGlow * smoothstep( 0.78, 0.95, v ) * 0.6;
        gl_FragColor = vec4( c, 1.0 );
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
 * Cambia el valor de un uniforme sin reemplazar el objeto: three.js guarda la referencia al
 * compilar, y un objeto nuevo ya no llegaría a la tarjeta gráfica.
 */
export function setUniform(material: THREE.ShaderMaterial, name: string, value: unknown): void {
  const uniform = material.uniforms[name];
  if (uniform) uniform.value = value;
}

const coreGeometry = shared(new THREE.SphereGeometry(1, 20, 14));
/**
 * Una lengua de 1 de largo, con forma de gota: cerrada y gruesa arriba (y = 0,5, dentro del
 * cuerpo) y afinándose hasta la punta abajo (y = -0,5).
 */
const tongueGeometry = shared(
  new THREE.LatheGeometry(
    [0, 0.06, 0.15, 0.3, 0.5, 0.7, 0.85, 1].map(
      (along) =>
        new THREE.Vector2(
          // Sube rápido a lo más ancho y se afina en curva hacia la punta.
          Math.max(0.001, Math.sin(Math.min(1, along / 0.18) * (Math.PI / 2)) * (1 - along) ** 0.9),
          0.5 - along,
        ),
    ),
    10,
  ),
);

/**
 * La luz que la magia echa en el suelo: una mancha suave del color del elemento, como los
 * charcos de luz de los braseros. Sin luces de verdad, que en un celular cuestan caro.
 */
let poolTexture: THREE.Texture | null = null;
const poolGeometry = shared(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2));
function lightPool(
  element: ElementId,
  size: number,
  height: number,
): THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> {
  poolTexture ??= shared(createGlowTexture());
  const pool = new THREE.Mesh(
    poolGeometry,
    new THREE.MeshBasicMaterial({
      map: poolTexture,
      color: new THREE.Color(BOLT_TONES[element][2]).multiplyScalar(0.32),
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    }),
  );
  pool.scale.setScalar(size);
  // Pegada al suelo, debajo de la magia (que vuela a `height` metros).
  pool.position.y = 0.04 - height;
  pool.renderOrder = -1;
  return pool;
}

/**
 * El halo: un resplandor corto y redondo alrededor de la magia, del color de su luz y tan fuerte
 * como brilla el elemento. Nada para la raíz y el agua mates, que casi no brillan.
 */
function glowHalo(element: ElementId, size: number): THREE.Sprite | null {
  const glow = magicGlow(element);
  if (glow < 0.15) return null;
  poolTexture ??= shared(createGlowTexture());
  const halo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: poolTexture,
      color: new THREE.Color(BOLT_TONES[element][2]).multiplyScalar(0.55 * glow),
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    }),
  );
  halo.scale.setScalar(size);
  halo.userData.size = size;
  return halo;
}

interface BoltParts {
  readonly core: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  readonly tongues: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>[];
  readonly materials: THREE.ShaderMaterial[];
  readonly halo: THREE.Sprite | null;
  /** De qué reserva es (elemento y si lleva luz en el suelo), ver `releasePaintedBolt`. */
  readonly key: string;
}

/** Una lengua grande al centro y tres más finas alrededor, cada una a su ritmo. */
const TONGUE_LAYOUT = [
  { length: 4.6, width: 0.95, x: 0, y: 0.05, phase: 0 },
  { length: 3.2, width: 0.6, x: 0.4, y: 0.3, phase: 1.7 },
  { length: 2.8, width: 0.55, x: -0.4, y: 0.2, phase: 3.4 },
  { length: 2.4, width: 0.5, x: 0.05, y: -0.35, phase: 5.1 },
] as const;

/**
 * Proyectiles terminados, listos para volver a usarse. Cada uno son 5 materiales de
 * sombreador propios: en una pelea de 6 salen varios por segundo, y three.js revisa el
 * sombreador de cada material nuevo en el cuadro en que aparece.
 */
const freeBolts = new Map<string, THREE.Group[]>();
/** Cuántos proyectiles terminados se guardan por elemento. */
const FREE_BOLTS_PER_KIND = 12;

/**
 * Arma el proyectil pintado de un elemento con radio `size`. Va dentro del grupo del
 * proyectil, que ya se gira hacia donde vuela (+z hacia adelante).
 */
export function createPaintedBolt(
  element: ElementId,
  size: number,
  options: {
    readonly pool?: boolean;
    /** Cuánto se estiran las lenguas: más en lo que vuela rápido, como un cometa. */
    readonly stretch?: number;
  } = {},
): THREE.Group {
  const key = `${element}:${options.pool !== false}`;
  const group = freeBolts.get(key)?.pop() ?? buildPaintedBolt(element, options.pool !== false, key);
  const parts = group.userData.bolt as BoltParts;
  const stretch = options.stretch ?? 1;
  parts.core.scale.setScalar(size * 0.85);
  parts.core.rotation.set(0, 0, 0);
  parts.tongues.forEach((tongue, i) => {
    const t = TONGUE_LAYOUT[i] ?? TONGUE_LAYOUT[0];
    const length = t.length * (t.width > 0.9 ? stretch : 1 + (stretch - 1) * 0.6);
    tongue.scale.set(size * t.width, size * length, size * t.width);
    tongue.position.set(size * t.x, size * t.y, -size * (length * 0.5 - 0.6));
  });
  if (parts.halo) {
    parts.halo.scale.setScalar(size * 3.4);
    parts.halo.userData.size = size * 3.4;
  }
  return group;
}

/**
 * Devuelve un proyectil terminado para volver a usarlo (lo saca de donde estaba). Solo para
 * los que nadie cambió por fuera de `createPaintedBolt` y `updatePaintedBolt`.
 */
export function releasePaintedBolt(group: THREE.Object3D): void {
  group.removeFromParent();
  const parts = group.userData.bolt as BoltParts | undefined;
  if (!parts) return;
  let free = freeBolts.get(parts.key);
  if (!free) {
    free = [];
    freeBolts.set(parts.key, free);
  }
  if (free.length < FREE_BOLTS_PER_KIND) free.push(group as THREE.Group);
  else disposeTree(group);
}

/** Cuántos estallidos y proyectiles por elemento se dejan listos al cargar (ver `stockPaintedPools`). */
const STOCK_BURSTS = 4;
const STOCK_BOLTS = 3;

/**
 * Llena las reservas de estallidos y proyectiles de cada elemento y devuelve los que armó, para
 * que quien llama prepare sus materiales (`renderer.compile`) en la pantalla de carga. Así los
 * primeros golpes de la partida ya no arman nada.
 */
export function stockPaintedPools(): THREE.Object3D[] {
  const made: THREE.Object3D[] = [];
  for (const element of Object.keys(BOLT_TONES) as ElementId[]) {
    let bursts = freeBursts.get(element);
    if (!bursts) {
      bursts = [];
      freeBursts.set(element, bursts);
    }
    while (bursts.length < STOCK_BURSTS) {
      const burst = buildPaintedBurst(element);
      resetPaintedBurst(burst, 0.4);
      bursts.push(burst);
      made.push(burst);
    }
    const key = `${element}:true`;
    let bolts = freeBolts.get(key);
    if (!bolts) {
      bolts = [];
      freeBolts.set(key, bolts);
    }
    while (bolts.length < STOCK_BOLTS) {
      const bolt = buildPaintedBolt(element, true, key);
      bolts.push(bolt);
      made.push(bolt);
    }
  }
  return made;
}

function buildPaintedBolt(element: ElementId, withPool: boolean, key: string): THREE.Group {
  const group = new THREE.Group();
  const noise = brushTexture(ELEMENT_BRUSH[element]);
  const core = new THREE.Mesh(coreGeometry, coreMaterial(element));
  setUniform(core.material, 'uNoise', noise);
  group.add(core);
  const tongues: BoltParts['tongues'] = [];
  for (const t of TONGUE_LAYOUT) {
    const material = tongueMaterial(element);
    setUniform(material, 'uNoise', noise);
    setUniform(material, 'uPhase', t.phase);
    const tongue = new THREE.Mesh(tongueGeometry, material);
    // El cono apunta hacia atrás (-z) desde el cuerpo.
    tongue.rotation.x = Math.PI / 2;
    group.add(tongue);
    tongues.push(tongue);
  }
  // Proyectiles a 1,3 m del suelo (ver `SpellViews.updateProjectile`).
  // La luz en el suelo, solo si vuela derecho a la altura de un proyectil.
  if (withPool) group.add(lightPool(element, 3.2, 1.3));
  const halo = glowHalo(element, 1);
  if (halo) group.add(halo);
  const parts: BoltParts = {
    core,
    tongues,
    materials: [core.material, ...tongues.map((t) => t.material)],
    halo,
    key,
  };
  group.userData.bolt = parts;
  return group;
}

/** Mueve el proyectil pintado: hierve, se mecen las lenguas y se estira al volar. */
export function updatePaintedBolt(group: THREE.Object3D, time: number): void {
  const parts = group.userData.bolt as BoltParts | undefined;
  if (!parts) return;
  for (const material of parts.materials) setUniform(material, 'uTime', time);
  // Late un poco: se aplasta y se estira como algo vivo.
  const beat = Math.sin(time * 17);
  parts.core.scale.set(
    parts.core.scale.x,
    parts.core.scale.x * (1 + beat * 0.06),
    parts.core.scale.x * (1.12 - beat * 0.05),
  );
  parts.core.rotation.z = time * 3;
  // El halo titila, como una llama o una chispa viva.
  if (parts.halo) {
    const flicker = 1 + Math.sin(time * 23) * 0.06 + Math.sin(time * 37 + 1.3) * 0.05;
    parts.halo.scale.setScalar((parts.halo.userData.size as number) * flicker);
  }
}

/**
 * El estallido al chocar, por etapas como una explosión de verdad: un golpe de luz corto, unas
 * nubes de fuego que salen rápido y frenan, suben con el calor y se enfrían hasta volverse
 * humo, y brasas que saltan y caen. Dura `BURST_SECONDS`.
 */
export const BURST_SECONDS = 1.1;

interface Puff {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  /** Hacia dónde sale con un estallido de tamaño 1 (se multiplica por el tamaño). */
  readonly drift: THREE.Vector3;
  /** Cuándo empieza (segundos) y cuánto crece. */
  readonly delay: number;
  readonly grow: number;
  /** Las de humo salen más tarde, suben lento y nunca arden. */
  readonly smoke: boolean;
}

interface Burst {
  readonly element: ElementId;
  readonly puffs: Puff[];
  readonly flash: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  /** La luz en el suelo: fuerte en el golpe y se apaga con el fuego. */
  readonly pool: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  /** El resplandor del golpe: grande en el instante y se apaga rápido. */
  readonly halo: THREE.Sprite | null;
  size: number;
  age: number;
}

/** Un número fijo entre 0 y 1 por índice: el estallido se ve igual en todos los celulares. */
function hash(i: number): number {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Estallidos terminados, listos para volver a usarse (por elemento). Cada estallido son 16
 * materiales y 16 piezas: armarlos en cada golpe eran unos 20 materiales nuevos por segundo en
 * una pelea de 6, y three.js revisa el sombreador de cada material nuevo en el cuadro en que
 * aparece (con el procesador 4 veces más lento, la mitad del trabajo de dibujo de la magia).
 */
const freeBursts = new Map<ElementId, THREE.Group[]>();
/** Cuántos estallidos terminados se guardan por elemento (más que esto a la vez no se ve). */
const FREE_BURSTS_PER_ELEMENT = 12;

export function createPaintedBurst(element: ElementId, size: number): THREE.Group {
  const reused = freeBursts.get(element)?.pop();
  const group = reused ?? buildPaintedBurst(element);
  resetPaintedBurst(group, size);
  return group;
}

/**
 * Devuelve un estallido terminado para volver a usarlo (en vez de liberarlo). Sus materiales y
 * geometrías son propios del estallido o compartidos: no hay nada que liberar.
 */
export function releasePaintedBurst(group: THREE.Object3D): void {
  group.removeFromParent();
  const burst = group.userData.burst as Burst | undefined;
  if (!burst) return;
  let free = freeBursts.get(burst.element);
  if (!free) {
    free = [];
    freeBursts.set(burst.element, free);
  }
  if (free.length < FREE_BURSTS_PER_ELEMENT) free.push(group as THREE.Group);
  else disposeTree(group);
}

function buildPaintedBurst(element: ElementId): THREE.Group {
  const group = new THREE.Group();
  const noise = brushTexture(ELEMENT_BRUSH[element]);
  const smokeBrush = brushTexture('humo');
  const puffs: Puff[] = [];
  // Siete nubes de fuego alrededor del golpe (más arriba que abajo) y seis de humo encima.
  for (let i = 0; i < 13; i++) {
    const smoke = i >= 7;
    const material = coreMaterial(element);
    setUniform(material, 'uNoise', smoke ? smokeBrush : noise);
    setUniform(material, 'uSeed', hash(i) * 7);
    (material.uniforms.uSmoke?.value as THREE.Color | undefined)?.set(AFTER_TONES[element]);
    // Nubes desparejas: la superficie hierve el doble que en vuelo.
    setUniform(material, 'uBoil', smoke ? 0.9 : 0.7);
    const mesh = new THREE.Mesh(coreGeometry, material);
    group.add(mesh);
    const angle = hash(i + 20) * Math.PI * 2;
    const out = smoke ? 0.6 + hash(i + 40) * 0.5 : 0.7 + hash(i + 40) * 0.6;
    puffs.push({
      mesh,
      drift: new THREE.Vector3(
        Math.cos(angle) * out,
        smoke ? 0.9 + hash(i + 60) * 0.8 : 0.2 + hash(i + 60) * 0.8,
        Math.sin(angle) * out,
      ),
      delay: smoke ? 0.16 + (i - 7) * 0.05 : hash(i + 80) * 0.06,
      grow: smoke ? 0.4 + hash(i + 90) * 0.25 : 0.7 + hash(i + 90) * 0.5,
      smoke,
    });
  }
  // El golpe: un centro blanco caliente que dura dos o tres cuadros.
  const flashMaterial = coreMaterial(element);
  setUniform(flashMaterial, 'uNoise', noise);
  const flash = new THREE.Mesh(coreGeometry, flashMaterial);
  group.add(flash);
  const pool = lightPool(element, 1, 1.3);
  group.add(pool);
  const halo = glowHalo(element, 1);
  if (halo) group.add(halo);
  const burst: Burst = { element, puffs, flash, pool, halo, size: 1, age: 0 };
  group.userData.burst = burst;
  return group;
}

/** Deja un estallido (nuevo o reusado) listo para empezar con tamaño `size`. */
function resetPaintedBurst(group: THREE.Group, size: number): void {
  const burst = group.userData.burst as Burst;
  burst.size = size;
  burst.age = 0;
  group.position.set(0, 0, 0);
  group.rotation.set(0, 0, 0);
  group.scale.setScalar(1);
  group.visible = true;
  // En los estallidos grandes cada nube brilla menos: juntas ya llenan la vista de luz.
  const glow = magicGlow(burst.element) * Math.min(1, 0.6 / size);
  for (const puff of burst.puffs) {
    setUniform(puff.mesh.material, 'uGlow', glow);
    puff.mesh.scale.setScalar(0.001);
    puff.mesh.visible = false;
  }
  setUniform(burst.flash.material, 'uGlow', glow);
  burst.flash.scale.setScalar(size);
  burst.flash.visible = true;
  burst.pool.scale.setScalar(size * 9);
  burst.pool.material.opacity = 1;
  if (burst.halo) {
    // Grande en los estallidos chicos; en los enormes (meteoro) no pasa de 6 m, que si no
    // lava toda la escena de luz.
    const haloSize = Math.min(size * 7, 6);
    burst.halo.userData.size = haloSize;
    burst.halo.scale.setScalar(haloSize);
    burst.halo.material.opacity = 1;
  }
}

/** Sale rápido y frena: el golpe se siente al principio. */
const easeOut = (t: number) => 1 - (1 - t) ** 3;

/** Avanza el estallido; devuelve falso cuando terminó y hay que quitarlo. */
export function updatePaintedBurst(group: THREE.Object3D, delta: number, time: number): boolean {
  const burst = group.userData.burst as Burst | undefined;
  if (!burst) return false;
  burst.age += delta;
  const { size, age } = burst;
  // El golpe de luz: crece y se apaga en 0,1 s.
  const flashT = Math.min(1, age / 0.1);
  burst.flash.visible = flashT < 1;
  burst.flash.scale.setScalar(size * (0.9 + flashT * 0.7));
  setUniform(burst.flash.material, 'uTime', time);
  setUniform(burst.flash.material, 'uHeat', 1.1);
  setUniform(burst.flash.material, 'uFade', 1 - flashT * 0.6);
  burst.pool.material.opacity = Math.max(0, 1 - age / 0.7) * 1.6;
  if (burst.halo) {
    // Llega a lo más grande en el golpe y se apaga en un tercio de segundo.
    const h = Math.min(1, age / 0.35);
    burst.halo.material.opacity = (1 - h) ** 2 * Math.min(1, 0.6 / size);
    burst.halo.scale.setScalar((burst.halo.userData.size as number) * (0.6 + h * 0.5));
  }
  for (const puff of burst.puffs) {
    const life = puff.smoke ? 0.85 : 0.75;
    const t = Math.min(1, Math.max(0, (age - puff.delay) / life));
    puff.mesh.visible = age >= puff.delay && t < 1;
    if (!puff.mesh.visible) continue;
    const grow = easeOut(Math.min(1, t * (puff.smoke ? 1.4 : 2.2)));
    // Sale hacia afuera y frena, y el calor la sigue subiendo todo el rato.
    puff.mesh.position.set(
      puff.drift.x * size * grow,
      puff.drift.y * size * grow + t * t * size * (puff.smoke ? 1.6 : 1.1),
      puff.drift.z * size * grow,
    );
    puff.mesh.scale.setScalar(
      size * puff.grow * (0.35 + grow * 0.85) * (puff.smoke ? 1 + t * 0.5 : 1),
    );
    puff.mesh.rotation.y = t * 1.5;
    const material = puff.mesh.material;
    setUniform(material, 'uTime', time);
    // El fuego se enfría: blanco amarillo al salir, rojo después y humo al final.
    setUniform(material, 'uHeat', puff.smoke ? 0 : 1 - easeOut(t) * 1.05);
    setUniform(material, 'uFade', puff.smoke ? (1 - t) * 0.55 : 1 - t ** 1.3);
  }
  return age < BURST_SECONDS;
}
