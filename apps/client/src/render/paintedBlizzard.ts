import type { Zone } from '@crisol/core';
import * as THREE from 'three';
import { shared } from './dispose';
import type { Particles } from './Particles';
import { brushTexture, setUniform } from './paintedBolt';
import { ICE_LIGHT, lightPool } from './paintedGlow';
import { crystalClusterGeometry, paintedSolidMaterial, paintedStyle } from './paintedMagic';

/**
 * La Ventisca pintada (ver `paintedMagic.ts`): un remolino de nieve en vez de un anillo de luz.
 * El suelo se escarcha en manchas desde el centro; cuatro trazos de viento cargados de nieve
 * giran en espiral alrededor; brotan cristales de hielo en el borde y la nieve vuela en círculo.
 * Todo mate y bajo el umbral del resplandor: es frío, no luz.
 */

/** Cuántos trazos de viento y cristales lleva el remolino. */
const GUSTS = 5;
const CRYSTALS = 7;
/** Lo que tarda en escarcharse el suelo y en crecer los cristales. */
const GROW_SECONDS = 0.45;

const SNOW = new THREE.Color('#dcecfa').multiplyScalar(0.85);
const SNOW_SHADE = new THREE.Color('#8fb4dc');
const FROST_LIGHT = new THREE.Color('#a9c8e8').multiplyScalar(0.75);
const FROST_DEEP = new THREE.Color('#3f6ea8');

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
 * Un trazo de viento: una cinta en espiral que da algo más de media vuelta, subiendo y cerrándose
 * hacia el centro. `uv.x` corre a lo largo y `uv.y` a lo ancho. A lo ancho del remolino, en
 * radios (se estira con el radio); a lo alto, en metros.
 */
function gustGeometry(index: number): THREE.BufferGeometry {
  const steps = 48;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const span = Math.PI * (1.1 + hash(index) * 0.5);
  const rise = 0.6 + hash(index + 3) * 0.9;
  const base = 0.2 + hash(index + 5) * 0.5;
  const width = 0.45 + hash(index + 7) * 0.3;
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const angle = u * span;
    const radius = 0.95 - u * 0.3;
    // La cinta va inclinada (se lee desde la cámara de arriba) y se acuesta hacia la punta.
    const tilt = 0.4 + u * 0.5;
    for (const side of [-0.5, 0.5]) {
      const r = radius + side * width * tilt * 0.3;
      positions.push(
        Math.cos(angle) * r,
        base + u * rise + side * width * (1.1 - tilt * 0.7),
        Math.sin(angle) * r,
      );
      uvs.push(u, side + 0.5);
    }
    if (i < steps) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  return geometry;
}
const gustGeometries = Array.from({ length: GUSTS }, (_, i) => shared(gustGeometry(i)));

/** El viento con nieve: trazos claros y rotos que corren a lo largo de la cinta. */
function gustMaterial(): THREE.ShaderMaterial {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uNoise: { value: null },
      uTime: { value: 0 },
      uFade: { value: 0 },
      uSeed: { value: 0 },
      uSnow: { value: SNOW },
      uShade: { value: SNOW_SHADE },
      uMagic: { value: paintedStyle.glow ? 1 : 0 },
      uGlowColor: { value: ICE_LIGHT.clone().multiplyScalar(1.5) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uNoise;
      uniform float uTime;
      uniform float uFade;
      uniform float uSeed;
      uniform vec3 uSnow;
      uniform vec3 uShade;
      uniform float uMagic;
      uniform vec3 uGlowColor;
      varying vec2 vUv;
      void main() {
        // Pinceladas estiradas que corren hacia la punta del trazo.
        float streak = texture2D( uNoise, vec2( vUv.x * 2.2 - uTime * 1.4 + uSeed, vUv.y * 0.6 + uSeed ) ).r;
        float fine = texture2D( uNoise, vec2( vUv.x * 5.0 - uTime * 2.2 + uSeed, vUv.y * 1.5 ) ).r;
        // Afinado en las puntas y en los bordes, como un trazo de pincel.
        float across = 1.0 - abs( vUv.y * 2.0 - 1.0 );
        float taper = smoothstep( 0.0, 0.2, vUv.x ) * ( 1.0 - smoothstep( 0.6, 1.0, vUv.x ) );
        float body = streak * 0.75 + fine * 0.35 + across * 0.35 - ( 1.0 - taper ) * 0.9;
        float a = smoothstep( 0.58, 0.76, body ) * uFade;
        if ( a < 0.02 ) discard;
        vec3 color = mix( uShade, uSnow, smoothstep( 0.75, 0.95, body ) );
        // Con luz: el corazón de cada trazo brilla, como viento helado encendido.
        color += uGlowColor * smoothstep( 0.78, 1.0, body ) * uMagic;
        gl_FragColor = vec4( color, a * 0.9 );
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  setUniform(material, 'uNoise', brushTexture('humo'));
  return material;
}

/** La escarcha del suelo: manchas claras con vetas azules, que crecen desde el centro. */
function frostMaterial(): THREE.ShaderMaterial {
  const material = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uNoise: { value: null },
        uGrow: { value: 0 },
        uFade: { value: 1 },
        uTime: { value: 0 },
        uLight: { value: FROST_LIGHT },
        uDeep: { value: FROST_DEEP },
        uMagic: { value: paintedStyle.glow ? 1 : 0 },
        uGlowColor: { value: ICE_LIGHT.clone().multiplyScalar(1.6) },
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
      uniform sampler2D uNoise;
      uniform float uGrow;
      uniform float uFade;
      uniform vec3 uLight;
      uniform vec3 uDeep;
      uniform float uTime;
      uniform float uMagic;
      uniform vec3 uGlowColor;
      varying vec2 vLocal;
      void main() {
        // vLocal en radios del remolino: 1 es el borde.
        float r = length( vLocal );
        float blot = texture2D( uNoise, vLocal * 0.45 + 0.3 ).r;
        float fine = texture2D( uNoise, vLocal * 1.6 ).r;
        float reach = uGrow * 1.05 + ( blot - 0.5 ) * 0.3;
        float inside = 1.0 - smoothstep( reach - 0.12, reach, r );
        // Más escarcha hacia el borde, donde el viento la amontona; el centro, en calma.
        float drift = smoothstep( 0.3, 0.95, r + ( blot - 0.5 ) * 0.5 );
        float frost = smoothstep( 0.45, 0.6, blot * 0.6 + fine * 0.4 + drift * 0.35 ) * inside;
        float vein = smoothstep( 0.72, 0.8, fine ) * inside * ( 1.0 - frost );
        // Con luz: la escarcha titila, como hielo que agarra la luz de la luna.
        float twinkle = texture2D( uNoise, vLocal * 3.1 + vec2( floor( uTime * 6.0 ) * 0.173, 0.0 ) ).r;
        float glint = smoothstep( 0.78, 0.86, twinkle ) * frost * uMagic;
        float a = ( frost * 0.42 + vein * 0.3 + glint * 0.5 ) * uFade;
        if ( a < 0.01 ) discard;
        vec3 color = mix( uDeep, uLight, frost ) + uGlowColor * glint + uGlowColor * vein * 0.25 * uMagic;
        gl_FragColor = vec4( color, a );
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
  setUniform(material, 'uNoise', brushTexture('humo'));
  return material;
}

const frostGeometry = shared(new THREE.PlaneGeometry(2.2, 2.2).rotateX(-Math.PI / 2));

interface Blizzard {
  readonly radius: number;
  readonly frost: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  readonly gusts: THREE.Group;
  readonly gustMaterials: THREE.ShaderMaterial[];
  readonly crystals: THREE.Mesh[];
  /** Con luz: el suelo iluminado por el frío. */
  readonly light: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> | null;
}

/** La Ventisca pintada: escarcha, viento en espiral y cristales en el borde. */
export function createPaintedBlizzard(zone: Zone): THREE.Object3D {
  const group = new THREE.Group();
  group.position.set(zone.pos.x, 0, zone.pos.z);
  const radius = zone.radius;
  const frost = new THREE.Mesh(frostGeometry, frostMaterial());
  frost.scale.setScalar(radius);
  frost.position.y = 0.03;
  frost.renderOrder = 1;
  const gusts = new THREE.Group();
  gusts.scale.set(radius, 1, radius);
  const gustMaterials: THREE.ShaderMaterial[] = [];
  for (let i = 0; i < GUSTS; i++) {
    const material = gustMaterial();
    setUniform(material, 'uSeed', hash(i + 20) * 3);
    gustMaterials.push(material);
    const gust = new THREE.Mesh(gustGeometries[i], material);
    gust.rotation.y = (i / GUSTS) * Math.PI * 2 + hash(i + 9) * 0.6;
    gust.renderOrder = 3;
    gusts.add(gust);
  }
  const ice = paintedSolidMaterial({
    base: '#7fb6dc',
    rim: '#e8f8ff',
    // Con luz, el hielo se ve encendido por dentro.
    glow: paintedStyle.glow ? '#3a86c8' : '#1c3a5a',
    rimStrength: paintedStyle.glow ? 2.4 : 1.1,
    map: brushTexture('agua'),
  });
  const crystals: THREE.Mesh[] = [];
  for (let i = 0; i < CRYSTALS; i++) {
    const crystal = new THREE.Mesh(crystalClusterGeometry(), ice);
    const angle = (i / CRYSTALS) * Math.PI * 2 + hash(i + 31) * 0.7;
    const out = radius * (0.78 + hash(i + 33) * 0.2);
    crystal.position.set(Math.cos(angle) * out, 0, Math.sin(angle) * out);
    // Inclinados hacia afuera, como si el viento los empujara.
    crystal.rotation.set(Math.sin(angle) * 0.4, hash(i + 35) * 6, -Math.cos(angle) * 0.4);
    crystal.userData.size = 0.35 + hash(i + 37) * 0.35;
    crystal.userData.delay = hash(i + 39) * 0.2;
    crystal.scale.setScalar(0.001);
    crystal.castShadow = true;
    crystals.push(crystal);
    group.add(crystal);
  }
  group.add(frost, gusts);
  const light = paintedStyle.glow
    ? lightPool(ICE_LIGHT.clone().multiplyScalar(0.3), radius * 2.8)
    : null;
  if (light) group.add(light);
  const blizzard: Blizzard = { radius, frost, gusts, gustMaterials, crystals, light };
  group.userData.blizzard = blizzard;
  return group;
}

/** La vista pintada de la Ventisca, si lo es. */
export function isPaintedBlizzard(view: THREE.Object3D): boolean {
  return view.userData.blizzard !== undefined;
}

/**
 * Avanza la Ventisca: el viento gira, la escarcha crece y los cristales brotan al empezar, y
 * todo se deshace al terminar. `strength` va de 0 a 1 al entrar y al salir.
 */
export function updatePaintedBlizzard(
  view: THREE.Object3D,
  zone: Zone,
  time: number,
  strength: number,
  particles: Particles,
): void {
  const blizzard = view.userData.blizzard as Blizzard | undefined;
  if (!blizzard) return;
  const age = (zone.durationTicks - zone.ticksLeft) / 30;
  const grow = smoothstep(0, GROW_SECONDS, age);
  const ending = zone.ticksLeft < 15;
  // Gira rápido, como el desvío que hace con los proyectiles.
  blizzard.gusts.rotation.y = -time * 2.6;
  // Al empezar, los trazos se abren desde el centro.
  blizzard.gusts.scale.set(
    blizzard.radius * (0.55 + 0.45 * grow),
    0.7 + 0.3 * grow,
    blizzard.radius * (0.55 + 0.45 * grow),
  );
  for (const material of blizzard.gustMaterials) {
    setUniform(material, 'uTime', time);
    setUniform(material, 'uFade', strength);
  }
  setUniform(blizzard.frost.material, 'uGrow', grow);
  setUniform(blizzard.frost.material, 'uTime', time);
  if (blizzard.light) {
    blizzard.light.material.opacity = grow * strength * (0.85 + 0.15 * Math.sin(time * 7));
  }
  setUniform(blizzard.frost.material, 'uFade', ending ? strength : 1);
  for (const crystal of blizzard.crystals) {
    const local = age - (crystal.userData.delay as number);
    const rise =
      local <= 0
        ? 0
        : Math.min(1, local / 0.14) * (1 + Math.sin(Math.min(1, local / 0.3) * Math.PI) * 0.12);
    crystal.scale.setScalar(Math.max(0.001, (crystal.userData.size as number) * rise * strength));
  }
  // Nieve que vuela en círculo, más por el borde y a varias alturas.
  const { x, z } = view.position;
  const r = blizzard.radius;
  for (let i = 0; i < 4; i++) {
    const angle = Math.random() * Math.PI * 2;
    const d = (0.35 + Math.random() * 0.65) * r;
    const speed = 4 + Math.random() * 3;
    particles.emit({
      x: x + Math.cos(angle) * d,
      y: 0.2 + Math.random() * 2.4,
      z: z + Math.sin(angle) * d,
      // Hacia donde gira el viento, y un poco hacia adentro.
      vx: -Math.sin(angle) * speed - Math.cos(angle) * 0.8,
      vy: -0.4,
      vz: Math.cos(angle) * speed - Math.sin(angle) * 0.8,
      color: (i === 0 ? SNOW_SHADE : SNOW)
        .clone()
        .multiplyScalar(strength * (paintedStyle.glow ? 1.7 : 1)),
      life: 0.5 + Math.random() * 0.3,
      size: 0.16 + Math.random() * 0.14,
      shape: paintedStyle.glow && i === 3 ? 'star' : i % 2 ? 'shard' : 'dot',
    });
  }
}
