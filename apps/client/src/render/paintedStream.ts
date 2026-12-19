import * as THREE from 'three';
import { shared } from './dispose';
import type { Particles } from './Particles';
import { brushTexture, RAMP, setUniform } from './paintedBolt';
import { lightPool, WATER_LIGHT } from './paintedGlow';
import { paintedStyle } from './paintedMagic';
import { FOAM_LIGHT, FOAM_TONES, foamMaterial, WATER_TONES } from './paintedWave';

/**
 * El Chorro pintado (ver `paintedMagic.ts`): un chorro de agua de verdad, con volumen, que sale
 * fino de la mano, se abre y cae un poco con el peso, ondea como una manguera y revienta en
 * espuma y gotas donde termina. Es la misma agua del Maremoto (tonos, pincel y espuma).
 *
 * La forma la arma el sombreador: un tubo recto de largo 1 que el vértice curva, ensancha y hace
 * ondear; así no se rehace nada en el procesador en cada cuadro.
 */

/** Alto de la mano y cuánto cae el agua al final, en metros. */
const HAND_HEIGHT = 1.15;
const DROOP = 0.45;
/** Cuánto tarda en llegar al final al salir. */
const REACH_SECONDS = 0.12;

/** La luna de la arena (ver `ArenaView`). */
const MOON = new THREE.Vector3(-12, 22, 10).normalize();
const SPRAY_MATTE = new THREE.Color('#cfe6ff');
const SPRAY_DEEP_MATTE = new THREE.Color('#6aa6ea');
/** Con luz, las gotas brillan como las de antes. */
const SPRAY_LIT = new THREE.Color('#bfeaff').multiplyScalar(1.7);
const SPRAY_DEEP_LIT = WATER_LIGHT.clone().multiplyScalar(1.5);

/** Un tubo abierto de largo 1 a lo largo de +z, con muchos anillos para poder ondear. */
const jetGeometry = shared(
  new THREE.CylinderGeometry(1, 1, 1, 14, 40, true).rotateX(Math.PI / 2).translate(0, 0, 0.5),
);
const blobGeometry = shared(new THREE.SphereGeometry(1, 12, 9));

function jetMaterial(range: number): THREE.ShaderMaterial {
  const [t0, t1, t2, t3] = WATER_TONES;
  const [f0, f1, f2] = FOAM_TONES;
  const material = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uWater: { value: null },
        uCloud: { value: null },
        uTime: { value: 0 },
        uRange: { value: range },
        uReach: { value: 0 },
        uTail: { value: 0 },
        uHand: { value: HAND_HEIGHT },
        uDroop: { value: DROOP },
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
      uniform float uRange;
      uniform float uHand;
      uniform float uDroop;
      uniform float uTail;
      varying vec3 vWorld;
      varying vec3 vNormalW;
      varying float vAlong;
      varying float vAround;
      void main() {
        float along = position.z;
        vAlong = along;
        vAround = atan( position.y, position.x );
        // Fino en la mano y abierto al final, abultado por el pincel que corre con el agua.
        float lump = texture2D( uCloud, vec2( vAround * 0.25, along * 1.6 - uTime * 3.5 ) ).r;
        float radius = mix( 0.09, 0.42, pow( max( along, 0.0 ), 0.7 ) ) * ( 1.0 + ( lump - 0.5 ) * 0.6 );
        // Al cortarse, la cola se afina en punta: el agua suelta, no un tubo cortado.
        radius *= smoothstep( uTail - 0.02, uTail + 0.25, along );
        // Ondea como una manguera: la onda corre hacia adelante y crece hacia la punta.
        float wave = sin( along * 7.0 - uTime * 15.0 );
        vec3 center = vec3(
          wave * 0.14 * along,
          uHand - uDroop * along * along + cos( along * 5.0 - uTime * 11.0 ) * 0.06 * along,
          along * uRange
        );
        vec3 p = center + vec3( position.xy * radius, 0.0 );
        vec4 world = modelMatrix * vec4( p, 1.0 );
        vWorld = world.xyz;
        vNormalW = normalize( mat3( modelMatrix ) * vec3( position.xy, 0.0 ) );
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
      uniform float uReach;
      uniform float uTail;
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
      varying float vAlong;
      varying float vAround;
      ${RAMP}
      void main() {
        vec3 n = normalize( vNormalW ) * ( gl_FrontFacing ? 1.0 : -1.0 );
        float facing = clamp( dot( n, normalize( cameraPosition - vWorld ) ), 0.0, 1.0 );
        float lambert = dot( n, uLight );
        float light = 0.5 * smoothstep( -0.2, -0.08, lambert ) + 0.5 * smoothstep( 0.32, 0.44, lambert );
        // Vetas estiradas que corren hacia la punta.
        float flow = texture2D( uWater, vec2( vAround * 0.3, vAlong * 0.8 - uTime * 2.6 ) ).r;
        float cloud = texture2D( uCloud, vec2( vAround * 0.3, vAlong * 1.4 - uTime * 3.0 ) ).r;
        // Se rompe en la punta (el agua se abre en gotas) y aparece desde la mano al salir.
        float edge = vAlong + ( cloud - 0.5 ) * 0.25;
        if ( edge > uReach || vAlong < uTail + ( cloud - 0.5 ) * 0.3 ) discard;
        float v = 0.12 + light * 0.3 + facing * 0.12 + ( flow - 0.5 ) * 0.4;
        vec3 color = ramp( v );
        float streak = smoothstep( 0.8, 0.9, flow ) * smoothstep( -0.1, 0.3, lambert );
        color = mix( color, uTone2, streak * 0.5 );
        float rim = smoothstep( 0.4, 0.12, facing );
        color = mix( color, uTone2, rim * 0.45 );
        // Espuma: en la punta, donde revienta, y en vetas blancas por el chorro.
        float tip = smoothstep( 0.68, 0.95, vAlong );
        float foam = smoothstep( 0.55, 0.65, tip + ( cloud - 0.5 ) * 0.7 + smoothstep( 0.78, 0.9, flow ) * 0.35 );
        float foamLight = clamp( cloud * 0.6 + light * 0.36 + facing * 0.1, 0.0, 1.0 );
        vec3 foamColor = mix( uFoam0, uFoam1, smoothstep( 0.3, 0.42, foamLight ) );
        foamColor = mix( foamColor, uFoam2, smoothstep( 0.62, 0.72, foamLight ) );
        color = mix( color, foamColor, foam );
        // Con luz: brilla por el borde y en las vetas, y la punta se enciende donde revienta.
        float shine = rim * 0.9 + streak * 0.8 + smoothstep( 0.7, 0.95, flow ) * 0.3 + foam * tip * 0.5;
        color += uGlowColor * shine * uMagic;
        gl_FragColor = vec4( color, mix( 0.75, 1.0, max( rim, foam ) ) );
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

interface Jet {
  readonly body: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  readonly foam: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  readonly range: number;
  /** Con luz: la luz que el chorro echa en el suelo, a lo largo. */
  readonly light: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> | null;
  age: number;
  lastTime: number;
}

/** Hasta dónde se cortó la cola: nada mientras sale el agua y todo al terminar. */
function uTailFor(fade: number): number {
  return fade >= 1 ? -0.3 : (1 - fade) * 1.2 - 0.15;
}

/** Las nubes de espuma que hierven donde el chorro revienta. */
const TIP_BLOBS = 7;
const blobMatrix = new THREE.Matrix4();
const blobAt = new THREE.Vector3();
const blobScale = new THREE.Vector3();
const blobTurn = new THREE.Quaternion();
const blobEuler = new THREE.Euler();

/** El chorro pintado, dentro del grupo del Chorro (que ya se gira hacia donde sale el agua). */
export function createPaintedStream(group: THREE.Group, range: number): THREE.Object3D {
  const body = new THREE.Mesh(jetGeometry, jetMaterial(range));
  body.frustumCulled = false;
  const foam = new THREE.InstancedMesh(blobGeometry, foamMaterial(), TIP_BLOBS);
  setUniform(foam.material, 'uCloud', brushTexture('humo'));
  foam.frustumCulled = false;
  group.add(body, foam);
  const light = paintedStyle.glow ? lightPool(WATER_LIGHT.clone().multiplyScalar(0.6), 1) : null;
  if (light) {
    light.scale.set(2.2, 1, range * 1.5);
    light.position.z = range * 0.6;
    group.add(light);
  }
  const jet: Jet = { body, foam, range, light, age: 0, lastTime: -1 };
  // Otro nombre que el del chorro de siempre (`userData.jet`, una malla).
  group.userData.paintedJet = jet;
  return group;
}

/** Avanza el chorro: llega, ondea, revienta en la punta y se corta desde la mano al terminar. */
export function updatePaintedStream(
  view: THREE.Object3D,
  fade: number,
  time: number,
  particles: Particles,
): boolean {
  const jet = view.userData.paintedJet as Jet | undefined;
  if (!jet) return false;
  const delta = jet.lastTime < 0 ? 0 : Math.max(0, time - jet.lastTime);
  jet.lastTime = time;
  jet.age += delta;
  const reach = Math.min(1.02, jet.age / REACH_SECONDS);
  if (jet.light)
    jet.light.material.opacity = Math.min(1, reach) * fade * (0.85 + 0.15 * Math.sin(time * 25));
  const water = jet.body.material;
  setUniform(water, 'uTime', time);
  setUniform(water, 'uReach', reach);
  // Al cortarse, el agua deja de salir de la mano y lo que queda sigue viaje.
  setUniform(water, 'uTail', uTailFor(fade));
  // La espuma de la punta: hierve y se mueve con la onda del chorro.
  const tipZ = jet.range * Math.min(1, reach);
  const tipY = HAND_HEIGHT - DROOP;
  for (let i = 0; i < TIP_BLOBS; i++) {
    const a = (i / TIP_BLOBS) * Math.PI * 2 + time * 3;
    const size = (0.22 + 0.1 * Math.sin(time * 9 + i * 2.1)) * Math.min(1, reach) * fade;
    blobAt.set(
      Math.cos(a) * 0.3 + Math.sin(-time * 15 + 7) * 0.14,
      tipY + Math.sin(a) * 0.25,
      tipZ + Math.sin(time * 7 + i) * 0.15,
    );
    blobEuler.set(i, time * 2 + i, 0);
    blobTurn.setFromEuler(blobEuler);
    blobScale.setScalar(Math.max(0.001, size));
    blobMatrix.compose(blobAt, blobTurn, blobScale);
    jet.foam.setMatrixAt(i, blobMatrix);
  }
  jet.foam.instanceMatrix.needsUpdate = true;
  setUniform(jet.foam.material, 'uTime', time);
  setUniform(jet.foam.material, 'uFade', Math.min(1, reach) * fade);
  // Gotas que saltan de la punta hacia adelante y hacia los lados, y alguna salpicadura.
  if (reach >= 1 && fade > 0.3) {
    view.updateMatrixWorld();
    const forward = new THREE.Vector3(0, 0, 1).transformDirection(view.matrixWorld);
    const side = new THREE.Vector3(1, 0, 0).transformDirection(view.matrixWorld);
    const at = new THREE.Vector3(0, tipY, tipZ).applyMatrix4(view.matrixWorld);
    for (let i = 0; i < 3; i++) {
      const spread = (Math.random() - 0.5) * 4;
      const push = 2 + Math.random() * 3;
      particles.emit({
        x: at.x,
        y: at.y,
        z: at.z,
        vx: forward.x * push + side.x * spread,
        vy: 1 + Math.random() * 3,
        vz: forward.z * push + side.z * spread,
        color: paintedStyle.glow
          ? Math.random() < 0.65
            ? SPRAY_LIT
            : SPRAY_DEEP_LIT
          : Math.random() < 0.65
            ? SPRAY_MATTE
            : SPRAY_DEEP_MATTE,
        life: 0.4 + Math.random() * 0.2,
        size: 0.25 + Math.random() * 0.2,
        gravity: -14,
        shape: Math.random() < 0.3 ? 'splash' : 'drop',
      });
    }
  }
  return true;
}
