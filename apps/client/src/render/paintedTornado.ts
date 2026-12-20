import type { Sweeper } from '@crisol/core';
import * as THREE from 'three';
import { shared } from './dispose';
import type { Particles } from './Particles';
import { brushTexture, RAMP, setUniform } from './paintedBolt';
import {
  addStroke,
  boltCoreMaterial,
  boltSheathMaterial,
  clearBolt,
  jaggedPath,
} from './paintedLightning';

/**
 * El Huracán pintado (tanda 2, ver `paintedMagic.ts`): un embudo de viento y agua con volumen,
 * angosto abajo y abierto arriba, que se tuerce como una serpiente al avanzar. Dos capas de
 * trazos giran a distinto ritmo (la de afuera, más rala y rápida); adentro saltan rayos
 * cortos; al pie, el suelo levanta un remolino de polvo, agua y hojas. Al terminar, el embudo
 * se deshace hacia arriba.
 *
 * La vista es la del conjuro y sigue un rato después (`userData.linger`, ver `SpellViews`).
 */

/** Alto del embudo y lo que tarda en deshacerse. */
const HEIGHT = 4.3;
const FADE_SECONDS = 0.7;
/** Cada cuánto salta un rayo adentro y lo que dura. */
const ARC_EVERY = 0.45;
const ARC_SECONDS = 0.12;

const STORM_TONES = ['#141d33', '#33496f', '#7391bb', '#cfe2f6'];
const DUST = new THREE.Color('#6f6352');
const LEAF = new THREE.Color('#5f7a3a');
const SPRAY = new THREE.Color('#bfe0ff').multiplyScalar(0.9);

/** El embudo, de radio 1 abajo a 1,4 (en radios del Huracán) arriba y de alto `HEIGHT`. */
const funnelGeometry = shared(
  new THREE.LatheGeometry(
    [
      [0.18, 0],
      [0.26, 0.3],
      [0.38, 0.8],
      [0.55, 1.4],
      [0.8, 2.1],
      [1.08, 2.85],
      [1.38, 3.55],
      [1.56, 4.0],
      [1.62, HEIGHT],
    ].map(([r, y]) => new THREE.Vector2(r, y)),
    40,
  ),
);

/**
 * El viento del embudo (o el agua, con otros `tones`): trazos del pincel de humo torcidos en espiral que giran y suben. La
 * forma se mece (`uSway`) para que el embudo se tuerza como una serpiente.
 */
export function funnelMaterial(
  density: number,
  spin: number,
  opacity: number,
  tones: readonly string[] = STORM_TONES,
  height = HEIGHT,
): THREE.ShaderMaterial {
  const material = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uNoise: { value: null },
        uTime: { value: 0 },
        uSpin: { value: spin },
        uDensity: { value: density },
        uOpacity: { value: opacity },
        uFade: { value: 1 },
        uFlash: { value: 0 },
        uTone0: { value: new THREE.Color(tones[0]) },
        uTone1: { value: new THREE.Color(tones[1]) },
        uTone2: { value: new THREE.Color(tones[2]) },
        uTone3: { value: new THREE.Color(tones[3]) },
      },
    ]),
    vertexShader: /* glsl */ `
      #include <fog_pars_vertex>
      uniform float uTime;
      uniform float uFade;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        vUv = uv;
        vec3 p = position;
        float h = p.y / ${height.toFixed(2)};
        // Se mece: la punta de arriba se corre más que el pie, como una serpiente.
        p.x += sin( p.y * 1.1 - uTime * 2.6 ) * 0.35 * h;
        p.z += cos( p.y * 0.9 - uTime * 2.1 ) * 0.3 * h;
        // Al deshacerse, se abre y sube.
        p.xz *= 1.0 + ( 1.0 - uFade ) * 0.6 * h;
        p.y += ( 1.0 - uFade ) * 1.2;
        vec4 world = modelMatrix * vec4( p, 1.0 );
        vNormal = normalize( mat3( modelMatrix ) * normal );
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
      uniform float uSpin;
      uniform float uDensity;
      uniform float uOpacity;
      uniform float uFade;
      uniform float uFlash;
      uniform vec3 uTone0;
      uniform vec3 uTone1;
      uniform vec3 uTone2;
      uniform vec3 uTone3;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vView;
      ${RAMP}
      void main() {
        // Alrededor (u) torcido con la altura (v): los trazos suben en espiral mientras giran.
        float twist = vUv.x * 3.0 + vUv.y * 2.2 - uTime * uSpin;
        float a = texture2D( uNoise, vec2( twist, vUv.y * 1.4 - uTime * 0.5 ) ).r;
        float b = texture2D( uNoise, vec2( twist * 1.7 + 0.37, vUv.y * 2.6 - uTime * 0.8 ) ).r;
        float streak = a * 0.6 + b * 0.4;
        // Fino abajo y deshilachado arriba; se deshace de arriba hacia abajo al final.
        float ends = smoothstep( 0.0, 0.08, vUv.y ) * ( 1.0 - smoothstep( 0.8, 1.0, vUv.y ) );
        float body = ( streak + uDensity ) * ends - ( 1.0 - uFade ) * ( 0.3 + vUv.y * 0.5 );
        if ( body < 0.42 ) discard;
        float facing = abs( dot( normalize( vNormal ), normalize( vView ) ) );
        float v = 0.12 + streak * 0.45 + ( 1.0 - facing ) * 0.2 + vUv.y * 0.08;
        vec3 color = ramp( v );
        // Un rayo adentro lo enciende un instante.
        color += uTone3 * uFlash * smoothstep( 0.5, 0.75, streak ) * 0.5;
        float alpha = smoothstep( 0.42, 0.72, body ) * uOpacity;
        gl_FragColor = vec4( color, alpha );
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
    fog: true,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  setUniform(material, 'uNoise', brushTexture('humo'));
  return material;
}

const dustGeometry = shared(new THREE.PlaneGeometry(2.4, 2.4).rotateX(-Math.PI / 2));

/** El remolino del pie: polvo y agua que giran en espiral por el suelo. */
function dustMaterial(): THREE.ShaderMaterial {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uNoise: { value: null },
      uTime: { value: 0 },
      uFade: { value: 1 },
      uDust: { value: new THREE.Color('#3a3630') },
      uWet: { value: new THREE.Color('#2c4a78') },
    },
    vertexShader: /* glsl */ `
      varying vec2 vLocal;
      void main() {
        vLocal = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uNoise;
      uniform float uTime;
      uniform float uFade;
      uniform vec3 uDust;
      uniform vec3 uWet;
      varying vec2 vLocal;
      void main() {
        float r = length( vLocal );
        float angle = atan( vLocal.y, vLocal.x ) / 6.2832;
        // Brazos en espiral que giran hacia adentro.
        float spiral = texture2D( uNoise, vec2( angle * 3.0 + r * 1.4 - uTime * 1.6, r * 0.6 ) ).r;
        float arms = smoothstep( 0.5, 0.7, spiral ) * ( 1.0 - smoothstep( 0.6, 1.15, r ) ) * smoothstep( 0.1, 0.3, r );
        if ( arms < 0.02 ) discard;
        vec3 color = mix( uDust, uWet, smoothstep( 0.4, 0.8, spiral ) );
        gl_FragColor = vec4( color, arms * 0.55 * uFade );
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
  });
  setUniform(material, 'uNoise', brushTexture('humo'));
  return material;
}

interface Tornado {
  readonly radius: number;
  readonly layers: readonly THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>[];
  readonly dust: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  readonly arcs: THREE.Group;
  readonly arcMaterial: THREE.ShaderMaterial;
  readonly arcSheath: THREE.ShaderMaterial;
  /** Segundos desde el último rayo y la luz que dejó. */
  sinceArc: number;
  flash: number;
  /** De 0 a 1 al nacer. */
  grow: number;
  /** Segundos desde que terminó; negativo mientras avanza. */
  after: number;
  particles: Particles | null;
}

export function createPaintedTornado(sweeper: Sweeper): THREE.Object3D {
  const group = new THREE.Group();
  const radius = sweeper.radius;
  const width = radius / 1.4;
  // Adentro, denso y lento; afuera, ralo, más ancho y rápido.
  const inner = new THREE.Mesh(funnelGeometry, funnelMaterial(0.2, 1.4, 0.95));
  inner.scale.set(width, 1, width);
  const outer = new THREE.Mesh(funnelGeometry, funnelMaterial(-0.02, 2.2, 0.7));
  outer.scale.set(width * 1.2, 1.04, width * 1.2);
  outer.renderOrder = 1;
  const dust = new THREE.Mesh(dustGeometry, dustMaterial());
  dust.scale.setScalar(radius * 1.25);
  dust.position.y = 0.04;
  const arcs = new THREE.Group();
  group.add(dust, inner, outer, arcs);
  const tornado: Tornado = {
    radius,
    layers: [inner, outer],
    dust,
    arcs,
    arcMaterial: boltCoreMaterial(),
    arcSheath: boltSheathMaterial(),
    sinceArc: 0,
    flash: 0,
    grow: 0,
    after: -1,
    particles: null,
  };
  group.userData.tornado = tornado;
  group.userData.linger = (delta: number, time: number) => {
    tornado.after = tornado.after < 0 ? 0 : tornado.after + delta;
    paint(tornado, time, delta);
    return tornado.after < FADE_SECONDS;
  };
  paint(tornado, 0, 0);
  return group;
}

/** La vista pintada del Huracán, si lo es. */
export function isPaintedTornado(view: THREE.Object3D): boolean {
  return view.userData.tornado !== undefined;
}

export function updatePaintedTornado(
  view: THREE.Object3D,
  time: number,
  delta: number,
  particles: Particles,
): void {
  const tornado = view.userData.tornado as Tornado | undefined;
  if (!tornado) return;
  tornado.particles = particles;
  tornado.grow = Math.min(1, tornado.grow + delta / 0.25);
  paint(tornado, time, delta);
  swirl(tornado, view, time);
}

function paint(tornado: Tornado, time: number, delta: number): void {
  const fade = tornado.after < 0 ? 1 : 1 - tornado.after / FADE_SECONDS;
  // Nace desde el suelo: crece de alto y de ancho.
  const grow = tornado.grow * (2 - tornado.grow);
  for (const layer of tornado.layers) {
    layer.scale.y = Math.max(0.01, grow) * (layer === tornado.layers[1] ? 1.04 : 1);
    setUniform(layer.material, 'uTime', time);
    setUniform(layer.material, 'uFade', fade);
    setUniform(layer.material, 'uFlash', tornado.flash);
  }
  setUniform(tornado.dust.material, 'uTime', time);
  setUniform(tornado.dust.material, 'uFade', fade * grow);
  // Rayos cortos adentro del embudo, que se encienden y se apagan.
  tornado.sinceArc += delta;
  tornado.flash *= Math.exp(-delta * 14);
  if (tornado.after < 0 && tornado.sinceArc >= ARC_EVERY * (0.6 + Math.random() * 0.8)) {
    tornado.sinceArc = 0;
    tornado.flash = 1;
    arc(tornado);
  }
  tornado.arcs.visible = tornado.sinceArc < ARC_SECONDS;
  setUniform(tornado.arcMaterial, 'uTime', time);
  setUniform(tornado.arcSheath, 'uTime', time);
}

/** Un rayo corto que salta adentro del embudo, de arriba hacia el medio. */
function arc(tornado: Tornado): void {
  clearBolt(tornado.arcs);
  const angle = Math.random() * Math.PI * 2;
  const top = new THREE.Vector3(Math.cos(angle) * 0.7, HEIGHT * 0.8, Math.sin(angle) * 0.7);
  const end = new THREE.Vector3(
    Math.cos(angle + 2.4) * 0.4,
    HEIGHT * (0.25 + Math.random() * 0.2),
    Math.sin(angle + 2.4) * 0.4,
  );
  const points = jaggedPath(top, end, 6, 0.35, Math.random() * 1000);
  addStroke(tornado.arcs, points, 0.05, 0.6, tornado.arcMaterial, tornado.arcSheath, 2.4);
}

/** Polvo, hojas y gotas que el embudo levanta y hace girar. */
function swirl(tornado: Tornado, view: THREE.Object3D, time: number): void {
  const particles = tornado.particles;
  if (!particles) return;
  const { x, z } = view.position;
  const r = tornado.radius;
  for (let i = 0; i < 3; i++) {
    const around = Math.random() * Math.PI * 2;
    const out = r * (0.7 + Math.random() * 0.5);
    const kind = Math.random();
    particles.emit({
      x: x + Math.cos(around) * out,
      y: 0.2 + Math.random() * 0.4,
      z: z + Math.sin(around) * out,
      vx: -Math.sin(around) * 5 - Math.cos(around) * 1.2,
      vy: 2.5 + Math.random() * 3,
      vz: Math.cos(around) * 5 - Math.sin(around) * 1.2,
      color: kind < 0.45 ? DUST : kind < 0.75 ? SPRAY : LEAF,
      life: 0.6 + Math.random() * 0.3,
      size: kind < 0.45 ? 0.8 : 0.35,
      gravity: kind < 0.45 ? 0.5 : -2,
      shape: kind < 0.45 ? 'smoke' : kind < 0.75 ? 'drop' : 'leaf',
    });
  }
  // Gotas que salen despedidas de arriba del embudo.
  if (Math.random() < 0.5) {
    const angle = time * 6 + Math.random();
    particles.emit({
      x: x + Math.cos(angle) * r * 1.4,
      y: HEIGHT * (0.6 + Math.random() * 0.3),
      z: z + Math.sin(angle) * r * 1.4,
      vx: -Math.sin(angle) * 4 + Math.cos(angle) * 2,
      vy: 0.5,
      vz: Math.cos(angle) * 4 + Math.sin(angle) * 2,
      color: SPRAY,
      life: 0.6,
      size: 0.3,
      gravity: -9,
      shape: 'drop',
    });
  }
}
