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

/** Un tubo a lo largo de un trazo quebrado, que se afina hacia la punta (`taper` de 0 a 1). */
export function boltTube(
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
  if (taper > 0) {
    // Se encoge cada anillo hacia su centro.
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

/** Quita y libera los trazos de un rayo antes de volver a dibujarlo. */
export function clearBolt(group: THREE.Group): void {
  for (const child of [...group.children]) {
    child.removeFromParent();
    (child as THREE.Mesh).geometry.dispose();
  }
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
  group.add(new THREE.Mesh(boltTube(points, radius, taper), core));
  group.add(new THREE.Mesh(boltTube(points, radius * sheathScale, taper * 1.1), sheath));
}
