import type { Strike, Vec2 } from '@crisol/core';
import * as THREE from 'three';
import { shared } from './dispose';
import type { Particles } from './Particles';
import { brushTexture, coreMaterial, MAGIC_GLOW, RAMP, setUniform } from './paintedBolt';
import type { PaintedFx } from './paintedFx';

/**
 * La Lanza del cielo pintada (piloto de los Grandes, ver `paintedMagic.ts`). Mientras dura el
 * aviso, una nube de tormenta se arma sobre la franja, hierve y se ilumina por dentro, y el
 * suelo se carga de electricidad desde los pies de quien la lanzó. Al caer, rayos gruesos bajan
 * de la nube uno tras otro a lo largo de toda la franja, cada uno con su golpe en el suelo, y la
 * nube se enciende con cada rayo antes de deshacerse.
 *
 * La nube es la vista del aviso y sigue un rato después del golpe (`userData.linger`, ver
 * `SpellViews`); los rayos los pone `spearBolts` al llegar el golpe. Las dos partes usan el mismo
 * reloj (`BOLT_AT` y `BOLT_STAGGER`), así la nube brilla justo donde cae cada rayo.
 */

/** Alto de la panza de la nube, en metros. */
const CLOUD_HEIGHT = 7.2;
/** Dónde cae cada rayo, en fracción de la franja (de quien la lanzó hacia afuera). */
const BOLT_AT = [0.1, 0.32, 0.54, 0.76, 0.95];
/** Cuánto después del anterior cae cada rayo: la lanza corre por la franja. */
const BOLT_STAGGER = 0.045;
/** Lo que dura un rayo grande y cada cuánto cambia de forma (el parpadeo). */
const BOLT_SECONDS = 0.5;
const REJAG_SECONDS = 0.05;
/** Lo que tarda la nube en deshacerse después del golpe. */
const CLOUD_AFTER = 1.5;

/** La luna de la arena (ver `ArenaView`): de arriba, desde la izquierda y adelante. */
const MOON = new THREE.Vector3(-12, 22, 10).normalize();
/** La nube, de la sombra a la luz de la luna, y la luz del rayo dentro de ella. */
const CLOUD_TONES = ['#0d1128', '#222c52', '#46578e', '#8296c8'];
const CLOUD_FLASH = new THREE.Color('#bfe3ff').multiplyScalar(0.95);
/** El aviso en el suelo: tinta de tormenta, sin encandilar (el resplandor queda para el rayo). */
const INK = new THREE.Color('#1b3570');
const CHARGE = new THREE.Color('#5fa6ee');
const EDGE = new THREE.Color('#a8dcff').multiplyScalar(0.75);

/** Un número fijo entre 0 y 1 por semilla. */
function random(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

function smoothstep(edge0: number, edge1: number, v: number): number {
  const t = Math.min(1, Math.max(0, (v - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

// ---------- La nube ----------

const puffGeometry = shared(new THREE.SphereGeometry(1, 18, 12));

/**
 * La nube: bultos que hierven con el pincel de humo, pintados en cuatro tonos con la luz de la
 * luna arriba. Por dentro la enciende el rayo (`uFlash` en `uFlashAt`) y, mientras se carga,
 * parpadea en manchas (`uCharge`). Se arma y se deshace por el borde, en pinceladas.
 */
function cloudMaterial(): THREE.ShaderMaterial {
  const material = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uNoise: { value: null },
        uTime: { value: 0 },
        uFade: { value: 0 },
        uCharge: { value: 0 },
        uFlash: { value: 0 },
        uFlashAt: { value: new THREE.Vector3() },
        uMoon: { value: MOON },
        uFlashColor: { value: CLOUD_FLASH },
        uTone0: { value: new THREE.Color(CLOUD_TONES[0]) },
        uTone1: { value: new THREE.Color(CLOUD_TONES[1]) },
        uTone2: { value: new THREE.Color(CLOUD_TONES[2]) },
        uTone3: { value: new THREE.Color(CLOUD_TONES[3]) },
      },
    ]),
    vertexShader: /* glsl */ `
      #include <fog_pars_vertex>
      uniform sampler2D uNoise;
      uniform float uTime;
      varying vec3 vNormal;
      varying vec3 vWorld;
      varying vec3 vView;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 local = instanceMatrix * vec4( position, 1.0 );
        vec3 worldNormal = normalize( mat3( modelMatrix ) * mat3( instanceMatrix ) * normal );
        vec4 world = modelMatrix * local;
        // Hierve: la superficie se infla en bultos que se mueven despacio.
        float boil = texture2D( uNoise, world.xz * 0.11 + vec2( uTime * 0.05, uTime * 0.08 ) ).r;
        float boil2 = texture2D( uNoise, uv * vec2( 3.0, 2.0 ) + vec2( uTime * 0.12, 0.0 ) ).r;
        world.xyz += worldNormal * ( ( boil - 0.5 ) * 0.9 + ( boil2 - 0.5 ) * 0.5 );
        vNormal = worldNormal;
        vWorld = world.xyz;
        vec4 mvPosition = viewMatrix * world;
        vView = normalize( cameraPosition - world.xyz );
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <fog_pars_fragment>
      uniform sampler2D uNoise;
      uniform float uTime;
      uniform float uFade;
      uniform float uCharge;
      uniform float uFlash;
      uniform vec3 uFlashAt;
      uniform vec3 uMoon;
      uniform vec3 uFlashColor;
      uniform vec3 uTone0;
      uniform vec3 uTone1;
      uniform vec3 uTone2;
      uniform vec3 uTone3;
      varying vec3 vNormal;
      varying vec3 vWorld;
      varying vec3 vView;
      varying vec2 vUv;
      ${RAMP}
      void main() {
        vec3 n = normalize( vNormal );
        float facing = clamp( dot( n, normalize( vView ) ), 0.0, 1.0 );
        float smoke = texture2D( uNoise, vUv * vec2( 3.0, 2.0 ) + vec2( uTime * 0.06, -uTime * 0.04 ) ).r;
        float swirl = texture2D( uNoise, vWorld.xz * 0.07 - vec2( uTime * 0.03, uTime * 0.05 ) ).r;
        // Luz de luna en tres escalones, como el resto de la arena; la panza queda oscura.
        float lambert = dot( n, uMoon );
        float light = smoothstep( -0.2, -0.05, lambert ) * 0.4 + smoothstep( 0.3, 0.45, lambert ) * 0.6;
        float v = 0.12 + light * 0.42 + ( smoke - 0.5 ) * 0.4 + ( swirl - 0.5 ) * 0.25 + n.y * 0.08;
        vec3 color = ramp( v );
        // El rayo enciende la nube por dentro, más fuerte cerca de donde cae y en la panza.
        float near = 1.0 - smoothstep( 1.0, 7.0, distance( vWorld, uFlashAt ) );
        float belly = 0.45 + 0.55 * clamp( -n.y + 0.3, 0.0, 1.0 );
        float lit = uFlash * ( near * belly * smoothstep( 0.35, 0.75, smoke ) * 0.9 + 0.05 );
        // Mientras se carga, parpadea en manchas sueltas.
        float spots = texture2D( uNoise, vWorld.xz * 0.05 + vec2( floor( uTime * 12.0 ) * 0.37, 0.0 ) ).r;
        lit += uCharge * smoothstep( 0.62, 0.8, spots ) * belly * 0.55;
        color = mix( color, uFlashColor, clamp( lit, 0.0, 0.6 ) );
        // Se arma y se deshace por el borde, en pinceladas redondas.
        float soft = texture2D( uNoise, vUv * vec2( 3.0, 2.0 ) + vec2( uTime * 0.06, -uTime * 0.04 ), 2.0 ).r;
        if ( soft * 0.7 + ( 1.0 - facing ) * 0.6 > uFade * 1.25 ) discard;
        gl_FragColor = vec4( color, 1.0 );
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
    fog: true,
  });
  setUniform(material, 'uNoise', brushTexture('humo'));
  return material;
}

interface Puff {
  readonly at: THREE.Vector3;
  readonly size: THREE.Vector3;
  /** Cuándo empieza a crecer, en fracción del aviso: la nube se arma desde quien la lanzó. */
  readonly delay: number;
  readonly spin: number;
}

/** Los bultos de la nube a lo largo de la franja (+z), más altos y gordos hacia el medio. */
function cloudPuffs(length: number, seed: number): Puff[] {
  const puffs: Puff[] = [];
  const count = 22;
  for (let i = 0; i < count; i++) {
    const t = (i + random(seed + i) * 0.6) / count;
    const middle = Math.sin(Math.min(1, t * 1.15) * Math.PI);
    const width = 1.3 + middle * 1.1 + random(seed + i + 7) * 0.7;
    puffs.push({
      at: new THREE.Vector3(
        (random(seed + i + 3) - 0.5) * 3.2,
        CLOUD_HEIGHT + 0.5 + middle * 0.7 + random(seed + i + 5) * 0.6,
        -1 + t * (length + 1.5),
      ),
      size: new THREE.Vector3(width, width * (0.55 + random(seed + i + 9) * 0.2), width * 1.15),
      delay: t * 0.45,
      spin: random(seed + i + 11) * Math.PI * 2,
    });
  }
  // La panza: bultos más chicos y bajos, de donde salen los rayos.
  for (const t of BOLT_AT) {
    puffs.push({
      at: new THREE.Vector3((random(seed + t * 31) - 0.5) * 1.2, CLOUD_HEIGHT - 0.1, t * length),
      size: new THREE.Vector3(1.1, 0.6, 1.3),
      delay: 0.2 + t * 0.4,
      spin: random(seed + t * 17) * Math.PI * 2,
    });
  }
  return puffs;
}

// ---------- El aviso en el suelo ----------

const stripGeometry = shared(
  new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5),
);

/**
 * La franja del aviso: tinta azul de tormenta que se llena desde los pies de quien la lanzó, con
 * el borde de adelante cargado y quebrado como electricidad, y los costados marcados.
 */
function stripMaterial(): THREE.ShaderMaterial {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uNoise: { value: null },
      uTime: { value: 0 },
      uProgress: { value: 0 },
      uLength: { value: 1 },
      uFade: { value: 1 },
      uInk: { value: INK },
      uCharge: { value: CHARGE },
      uEdge: { value: EDGE },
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
      uniform float uProgress;
      uniform float uLength;
      uniform float uFade;
      uniform vec3 uInk;
      uniform vec3 uCharge;
      uniform vec3 uEdge;
      varying vec2 vUv;
      void main() {
        // across: -1 a 1 de lado a lado; along: metros desde quien la lanzó.
        float across = vUv.x * 2.0 - 1.0;
        float along = ( 1.0 - vUv.y ) * uLength;
        float crackle = texture2D( uNoise, vec2( across * 0.6 + floor( uTime * 15.0 ) * 0.31, along * 0.25 ) ).r;
        float brush = texture2D( uNoise, vec2( across * 0.4, along * 0.12 - uTime * 0.6 ) ).r;
        float front = uProgress * uLength + ( crackle - 0.5 ) * 0.9;
        float filled = 1.0 - smoothstep( front - 0.15, front + 0.15, along );
        // Los costados quebrados con el pincel.
        float side = abs( across ) + ( brush - 0.5 ) * 0.18;
        if ( side > 1.0 ) discard;
        float rim = smoothstep( 0.72, 0.9, side );
        float edge = smoothstep( 0.9, 0.0, abs( along - front ) ) * filled;
        vec3 color = mix( uInk, uCharge, rim * 0.8 + ( brush - 0.5 ) * 0.4 );
        color = mix( color, uEdge, edge );
        float alpha = filled * ( 0.28 + rim * 0.45 + ( brush - 0.5 ) * 0.2 + uProgress * 0.12 ) + edge * 0.5;
        // Un borde tenue marca hasta dónde llegará, aunque todavía no se llene.
        alpha = max( alpha, rim * 0.22 );
        gl_FragColor = vec4( color, clamp( alpha, 0.0, 0.85 ) * uFade );
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -8,
  });
  setUniform(material, 'uNoise', brushTexture('rayo'));
  return material;
}

// ---------- Rayos ----------

/** Puntos de un trazo quebrado entre dos puntos. */
function jagged(
  start: THREE.Vector3,
  end: THREE.Vector3,
  segments: number,
  spread: number,
  seed: number,
): THREE.Vector3[] {
  const along = new THREE.Vector3().subVectors(end, start).normalize();
  const side = new THREE.Vector3(0, 1, 0).cross(along);
  if (side.lengthSq() < 0.01) side.set(1, 0, 0);
  side.normalize();
  const other = new THREE.Vector3().crossVectors(along, side);
  const points: THREE.Vector3[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const point = start.clone().lerp(end, t);
    if (i > 0 && i < segments) {
      point.addScaledVector(side, (random(seed + i) - 0.5) * spread * 2);
      point.addScaledVector(other, (random(seed + i + 50) - 0.5) * spread * 2);
    }
    points.push(point);
  }
  return points;
}

/** Un tubo a lo largo de un trazo quebrado, que se afina hacia la punta. */
function boltTube(
  points: readonly THREE.Vector3[],
  radius: number,
  taper: number,
): THREE.BufferGeometry {
  const path = new THREE.CurvePath<THREE.Vector3>();
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (a && b) path.add(new THREE.LineCurve3(a, b));
  }
  const tubular = (points.length - 1) * 2;
  const radial = 6;
  const geometry = new THREE.TubeGeometry(path, tubular, radius, radial, false);
  // Más fino hacia la punta: se encoge cada anillo hacia su centro.
  if (taper > 0) {
    const position = geometry.getAttribute('position') as THREE.BufferAttribute;
    const center = new THREE.Vector3();
    const vertex = new THREE.Vector3();
    for (let ring = 0; ring <= tubular; ring++) {
      const t = ring / tubular;
      path.getPointAt(t, center);
      const keep = 1 - taper * t;
      for (let j = 0; j <= radial; j++) {
        const k = ring * (radial + 1) + j;
        vertex.fromBufferAttribute(position, k).sub(center).multiplyScalar(keep).add(center);
        position.setXYZ(k, vertex.x, vertex.y, vertex.z);
      }
    }
  }
  return geometry;
}

/**
 * La vaina del rayo: un tubo ancho y translúcido alrededor del centro blanco, pintado en los
 * azules de la tormenta y quebrado por el pincel. Da el borde de color sin pasar el umbral del
 * resplandor: el rayo se ve pintado y no una mancha de luz.
 */
function sheathMaterial(): THREE.ShaderMaterial {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uNoise: { value: null },
      uTime: { value: 0 },
      uFade: { value: 1 },
      uDeep: { value: new THREE.Color('#3470d0') },
      uLight: { value: new THREE.Color('#9cd2fa') },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vView;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 mvPosition = modelViewMatrix * vec4( position, 1.0 );
        vNormal = normalize( normalMatrix * normal );
        vView = -mvPosition.xyz;
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uNoise;
      uniform float uTime;
      uniform float uFade;
      uniform vec3 uDeep;
      uniform vec3 uLight;
      varying vec3 vNormal;
      varying vec3 vView;
      varying vec2 vUv;
      void main() {
        float facing = clamp( dot( normalize( vNormal ), normalize( vView ) ), 0.0, 1.0 );
        // El pincel, borroso y a lo largo: manchas suaves y no dientes.
        float brush = texture2D( uNoise, vec2( vUv.x * 1.5 - uTime * 2.0, vUv.y ), 2.0 ).r;
        float body = facing * facing + ( brush - 0.5 ) * 0.35;
        if ( body < 0.12 ) discard;
        vec3 color = mix( uDeep, uLight, smoothstep( 0.35, 0.75, body ) );
        gl_FragColor = vec4( color, smoothstep( 0.12, 0.5, body ) * 0.65 * uFade );
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
  });
  setUniform(material, 'uNoise', brushTexture('rayo'));
  return material;
}

/**
 * Un rayo grande de la nube al suelo: un tronco grueso y quebrado, ramas que se abren hacia los
 * lados y raíces que corren por el suelo donde pega. Pintado con los tonos de la tormenta: el
 * centro casi blanco toma el resplandor y el borde queda azul.
 */
function buildBolt(
  group: THREE.Group,
  material: THREE.ShaderMaterial,
  sheath: THREE.ShaderMaterial,
  top: THREE.Vector3,
  ground: THREE.Vector3,
  width: number,
  seed: number,
): void {
  for (const child of [...group.children]) {
    child.removeFromParent();
    (child as THREE.Mesh).geometry.dispose();
  }
  const trunk = jagged(top, ground, 11, 0.62, seed);
  group.add(new THREE.Mesh(boltTube(trunk, 0.17 * width, 0.35), material));
  group.add(new THREE.Mesh(boltTube(trunk, 0.36 * width, 0.4), sheath));
  // Ramas: salen del tronco hacia un lado y abajo y se pierden en el aire.
  for (let b = 0; b < 4; b++) {
    const from = trunk[2 + b * 2] ?? top;
    const angle = random(seed + b * 3) * Math.PI * 2;
    const reach = 1.2 + random(seed + b * 5) * 1.6;
    const tip = from
      .clone()
      .add(
        new THREE.Vector3(
          Math.cos(angle) * reach,
          -0.8 - random(seed + b) * 1.4,
          Math.sin(angle) * reach,
        ),
      );
    const branch = jagged(from, tip, 5, 0.25, seed + 17 + b);
    group.add(new THREE.Mesh(boltTube(branch, 0.07 * width, 0.8), material));
    group.add(new THREE.Mesh(boltTube(branch, 0.15 * width, 0.8), sheath));
  }
  // Raíces: chispazos que corren por el suelo desde donde pega.
  for (let r = 0; r < 3; r++) {
    const angle = (r / 3) * Math.PI * 2 + random(seed + r * 7) * 1.2;
    const reach = 1 + random(seed + r * 9) * 1.2;
    const tip = ground
      .clone()
      .add(new THREE.Vector3(Math.cos(angle) * reach, 0.05, Math.sin(angle) * reach));
    const root = jagged(ground.clone().setY(0.15), tip, 4, 0.18, seed + 41 + r);
    group.add(new THREE.Mesh(boltTube(root, 0.08 * width, 0.85), material));
  }
}

/** Qué hace cada golpe en el suelo (el estallido, la quemadura, las chispas): lo pone quien llama. */
export type SpearImpact = (at: Vec2, index: number) => void;

/**
 * Los rayos de la Lanza: uno por cada punto de `BOLT_AT`, de la nube al suelo, uno tras otro
 * desde quien la lanzó. `impact` se llama cuando cada rayo toca el suelo.
 */
export function spearBolts(painted: PaintedFx, from: Vec2, to: Vec2, impact: SpearImpact): void {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const length = Math.hypot(dx, dz) || 1;
  // A un costado: la nube no queda justo encima, los rayos bajan un poco inclinados.
  const sideX = -dz / length;
  const sideZ = dx / length;
  const material = coreMaterial('tormenta');
  setUniform(material, 'uBoil', 0);
  setUniform(material, 'uNoise', brushTexture('rayo'));
  const sheath = sheathMaterial();
  const root = new THREE.Group();
  const bolts = BOLT_AT.map((t, i) => {
    const group = new THREE.Group();
    group.visible = false;
    root.add(group);
    const seed = Math.random() * 1000;
    const lean = (random(seed) - 0.5) * 1.6;
    const ground = new THREE.Vector3(from.x + dx * t, 0.05, from.z + dz * t);
    const top = new THREE.Vector3(
      ground.x + sideX * lean + (dx / length) * 0.6,
      CLOUD_HEIGHT,
      ground.z + sideZ * lean + (dz / length) * 0.6,
    );
    return { group, ground, top, seed, start: i * BOLT_STAGGER, struck: false, sinceJag: 1 };
  });
  let clock = 0;
  painted.play(root, (delta, time) => {
    clock += delta;
    let alive = false;
    for (const [i, bolt] of bolts.entries()) {
      const age = clock - bolt.start;
      if (age < 0) {
        alive = true;
        continue;
      }
      const t = age / BOLT_SECONDS;
      if (t >= 1) {
        bolt.group.visible = false;
        continue;
      }
      alive = true;
      if (!bolt.struck) {
        bolt.struck = true;
        impact({ x: bolt.ground.x, z: bolt.ground.z }, i);
      }
      bolt.sinceJag += delta;
      // Parpadea: se apaga un instante y vuelve a caer por otro camino, como un rayo de verdad.
      const blink = t > 0.28 && t < 0.36;
      bolt.group.visible = !blink;
      if (bolt.sinceJag >= REJAG_SECONDS) {
        bolt.sinceJag = 0;
        bolt.seed += 31;
        const width = Math.max(0.25, 1 - t * t) * (t < 0.08 ? 1.3 : 1);
        buildBolt(bolt.group, material, sheath, bolt.top, bolt.ground, width, bolt.seed);
      }
    }
    // El brillo baja a medida que se apagan.
    const newest = Math.max(0, clock - (bolts.length - 1) * BOLT_STAGGER);
    setUniform(material, 'uTime', time);
    setUniform(sheath, 'uTime', time);
    setUniform(material, 'uHeat', 1);
    setUniform(
      material,
      'uGlow',
      MAGIC_GLOW.tormenta * (0.75 - Math.min(1, newest / BOLT_SECONDS) * 0.45),
    );
    return alive;
  });
}

// ---------- La vista del aviso ----------

interface Spear {
  readonly cloud: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  readonly strip: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  readonly puffs: readonly Puff[];
  readonly length: number;
  readonly arcs: THREE.Group;
  readonly arcMaterial: THREE.ShaderMaterial;
  sinceArc: number;
  /** Segundos desde el golpe; negativo mientras dura el aviso. */
  after: number;
  progress: number;
}

const puffMatrix = new THREE.Matrix4();
const puffQuaternion = new THREE.Quaternion();
const puffScale = new THREE.Vector3();
const puffEuler = new THREE.Euler();
const puffAt = new THREE.Vector3();

/** La vista de la Lanza mientras avisa: la nube que se arma y la franja que se carga. */
export function createPaintedSpear(strike: Strike): THREE.Object3D {
  const line = strike.line;
  const length = line?.length ?? 14;
  const group = new THREE.Group();
  group.position.set(strike.pos.x, 0, strike.pos.z);
  if (line) group.rotation.y = Math.atan2(line.dir.x, line.dir.z);
  const strip = new THREE.Mesh(stripGeometry, stripMaterial());
  strip.scale.set(strike.radius * 2, 1, length);
  strip.position.y = 0.04;
  strip.renderOrder = 1;
  setUniform(strip.material, 'uLength', length);
  const puffs = cloudPuffs(length, Math.random() * 100);
  const cloud = new THREE.InstancedMesh(puffGeometry, cloudMaterial(), puffs.length);
  cloud.frustumCulled = false;
  const arcMaterial = coreMaterial('tormenta');
  setUniform(arcMaterial, 'uBoil', 0);
  setUniform(arcMaterial, 'uNoise', brushTexture('rayo'));
  setUniform(arcMaterial, 'uGlow', MAGIC_GLOW.tormenta * 0.7);
  const arcs = new THREE.Group();
  group.add(strip, cloud, arcs);
  const spear: Spear = {
    cloud,
    strip,
    puffs,
    length,
    arcs,
    arcMaterial,
    sinceArc: 1,
    after: -1,
    progress: 0,
  };
  group.userData.spear = spear;
  group.userData.linger = (delta: number, time: number) => {
    spear.after = spear.after < 0 ? 0 : spear.after + delta;
    shapeCloud(spear, time, 1);
    paintAfter(spear, group, time);
    return spear.after < CLOUD_AFTER;
  };
  shapeCloud(spear, 0, 0);
  return group;
}

/** La vista pintada de la Lanza, si lo es. */
export function isPaintedSpear(view: THREE.Object3D): boolean {
  return view.userData.spear !== undefined;
}

/** Mientras avisa: la nube crece y se carga, la franja se llena y saltan chispazos. */
export function updatePaintedSpear(
  view: THREE.Object3D,
  progress: number,
  time: number,
  delta: number,
  particles: Particles,
): void {
  const spear = view.userData.spear as Spear | undefined;
  if (!spear) return;
  spear.progress = progress;
  shapeCloud(spear, time, progress);
  const cloud = spear.cloud.material;
  setUniform(cloud, 'uTime', time);
  setUniform(cloud, 'uFade', Math.min(1, 0.25 + progress * 1.3));
  setUniform(cloud, 'uCharge', smoothstep(0.2, 1, progress));
  const strip = spear.strip.material;
  setUniform(strip, 'uTime', time);
  setUniform(strip, 'uProgress', progress);
  setUniform(spear.arcMaterial, 'uTime', time);
  setUniform(spear.arcMaterial, 'uHeat', 0.9);
  // Chispazos cortos que saltan por la parte ya cargada de la franja.
  spear.sinceArc += delta;
  if (spear.sinceArc >= 0.07) {
    spear.sinceArc = 0;
    groundArcs(spear, progress);
  }
  // Polvo cargado que sube hacia la nube desde la franja.
  view.updateMatrixWorld();
  for (let i = 0; i < 2; i++) {
    const along = Math.random() * spear.length * Math.max(0.1, progress);
    const at = new THREE.Vector3((Math.random() - 0.5) * 1.6, 0.15, along).applyMatrix4(
      view.matrixWorld,
    );
    particles.emit({
      x: at.x,
      y: at.y,
      z: at.z,
      vy: 2.5 + progress * 4,
      color: CHARGE.clone().multiplyScalar(0.9),
      life: 0.45,
      size: 0.3,
      shape: 'spark',
    });
  }
}

/** Arma los bultos de la nube: crecen desde quien la lanzó y giran despacio. */
function shapeCloud(spear: Spear, time: number, progress: number): void {
  const after = Math.max(0, spear.after);
  // Al final se ensancha un poco y sube mientras se deshace.
  const spread = 1 + smoothstep(0.3, CLOUD_AFTER, after) * 0.25;
  spear.puffs.forEach((puff, i) => {
    const grow = smoothstep(puff.delay * 0.6, puff.delay * 0.6 + 0.4, progress);
    const pop = grow * (1 + 0.12 * Math.sin(Math.min(1, grow) * Math.PI));
    puffEuler.set(0, puff.spin + time * 0.25 * (i % 2 ? 1 : -1), 0);
    puffQuaternion.setFromEuler(puffEuler);
    puffScale.copy(puff.size).multiplyScalar(Math.max(0.001, pop * spread));
    puffMatrix.compose(
      puffAt.set(puff.at.x * spread, puff.at.y + after * 0.4, puff.at.z),
      puffQuaternion,
      puffScale,
    );
    spear.cloud.setMatrixAt(i, puffMatrix);
  });
  spear.cloud.instanceMatrix.needsUpdate = true;
}

/** Después del golpe: la nube se enciende con cada rayo y se deshace; la franja se apaga. */
function paintAfter(spear: Spear, view: THREE.Object3D, time: number): void {
  const after = spear.after;
  const cloud = spear.cloud.material;
  setUniform(cloud, 'uTime', time);
  setUniform(cloud, 'uCharge', Math.max(0, 1 - after * 3));
  // La luz del rayo más reciente, que corre por la nube y se apaga entre rayos.
  const index = Math.min(BOLT_AT.length - 1, Math.floor(after / BOLT_STAGGER));
  const since = after - index * BOLT_STAGGER;
  const flicker = after > 0.3 && after < 0.36 ? 0.3 : 1;
  const flash = Math.exp(-since * 6) * (1 - smoothstep(0.35, 0.8, after)) * flicker;
  setUniform(cloud, 'uFlash', flash);
  const t = BOLT_AT[index] ?? 0.5;
  view.updateMatrixWorld();
  (cloud.uniforms.uFlashAt?.value as THREE.Vector3 | undefined)
    ?.set(0, CLOUD_HEIGHT, t * spear.length)
    .applyMatrix4(view.matrixWorld);
  setUniform(cloud, 'uFade', 1 - smoothstep(0.45, CLOUD_AFTER, after));
  setUniform(spear.strip.material, 'uFade', 1 - smoothstep(0, 0.25, after));
  spear.arcs.visible = false;
}

/** Dos o tres chispazos cortos y bajos en la parte ya cargada de la franja. */
function groundArcs(spear: Spear, progress: number): void {
  for (const child of [...spear.arcs.children]) {
    child.removeFromParent();
    (child as THREE.Mesh).geometry.dispose();
  }
  const reach = spear.length * Math.max(0.08, progress);
  const count = 2 + Math.round(progress * 2);
  for (let i = 0; i < count; i++) {
    const z = Math.random() * reach;
    const start = new THREE.Vector3((Math.random() - 0.5) * 1.4, 0.1, z);
    const end = new THREE.Vector3(
      (Math.random() - 0.5) * 1.4,
      0.1,
      Math.min(reach, z + 0.6 + Math.random() * 1.2),
    );
    const points = jagged(start, end, 5, 0.22, Math.random() * 1000);
    for (const point of points) point.y = Math.max(0.06, point.y + 0.15);
    spear.arcs.add(new THREE.Mesh(boltTube(points, 0.045, 0.6), spear.arcMaterial));
  }
}
