import type { ElementId } from '@crisol/core';
import * as THREE from 'three';
import { shared } from './dispose';

/**
 * Proyectil pintado en 3D (prueba, ver `paintedMagic.ts`): en vez de un sprite que viaja, un
 * cuerpo con volumen que hierve, una cola de lenguas que se mecen detrás y, al chocar, un
 * estallido que se deshace en pinceladas. Todo pintado con degradados suaves y un pincel que
 * corre por la superficie, como las texturas del kit de la arena.
 *
 * Por ahora solo el fuego (Brasa); los tonos de los demás elementos ya están para probarlos.
 */

/** Los tonos de cada elemento, de la sombra al centro: borde, cuerpo, luz y centro. */
const BOLT_TONES: Readonly<Record<ElementId, readonly [string, string, string, string]>> = {
  brasa: ['#5a1206', '#d8401a', '#ff9a3c', '#ffe9a8'],
  tormenta: ['#1b3570', '#4f8fd8', '#a9dcff', '#f4fbff'],
  marea: ['#08245e', '#1f5fd0', '#5fb4ff', '#c8f0ff'],
  raiz: ['#173f16', '#3f9a3a', '#8fdc6a', '#eaffc4'],
  umbra: ['#14062a', '#5a2a9a', '#a46cf0', '#ecd8ff'],
};

const NOISE_SIZE = 128;
let noiseTexture: THREE.DataTexture | null = null;

/**
 * Un ruido suave que se repite sin costuras: el "pincel" que corre por la magia. Se arma una
 * vez en el celular (128 × 128, 16 kB) en vez de bajar otra imagen.
 */
function brushNoise(): THREE.DataTexture {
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
const RAMP = /* glsl */ `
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
    // El centro pasa apenas del blanco: el resplandor toma solo ese punto.
    uTone3: { value: new THREE.Color(d).multiplyScalar(1.35) },
  };
}

/** El cuerpo: una esfera que hierve, con el pincel corriendo hacia atrás. */
function coreMaterial(element: ElementId): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      { uNoise: { value: null }, uTime: { value: 0 }, uFade: { value: 1 } },
      toneUniforms(element),
    ]),
    vertexShader: /* glsl */ `
      #include <fog_pars_vertex>
      uniform sampler2D uNoise;
      uniform float uTime;
      varying vec3 vNormal;
      varying vec3 vView;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        // Hierve: la superficie sube y baja con el pincel que corre.
        float boil = texture2D( uNoise, uv * vec2( 2.0, 1.0 ) + vec2( uTime * 0.35, -uTime * 0.9 ) ).r;
        vec3 displaced = position + normal * ( boil - 0.5 ) * 0.35;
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
      uniform vec3 uTone0;
      uniform vec3 uTone1;
      uniform vec3 uTone2;
      uniform vec3 uTone3;
      varying vec3 vNormal;
      varying vec3 vView;
      varying vec2 vUv;
      ${RAMP}
      void main() {
        float facing = clamp( dot( normalize( vNormal ), normalize( vView ) ), 0.0, 1.0 );
        // Dos pinceladas que corren a distinta velocidad, estiradas como lenguas.
        float a = texture2D( uNoise, vUv * vec2( 3.0, 1.2 ) + vec2( uTime * 0.25, -uTime * 1.4 ) ).r;
        float b = texture2D( uNoise, vUv * vec2( 5.0, 2.0 ) - vec2( uTime * 0.4, uTime * 2.1 ) ).r;
        float v = facing * 0.85 + ( a - 0.5 ) * 0.55 + ( b - 0.5 ) * 0.3;
        // Se deshace en pinceladas al apagarse (en el estallido).
        if ( a + b * 0.5 > uFade * 1.6 ) discard;
        gl_FragColor = vec4( ramp( v ), 1.0 );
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
      varying vec2 vUv;
      varying float vAlong;
      ${RAMP}
      void main() {
        float n = texture2D( uNoise, vec2( vUv.x * 2.0 + uPhase, vAlong * 1.5 - uTime * 2.6 ) ).r;
        // Se come de la punta hacia el cuerpo: el borde de la pincelada, limpio.
        float edge = vAlong * 1.05 + ( n - 0.5 ) * 0.6;
        if ( edge > 0.78 ) discard;
        float v = ( 1.0 - vAlong ) * 0.95 + ( n - 0.5 ) * 0.4 - 0.08;
        gl_FragColor = vec4( ramp( v ), 1.0 );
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
function setUniform(material: THREE.ShaderMaterial, name: string, value: unknown): void {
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

interface BoltParts {
  readonly core: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  readonly tongues: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>[];
  readonly materials: THREE.ShaderMaterial[];
}

/**
 * Arma el proyectil pintado de un elemento con radio `size`. Va dentro del grupo del
 * proyectil, que ya se gira hacia donde vuela (+z hacia adelante).
 */
export function createPaintedBolt(element: ElementId, size: number): THREE.Group {
  const group = new THREE.Group();
  const noise = brushNoise();
  const core = new THREE.Mesh(coreGeometry, coreMaterial(element));
  setUniform(core.material, 'uNoise', noise);
  core.scale.setScalar(size * 0.85);
  group.add(core);
  const tongues: BoltParts['tongues'] = [];
  // Una lengua grande al centro y tres más finas alrededor, cada una a su ritmo.
  const layout = [
    { length: 4.6, width: 0.95, x: 0, y: 0.05, phase: 0 },
    { length: 3.2, width: 0.6, x: 0.4, y: 0.3, phase: 1.7 },
    { length: 2.8, width: 0.55, x: -0.4, y: 0.2, phase: 3.4 },
    { length: 2.4, width: 0.5, x: 0.05, y: -0.35, phase: 5.1 },
  ];
  for (const t of layout) {
    const material = tongueMaterial(element);
    setUniform(material, 'uNoise', noise);
    setUniform(material, 'uPhase', t.phase);
    const tongue = new THREE.Mesh(tongueGeometry, material);
    // El cono apunta hacia atrás (-z) desde el cuerpo.
    tongue.rotation.x = Math.PI / 2;
    tongue.scale.set(size * t.width, size * t.length, size * t.width);
    tongue.position.set(size * t.x, size * t.y, -size * (t.length * 0.5 - 0.6));
    group.add(tongue);
    tongues.push(tongue);
  }
  const parts: BoltParts = {
    core,
    tongues,
    materials: [core.material, ...tongues.map((t) => t.material)],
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
}

/**
 * El estallido al chocar: el cuerpo se agranda y se deshace en pinceladas, y unas lenguas
 * salen hacia arriba y a los lados. Dura `BURST_SECONDS`.
 */
export const BURST_SECONDS = 0.5;

export function createPaintedBurst(element: ElementId, size: number): THREE.Group {
  const group = new THREE.Group();
  const noise = brushNoise();
  const core = new THREE.Mesh(coreGeometry, coreMaterial(element));
  setUniform(core.material, 'uNoise', noise);
  group.add(core);
  const flames: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>[] = [];
  for (let i = 0; i < 6; i++) {
    const material = tongueMaterial(element);
    setUniform(material, 'uNoise', noise);
    setUniform(material, 'uPhase', i * 1.3);
    const flame = new THREE.Mesh(tongueGeometry, material);
    const angle = (i / 6) * Math.PI * 2;
    // Base en el centro, punta hacia afuera y arriba.
    flame.userData.dir = new THREE.Vector3(Math.cos(angle), 0.9, Math.sin(angle)).normalize();
    flames.push(flame);
    group.add(flame);
  }
  group.userData.burst = { core, flames, size, age: 0 };
  return group;
}

/** Avanza el estallido; devuelve falso cuando terminó y hay que quitarlo. */
export function updatePaintedBurst(group: THREE.Object3D, delta: number, time: number): boolean {
  const burst = group.userData.burst as
    | {
        core: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
        flames: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>[];
        size: number;
        age: number;
      }
    | undefined;
  if (!burst) return false;
  burst.age += delta;
  const t = Math.min(1, burst.age / BURST_SECONDS);
  // Sale rápido y frena: el golpe se siente al principio.
  const grow = 1 - (1 - t) ** 3;
  const size = burst.size;
  burst.core.scale.setScalar(size * (0.9 + grow * 1.3));
  setUniform(burst.core.material, 'uTime', time);
  setUniform(burst.core.material, 'uFade', (1 - t) ** 1.6);
  const up = new THREE.Vector3(0, 1, 0);
  for (const flame of burst.flames) {
    const dir = flame.userData.dir as THREE.Vector3;
    const length = size * (1 + grow * 3.2) * (1 - t * 0.6);
    flame.quaternion.setFromUnitVectors(up, dir.clone().negate());
    flame.scale.set(size * 1.1 * (1 - t * 0.7), length, size * 1.1 * (1 - t * 0.7));
    flame.position.copy(dir).multiplyScalar(length * 0.5 + size * grow);
    setUniform(flame.material, 'uTime', time);
  }
  return t < 1;
}
