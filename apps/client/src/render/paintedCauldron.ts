import type { Strike } from '@crisol/core';
import * as THREE from 'three';
import { shared } from './dispose';
import type { Particles } from './Particles';
import { brushTexture, setUniform } from './paintedBolt';
import { lightPool } from './paintedGlow';
import { paintedStyle } from './paintedMagic';

/**
 * El Hervidero pintado (tanda 2, ver `paintedMagic.ts`). Mientras avisa, el suelo del círculo se
 * vuelve un pozo de agua que se calienta: empieza azul y quieto, se pone rojo y naranjo, hierve
 * cada vez más fuerte, con burbujas que se inflan y revientan, y suelta vapor. El borde es un
 * anillo de tinta encendido que no deja dudas de hasta dónde llega. Al reventar (el golpe lo
 * pinta `GreatSpellEffects`), el pozo se enfría en costra oscura y se apaga.
 *
 * La vista es la del aviso y sigue después del golpe (`userData.linger`, ver `SpellViews`).
 */

/** Lo que tarda el pozo en enfriarse y apagarse después del golpe. */
const COOL_SECONDS = 1.4;
/** Burbujas que hay a la vez como máximo. */
const BUBBLES = 14;
/** La luz del caldo hirviendo. */
const BOIL_LIGHT = new THREE.Color('#ff6a24');
const STEAM = new THREE.Color('#c9d2d8');
const DROP = new THREE.Color('#ff8a3a').multiplyScalar(1.4);

function smoothstep(edge0: number, edge1: number, v: number): number {
  const t = Math.min(1, Math.max(0, (v - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Los tonos del caldo: el agua fría, del fondo a la espuma, y el agua hirviendo, del rojo oscuro
 * al amarillo. `uHeat` pasa de uno a otro.
 */
const TONES = /* glsl */ `
  uniform float uHeat;
  vec3 tones( float v ) {
    vec3 c0 = mix( vec3( 0.02, 0.06, 0.08 ), vec3( 0.16, 0.02, 0.01 ), uHeat );
    vec3 c1 = mix( vec3( 0.04, 0.16, 0.2 ), vec3( 0.34, 0.05, 0.02 ), uHeat );
    vec3 c2 = mix( vec3( 0.12, 0.36, 0.42 ), vec3( 0.66, 0.18, 0.03 ), uHeat );
    vec3 c3 = mix( vec3( 0.45, 0.7, 0.72 ), vec3( 1.1, 0.6, 0.2 ), uHeat );
    vec3 c = mix( c0, c1, smoothstep( 0.18, 0.32, v ) );
    c = mix( c, c2, smoothstep( 0.45, 0.6, v ) );
    c = mix( c, c3, smoothstep( 0.74, 0.86, v ) );
    return c;
  }
`;

const poolGeometry = shared(new THREE.PlaneGeometry(2.4, 2.4).rotateX(-Math.PI / 2));

/**
 * El pozo: caldo pintado que se arremolina y hierve, con anillos de burbujas que suben, una
 * costra en el borde y el anillo de tinta del aviso. Después del golpe, `uCool` lo vuelve costra.
 */
function poolMaterial(): THREE.ShaderMaterial {
  const material = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uNoise: { value: null },
        uTime: { value: 0 },
        uHeat: { value: 0 },
        uFill: { value: 0 },
        uCool: { value: 0 },
        uInk: { value: new THREE.Color('#ff7a2a').multiplyScalar(0.55) },
        uCrust: { value: new THREE.Color('#1c0f0c') },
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
      uniform float uTime;
      uniform float uFill;
      uniform float uCool;
      uniform vec3 uInk;
      uniform vec3 uCrust;
      varying vec2 vLocal;
      ${TONES}
      void main() {
        // vLocal en radios del golpe: 1 es el borde del círculo.
        float r = length( vLocal );
        float rough = texture2D( uNoise, vLocal * 0.4 + vec2( 0.3, 0.1 ) ).r;
        float edge = r + ( rough - 0.5 ) * 0.1;
        if ( edge > 1.06 ) discard;
        float speed = 0.04 + uHeat * 0.16;
        // Se arremolina despacio: dos capas del pincel que corren en sentidos distintos.
        float angle = atan( vLocal.y, vLocal.x );
        vec2 swirl = vec2( cos( angle + uTime * speed * 3.0 ), sin( angle + uTime * speed * 3.0 ) ) * r;
        float body = texture2D( uNoise, swirl * 0.45 + 0.5 ).r;
        float fine = texture2D( uNoise, vLocal * 1.1 - vec2( uTime * speed, uTime * speed * 0.7 ) ).r;
        // Anillos de burbuja: el borde de las manchas del pincel, que suben más rápido al hervir.
        float cells = texture2D( uNoise, vLocal * 0.8 + vec2( 0.0, uTime * ( 0.08 + uHeat * 0.35 ) ) ).r;
        float rings = smoothstep( 0.06, 0.0, abs( cells - 0.62 ) ) * smoothstep( 0.15, 0.6, uHeat );
        float v = 0.16 + body * 0.36 + ( fine - 0.5 ) * 0.25 + rings * 0.5 + uHeat * 0.06;
        // Más caliente al centro; el borde se enfría en costra.
        v -= smoothstep( 0.55, 0.98, r ) * 0.2;
        vec3 color = tones( v );
        // Se llena desde el centro al empezar.
        float fill = 1.0 - smoothstep( uFill * 1.1 - 0.12, uFill * 1.1, r + ( rough - 0.5 ) * 0.3 );
        // Después del golpe: costra oscura que se agrieta y se apaga desde el borde.
        float crack = smoothstep( 0.04, 0.0, abs( fine - 0.55 ) );
        vec3 crusted = mix( uCrust, tones( 0.62 ), crack * ( 1.0 - uCool ) );
        color = mix( color, crusted, smoothstep( 0.0, 0.35, uCool ) );
        float alpha = fill * ( 0.95 - smoothstep( 0.4, 1.0, uCool + ( rough - 0.5 ) * 0.4 ) );
        // El anillo del aviso: tinta encendida quebrada por el pincel, siempre visible.
        float ring = smoothstep( 0.9, 0.96, edge ) * ( 1.0 - smoothstep( 1.0, 1.06, edge ) );
        color = mix( color, uInk + tones( 0.9 ) * 0.25 * uHeat, ring );
        alpha = max( alpha, ring * 0.9 * ( 1.0 - uCool ) );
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
  setUniform(material, 'uNoise', brushTexture('agua'));
  return material;
}

/** Media esfera: la burbuja que asoma del caldo. */
const bubbleGeometry = shared(new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2));

/** La burbuja: caldo con el borde claro y un brillo de la luna arriba, a la tinta del pozo. */
function bubbleMaterial(): THREE.ShaderMaterial {
  const material = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      { uNoise: { value: null }, uTime: { value: 0 }, uHeat: { value: 0 } },
    ]),
    vertexShader: /* glsl */ `
      #include <fog_pars_vertex>
      varying vec3 vNormal;
      varying vec3 vView;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 world = modelMatrix * instanceMatrix * vec4( position, 1.0 );
        vNormal = normalize( mat3( modelMatrix ) * mat3( instanceMatrix ) * normal );
        vView = normalize( cameraPosition - world.xyz );
        vec4 mvPosition = viewMatrix * world;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <fog_pars_fragment>
      uniform sampler2D uNoise;
      uniform float uTime;
      varying vec3 vNormal;
      varying vec3 vView;
      varying vec2 vUv;
      ${TONES}
      void main() {
        vec3 n = normalize( vNormal );
        float facing = abs( dot( n, normalize( vView ) ) );
        float swirl = texture2D( uNoise, vUv * vec2( 2.0, 1.0 ) + vec2( uTime * 0.2, 0.0 ) ).r;
        float v = 0.35 + swirl * 0.25 + n.y * 0.15;
        // El borde de la burbuja, fino y claro: la película que está por reventar.
        v += smoothstep( 0.45, 0.2, facing ) * 0.45;
        // Un brillo de la luna arriba.
        v += smoothstep( 0.86, 0.95, n.y ) * smoothstep( 0.4, 0.7, swirl ) * 0.3;
        gl_FragColor = vec4( tones( v ), 1.0 );
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
    fog: true,
  });
  setUniform(material, 'uNoise', brushTexture('agua'));
  return material;
}

interface Bubble {
  readonly at: THREE.Vector2;
  /** Segundos de vida y cuánto vive; negativa mientras espera. */
  age: number;
  life: number;
  size: number;
  born: boolean;
}

interface Cauldron {
  readonly radius: number;
  readonly pool: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  readonly bubbles: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  readonly slots: Bubble[];
  readonly light: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> | null;
  heat: number;
  /** Segundos desde el golpe; negativo mientras avisa. */
  after: number;
  lastTime: number;
  particles: Particles | null;
}

export function createPaintedCauldron(strike: Strike): THREE.Object3D {
  const group = new THREE.Group();
  group.position.set(strike.pos.x, 0, strike.pos.z);
  const radius = strike.radius;
  const pool = new THREE.Mesh(poolGeometry, poolMaterial());
  pool.scale.setScalar(radius);
  pool.position.y = 0.03;
  pool.renderOrder = 1;
  const bubbles = new THREE.InstancedMesh(bubbleGeometry, bubbleMaterial(), BUBBLES);
  bubbles.frustumCulled = false;
  bubbles.count = 0;
  group.add(pool, bubbles);
  const light = paintedStyle.glow
    ? lightPool(BOIL_LIGHT.clone().multiplyScalar(0.5), radius * 3.2)
    : null;
  if (light) group.add(light);
  const slots = Array.from({ length: BUBBLES }, () => ({
    at: new THREE.Vector2(),
    age: -Math.random(),
    life: 1,
    size: 0.3,
    born: false,
  }));
  const cauldron: Cauldron = {
    radius,
    pool,
    bubbles,
    slots,
    light,
    heat: 0,
    after: -1,
    lastTime: -1,
    particles: null,
  };
  group.userData.cauldron = cauldron;
  group.userData.linger = (delta: number, time: number) => {
    cauldron.after = cauldron.after < 0 ? 0 : cauldron.after + delta;
    paint(cauldron, time);
    return cauldron.after < COOL_SECONDS;
  };
  return group;
}

/** La vista pintada del Hervidero, si lo es. */
export function isPaintedCauldron(view: THREE.Object3D): boolean {
  return view.userData.cauldron !== undefined;
}

/** Mientras avisa: el pozo se llena, se calienta y hierve cada vez más fuerte. */
export function updatePaintedCauldron(
  view: THREE.Object3D,
  progress: number,
  time: number,
  particles: Particles,
): void {
  const cauldron = view.userData.cauldron as Cauldron | undefined;
  if (!cauldron) return;
  const delta = cauldron.lastTime < 0 ? 0 : Math.max(0, Math.min(0.1, time - cauldron.lastTime));
  cauldron.lastTime = time;
  cauldron.particles = particles;
  // Se calienta rápido al principio: a la mitad del aviso ya está rojo.
  cauldron.heat = smoothstep(0, 0.6, progress);
  setUniform(cauldron.pool.material, 'uFill', Math.min(1, progress * 8));
  paint(cauldron, time);
  boil(cauldron, view, delta, progress);
}

function paint(cauldron: Cauldron, time: number): void {
  const cool = cauldron.after < 0 ? 0 : cauldron.after / COOL_SECONDS;
  const pool = cauldron.pool.material;
  setUniform(pool, 'uTime', time);
  setUniform(pool, 'uHeat', cauldron.heat);
  setUniform(pool, 'uCool', cool);
  setUniform(cauldron.bubbles.material, 'uTime', time);
  setUniform(cauldron.bubbles.material, 'uHeat', cauldron.heat);
  if (cauldron.light) {
    cauldron.light.material.opacity =
      cauldron.heat * (1 - smoothstep(0, 0.6, cool)) * (0.85 + 0.15 * Math.sin(time * 9));
  }
  // Después del golpe ya no hay burbujas.
  if (cauldron.after >= 0) cauldron.bubbles.count = 0;
}

const bubbleMatrix = new THREE.Matrix4();
const bubbleAt = new THREE.Vector3();
const bubbleScale = new THREE.Vector3();
const bubbleTurn = new THREE.Quaternion();

/** Las burbujas: se inflan, tiemblan y revientan en gotas y vapor; más y más grandes al hervir. */
function boil(cauldron: Cauldron, view: THREE.Object3D, delta: number, progress: number): void {
  const heat = cauldron.heat;
  const active = Math.round(3 + heat * (BUBBLES - 3));
  let count = 0;
  for (const [i, bubble] of cauldron.slots.entries()) {
    if (i >= active) continue;
    bubble.age += delta;
    if (bubble.age < 0) continue;
    if (!bubble.born) {
      bubble.born = true;
      // Nace: en un punto al azar, más grande cuanto más hierve.
      const angle = Math.random() * Math.PI * 2;
      const out = Math.sqrt(Math.random()) * 0.8;
      bubble.at.set(Math.cos(angle) * out, Math.sin(angle) * out);
      bubble.life = 0.5 + Math.random() * 0.6 - heat * 0.2;
      bubble.size =
        (0.12 + Math.random() * 0.12 + heat * 0.18) * Math.min(1.4, cauldron.radius / 3);
    }
    const t = bubble.age / bubble.life;
    if (t >= 1) {
      pop(cauldron, view, bubble);
      bubble.born = false;
      bubble.age = -Math.random() * (0.6 - heat * 0.5);
      continue;
    }
    // Se infla, tiembla un poco y se estira justo antes de reventar.
    const grow = smoothstep(0, 0.7, t);
    const wobble = 1 + Math.sin(bubble.age * 30 + i) * 0.05;
    const size = bubble.size * grow * wobble;
    bubbleScale.set(size, size * (0.75 + smoothstep(0.75, 1, t) * 0.35), size);
    bubbleAt.set(bubble.at.x * cauldron.radius, 0.02, bubble.at.y * cauldron.radius);
    bubbleMatrix.compose(bubbleAt, bubbleTurn, bubbleScale);
    cauldron.bubbles.setMatrixAt(count++, bubbleMatrix);
  }
  cauldron.bubbles.count = count;
  cauldron.bubbles.instanceMatrix.needsUpdate = true;
  // Vapor que sube del pozo, más espeso al final.
  const particles = cauldron.particles;
  if (particles && Math.random() < 0.12 + progress * 0.3) {
    const angle = Math.random() * Math.PI * 2;
    const out = Math.sqrt(Math.random()) * cauldron.radius * 0.85;
    particles.emit({
      x: view.position.x + Math.cos(angle) * out,
      y: 0.3,
      z: view.position.z + Math.sin(angle) * out,
      vy: 1.2 + progress * 1.5,
      color: STEAM.clone().multiplyScalar(0.4 + heat * 0.1),
      life: 1.2,
      size: 1 + Math.random() * 0.6,
      gravity: 0.6,
      shape: 'smoke',
    });
  }
}

/** Una burbuja que revienta: unas gotas del caldo que saltan y una bocanada de vapor. */
function pop(cauldron: Cauldron, view: THREE.Object3D, bubble: Bubble): void {
  const particles = cauldron.particles;
  if (!particles) return;
  const x = view.position.x + bubble.at.x * cauldron.radius;
  const z = view.position.z + bubble.at.y * cauldron.radius;
  const drops = 3 + Math.round(cauldron.heat * 4);
  for (let i = 0; i < drops; i++) {
    const angle = Math.random() * Math.PI * 2;
    const out = 0.6 + Math.random() * 1.4;
    particles.emit({
      x,
      y: bubble.size * 0.5,
      z,
      vx: Math.cos(angle) * out,
      vy: 2.5 + Math.random() * 2.5 * (0.5 + cauldron.heat),
      vz: Math.sin(angle) * out,
      color: cauldron.heat > 0.4 ? DROP : new THREE.Color('#7fb6e8'),
      life: 0.45,
      size: 0.22 + Math.random() * 0.12,
      gravity: -12,
      shape: 'drop',
    });
  }
  particles.emit({
    x,
    y: 0.3,
    z,
    vy: 1.5,
    color: STEAM.clone().multiplyScalar(0.5),
    life: 0.8,
    size: 0.8 + bubble.size * 2,
    gravity: 0.6,
    shape: 'smoke',
  });
}
