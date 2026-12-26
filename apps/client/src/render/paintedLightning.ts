import * as THREE from 'three';
import { brushTexture, coreMaterial, setUniform } from './paintedBolt';

/**
 * El rayo pintado, compartido por la Lanza del cielo, el Rayo en cadena y la Tempestad: un
 * centro casi blanco que toma el resplandor y una vaina ancha pintada en los azules de la
 * tormenta, que da el borde de color sin quemarse a blanco. Los trazos son quebrados, se afinan
 * hacia la punta y cambian de forma varias veces mientras duran.
 */

/** Un número fijo entre 0 y 1 por semilla. */
export function boltRandom(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/** Puntos de un trazo quebrado entre dos puntos, que se aparta hacia los dos lados. */
export function jaggedPath(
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
      point.addScaledVector(side, (boltRandom(seed + i) - 0.5) * spread * 2);
      point.addScaledVector(other, (boltRandom(seed + i + 50) - 0.5) * spread * 2);
    }
    points.push(point);
  }
  return points;
}

/** Lados de cada anillo del tubo de un rayo. */
const BOLT_RADIAL = 6;

const tangentA = new THREE.Vector3();
const tangentB = new THREE.Vector3();
const ringCenter = new THREE.Vector3();
const ringTangent = new THREE.Vector3();
const ringNormal = new THREE.Vector3();
const ringBinormal = new THREE.Vector3();
const ringSide = new THREE.Vector3();

/**
 * Escribe en `geometry` un tubo a lo largo de un trazo quebrado, que se afina hacia la punta
 * (`taper` de 0 a 1). Hay un anillo en cada quiebre y otro a medio camino de cada tramo. Si la
 * geometría ya tiene el largo justo, se reescribe donde está: el rayo salta varias veces por
 * segundo y armar un tubo nuevo en cada salto ensuciaba la memoria y daba tirones.
 */
export function writeBoltTube(
  geometry: THREE.BufferGeometry,
  points: readonly THREE.Vector3[],
  radius: number,
  taper: number,
): THREE.BufferGeometry {
  const count = points.length;
  const tubular = Math.max(1, (count - 1) * 2);
  const rings = tubular + 1;
  const vertices = rings * (BOLT_RADIAL + 1);
  let position = geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
  let normal = geometry.getAttribute('normal') as THREE.BufferAttribute | undefined;
  let uv = geometry.getAttribute('uv') as THREE.BufferAttribute | undefined;
  if (!position || !normal || !uv || position.count !== vertices) {
    position = new THREE.BufferAttribute(new Float32Array(vertices * 3), 3);
    normal = new THREE.BufferAttribute(new Float32Array(vertices * 3), 3);
    uv = new THREE.BufferAttribute(new Float32Array(vertices * 2), 2);
    geometry.setAttribute('position', position);
    geometry.setAttribute('normal', normal);
    geometry.setAttribute('uv', uv);
    const index: number[] = [];
    for (let j = 1; j <= tubular; j++) {
      for (let i = 1; i <= BOLT_RADIAL; i++) {
        const a = (BOLT_RADIAL + 1) * (j - 1) + (i - 1);
        const b = (BOLT_RADIAL + 1) * j + (i - 1);
        const c = (BOLT_RADIAL + 1) * j + i;
        const d = (BOLT_RADIAL + 1) * (j - 1) + i;
        index.push(a, b, d, b, c, d);
      }
    }
    geometry.setIndex(index);
  }
  let total = 0;
  for (let i = 1; i < count; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (a && b) total += a.distanceTo(b);
  }
  total = Math.max(total, 1e-6);
  let travelled = 0;
  for (let ring = 0; ring < rings; ring++) {
    // Los anillos pares caen en un quiebre y los impares a medio tramo.
    const at = Math.min(count - 1, ring >> 1);
    const from = points[at] ?? points[0];
    if (!from) break;
    const next = points[Math.min(count - 1, at + 1)] ?? from;
    const prev = points[Math.max(0, at - 1)] ?? from;
    if (ring % 2 === 1) {
      ringCenter.copy(from).lerp(next, 0.5);
      ringTangent.subVectors(next, from);
    } else {
      ringCenter.copy(from);
      tangentA.subVectors(from, prev);
      tangentB.subVectors(next, from);
      if (tangentA.lengthSq() > 0) tangentA.normalize();
      if (tangentB.lengthSq() > 0) tangentB.normalize();
      ringTangent.addVectors(tangentA, tangentB);
    }
    if (ring > 0) {
      const back = ring % 2 === 1 ? from : (points[at - 1] ?? from);
      travelled += back.distanceTo(ringCenter) * (ring % 2 === 1 ? 1 : 0.5);
    }
    if (ringTangent.lengthSq() < 1e-12) ringTangent.set(0, 0, 1);
    ringTangent.normalize();
    // Se arrastra la orientación del anillo anterior, para que el tubo no se retuerza.
    if (ring === 0) {
      ringNormal.set(0, 1, 0);
      if (Math.abs(ringTangent.y) > 0.9) ringNormal.set(1, 0, 0);
    }
    ringNormal.addScaledVector(ringTangent, -ringNormal.dot(ringTangent));
    if (ringNormal.lengthSq() < 1e-12) ringNormal.set(1, 0, 0).cross(ringTangent);
    ringNormal.normalize();
    ringBinormal.crossVectors(ringTangent, ringNormal);
    const t = travelled / total;
    const width = radius * (1 - taper * t);
    for (let j = 0; j <= BOLT_RADIAL; j++) {
      const v = (j / BOLT_RADIAL) * Math.PI * 2;
      const sin = Math.sin(v);
      const cos = -Math.cos(v);
      ringSide.set(0, 0, 0).addScaledVector(ringNormal, cos).addScaledVector(ringBinormal, sin);
      const k = ring * (BOLT_RADIAL + 1) + j;
      normal.setXYZ(k, ringSide.x, ringSide.y, ringSide.z);
      position.setXYZ(
        k,
        ringCenter.x + ringSide.x * width,
        ringCenter.y + ringSide.y * width,
        ringCenter.z + ringSide.z * width,
      );
      uv.setXY(k, t, j / BOLT_RADIAL);
    }
  }
  position.needsUpdate = true;
  normal.needsUpdate = true;
  uv.needsUpdate = true;
  geometry.computeBoundingSphere();
  return geometry;
}

/** Un tubo nuevo a lo largo de un trazo quebrado (ver `writeBoltTube`). */
function boltTube(
  points: readonly THREE.Vector3[],
  radius: number,
  taper: number,
): THREE.BufferGeometry {
  return writeBoltTube(new THREE.BufferGeometry(), points, radius, taper);
}

/** El centro del rayo: el material de la tormenta, sin hervir y con el pincel del rayo. */
export function boltCoreMaterial(): THREE.ShaderMaterial {
  const material = coreMaterial('tormenta');
  setUniform(material, 'uBoil', 0);
  setUniform(material, 'uNoise', brushTexture('rayo'));
  setUniform(material, 'uHeat', 1);
  return material;
}

/**
 * La vaina del rayo: un tubo ancho y translúcido alrededor del centro blanco, pintado en los
 * azules de la tormenta y con manchas suaves del pincel. Queda bajo el umbral del resplandor:
 * el rayo se ve pintado y no una mancha de luz.
 */
export function boltSheathMaterial(): THREE.ShaderMaterial {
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

/** Cuántos tubos del grupo ya se usaron desde el último `clearBolt`. */
const usedTubes = new WeakMap<THREE.Group, number>();

/**
 * Esconde los trazos de un rayo antes de volver a dibujarlo. Los tubos quedan en el grupo y
 * los siguientes `addTube` los reescriben, así el rayo no arma mallas ni geometrías nuevas.
 */
export function clearBolt(group: THREE.Group): void {
  for (const child of group.children) child.visible = false;
  usedTubes.set(group, 0);
}

/** Un tubo del rayo con su material: reusa uno escondido del grupo si queda. */
export function addTube(
  group: THREE.Group,
  points: readonly THREE.Vector3[],
  radius: number,
  taper: number,
  material: THREE.Material,
): void {
  const used = usedTubes.get(group) ?? group.children.length;
  usedTubes.set(group, used + 1);
  const spare = group.children[used];
  if (spare instanceof THREE.Mesh) {
    writeBoltTube(spare.geometry, points, radius, taper);
    spare.material = material;
    spare.visible = true;
    return;
  }
  group.add(new THREE.Mesh(boltTube(points, radius, taper), material));
}

/** Un trazo con su centro y su vaina (la vaina, `sheath` veces más ancha). */
export function addStroke(
  group: THREE.Group,
  points: readonly THREE.Vector3[],
  radius: number,
  taper: number,
  core: THREE.ShaderMaterial,
  sheath: THREE.ShaderMaterial,
  sheathScale = 2.1,
): void {
  addTube(group, points, radius, taper, core);
  addTube(group, points, radius * sheathScale, taper * 1.1, sheath);
}
