import type { ElementId } from '@crisol/core';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { shared } from './dispose';

/**
 * Magia pintada (prueba): los hechizos con el mismo trazo que el resto del juego.
 *
 * Dos ideas, las dos sin archivos nuevos:
 * - **Mapa de tonos:** las imágenes de la magia vienen en tres grises (sombra, cuerpo y centro).
 *   En vez de sumarlas como luz (que con el resplandor las deja casi blancas), cada gris toma
 *   uno de los tres tonos pintados de su elemento y se dibujan como pintura, con borde oscuro.
 *   Solo el centro queda más brillante que el blanco, para que el resplandor tome solo eso.
 * - **Material pintado:** lo sólido (muros, raíces, hielo) con tres tonos de luz parejos y un
 *   borde del color del elemento, como los modelos de la arena, en vez de cubos y conos lisos.
 *
 * Mientras se decide, el estilo se elige aquí (`paintedStyle.on`); el juego sigue como antes.
 */
export const paintedStyle = { on: false };

/** Los tres tonos de cada elemento: sombra, cuerpo y centro. */
export const MAGIC_TONES: Readonly<Record<ElementId, readonly [string, string, string]>> = {
  brasa: ['#7a1a08', '#ff6a2b', '#ffe3a0'],
  tormenta: ['#27508f', '#8fd3ff', '#f6fcff'],
  marea: ['#0c2f7a', '#2f7dff', '#b8ecff'],
  raiz: ['#1d4f20', '#5fd068', '#e9ffc0'],
  umbra: ['#1e0a3a', '#a35cff', '#f1dcff'],
};

/** Qué tanto pasa el centro del blanco: lo justo para que el resplandor lo tome, no todo. */
const HOT_BOOST = 1.25;

/**
 * Material de un sprite pintado: la imagen gris de la magia se tiñe con los tres tonos del
 * elemento y se dibuja como pintura (no como luz sumada). El fondo negro queda transparente.
 */
export function paintedSpriteMaterial(
  map: THREE.Texture,
  element: ElementId,
): THREE.SpriteMaterial {
  const [shadow, body, hot] = MAGIC_TONES[element];
  const material = new THREE.SpriteMaterial({
    map,
    transparent: true,
    depthWrite: false,
  });
  // La casilla del atlas: su centro y su ancho, para saber dónde queda el centro del sprite.
  const center = new THREE.Vector2(
    map.offset.x + map.repeat.x / 2,
    map.offset.y + map.repeat.y / 2,
  );
  const uniforms = {
    mapCenter: { value: center },
    mapSize: { value: map.repeat.x },
    uShadow: { value: new THREE.Color(shadow) },
    uBody: { value: new THREE.Color(body) },
    uHot: { value: new THREE.Color(hot).multiplyScalar(HOT_BOOST) },
  };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        'void main() {',
        'uniform vec3 uShadow;\nuniform vec3 uBody;\nuniform vec3 uHot;\nuniform vec2 mapCenter;\nuniform float mapSize;\nvoid main() {',
      )
      .replace(
        '#include <map_fragment>',
        `{
          float tone = texture2D( map, vMapUv ).r;
          // Los grises de la imagen: ~0,45 sombra, ~0,72 cuerpo, ~0,95 centro.
          vec3 painted = mix( uShadow, uBody, smoothstep( 0.5, 0.62, tone ) );
          // Lo blanco de la imagen es cuerpo claro; solo el centro mismo arde.
          float core = 1.0 - smoothstep( 0.12, 0.3, length( vMapUv - mapCenter ) / mapSize );
          vec3 light = mix( mix( uBody, uHot, 0.3 ), uHot, core );
          painted = mix( painted, light, smoothstep( 0.8, 0.9, tone ) );
          diffuseColor.rgb *= painted;
          diffuseColor.a *= smoothstep( 0.12, 0.32, tone );
        }`,
      );
  };
  material.customProgramCacheKey = () => 'magia-pintada';
  return material;
}

/** La luz en tres escalones parejos, como la de los modelos pintados de la arena. */
let toonSteps: THREE.DataTexture | null = null;
function steps(): THREE.DataTexture {
  if (toonSteps) return toonSteps;
  const data = new Uint8Array([70, 70, 70, 255, 150, 150, 150, 255, 255, 255, 255, 255]);
  toonSteps = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  toonSteps.minFilter = THREE.NearestFilter;
  toonSteps.magFilter = THREE.NearestFilter;
  toonSteps.needsUpdate = true;
  return toonSteps;
}

export interface PaintedSolid {
  /** El color de lo sólido (corteza, hielo, piedra). */
  readonly base: string;
  /** El borde que brilla, del color del elemento. */
  readonly rim: string;
  /** Cuánto brilla el borde (1: apenas; 2,5: lo toma el resplandor). */
  readonly rimStrength?: number;
  /** Luz propia pareja (para el hielo, que se ve encendido por dentro). */
  readonly glow?: string;
  readonly opacity?: number;
  /** Un pincel gris que mancha el color con trazos (opcional). */
  readonly map?: THREE.Texture;
  /** Dónde brilla con luz propia (lo claro del gris), del color de `glow`: lava en las grietas. */
  readonly glowMap?: THREE.Texture;
  /**
   * Con un `map` pintado a color (un modelo de Meshy): lo naranjo del mapa (lava, brasas) brilla
   * con luz propia de este color, y el resto queda en piedra o corteza.
   */
  readonly hotGlow?: string;
}

/** Material de un sólido mágico: tres tonos de luz y un borde del color del elemento. */
export function paintedSolidMaterial(options: PaintedSolid): THREE.MeshToonMaterial {
  const material = new THREE.MeshToonMaterial({
    color: options.base,
    map: options.map ?? null,
    gradientMap: steps(),
    emissive: options.glow ?? '#000000',
    emissiveMap: options.glowMap ?? null,
    transparent: options.opacity !== undefined,
    opacity: options.opacity ?? 1,
  });
  const rim = { value: new THREE.Color(options.rim).multiplyScalar(options.rimStrength ?? 1.6) };
  const hot = { value: new THREE.Color(options.hotGlow ?? '#000000') };
  const hotGlow = options.hotGlow !== undefined && options.map !== undefined;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uRim = rim;
    shader.uniforms.uHot = hot;
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'uniform vec3 uRim;\nuniform vec3 uHot;\nvoid main() {')
      .replace(
        '#include <opaque_fragment>',
        `{
          // El borde de la silueta se enciende del color del elemento, en un escalón limpio.
          float facing = abs( dot( normalize( vViewPosition ), normal ) );
          float edge = smoothstep( 0.42, 0.32, facing );
          outgoingLight = mix( outgoingLight, uRim, edge * 0.85 );
          ${
            hotGlow
              ? `// Lo naranjo del mapa (rojo bastante mayor que el azul) es lava: brilla aunque esté
          // a la sombra.
          vec3 painted = texture2D( map, vMapUv ).rgb;
          float heat = smoothstep( 0.22, 0.5, painted.r - painted.b ) * smoothstep( 0.25, 0.5, painted.r );
          outgoingLight += uHot * heat;`
              : ''
          }
        }
        #include <opaque_fragment>`,
      );
  };
  material.customProgramCacheKey = () => (hotGlow ? 'solido-pintado-lava' : 'solido-pintado');
  return material;
}

/** Un cristal de hielo grueso: prisma de seis caras con punta, ancho abajo. */
function shard(height: number, radius: number): THREE.BufferGeometry {
  const body = new THREE.CylinderGeometry(radius * 0.85, radius, height * 0.72, 6, 1);
  body.translate(0, height * 0.36, 0);
  const tip = new THREE.ConeGeometry(radius * 0.85, height * 0.28, 6, 1);
  tip.translate(0, height * 0.86, 0);
  const merged = mergeGeometries([body.toNonIndexed(), tip.toNonIndexed()]);
  merged.computeVertexNormals();
  return merged;
}

/**
 * Un racimo de cristales de 1 m de alto (se estira en y al crecer): uno grande al centro y
 * dos más chicos inclinados a los lados. Compartido por todos los bloques.
 */
let crystalCluster: THREE.BufferGeometry | null = null;
export function crystalClusterGeometry(): THREE.BufferGeometry {
  if (crystalCluster) return crystalCluster;
  const big = shard(1, 0.34);
  const left = shard(0.68, 0.24);
  left.rotateZ(0.32);
  left.rotateY(0.4);
  left.translate(-0.3, 0, 0.06);
  const right = shard(0.55, 0.22);
  right.rotateZ(-0.38);
  right.rotateY(-0.5);
  right.translate(0.3, 0, -0.08);
  crystalCluster = shared(mergeGeometries([big, left, right]));
  return crystalCluster;
}

/**
 * Una raíz gruesa que sale del suelo en arco y se afina hacia la punta, de 1 m de alto. Hay
 * tres formas distintas para que la muralla no se vea repetida.
 */
const rootArches: THREE.BufferGeometry[] = [];
export function rootArchGeometry(index: number): THREE.BufferGeometry {
  const variant = index % 3;
  const cached = rootArches[variant];
  if (cached) return cached;
  const lean = [0.55, -0.45, 0.3][variant] ?? 0;
  const curl = [0.35, 0.45, -0.4][variant] ?? 0;
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-lean * 0.6, -0.1, 0),
    new THREE.Vector3(-lean * 0.2, 0.35, curl * 0.3),
    new THREE.Vector3(lean * 0.4, 0.75, curl * 0.6),
    new THREE.Vector3(lean, 1, curl),
  ]);
  const tubular = 10;
  const radial = 7;
  const geometry = new THREE.TubeGeometry(curve, tubular, 1, radial, false);
  const position = geometry.attributes.position as THREE.BufferAttribute;
  const center = new THREE.Vector3();
  const vertex = new THREE.Vector3();
  for (let i = 0; i <= tubular; i++) {
    const u = i / tubular;
    curve.getPointAt(u, center);
    // Gruesa en la base, fina en la punta, con un nudo a media altura.
    const radius = 0.34 * (1 - u) ** 0.7 + 0.05 + 0.05 * Math.exp(-(((u - 0.45) / 0.1) ** 2));
    for (let j = 0; j <= radial; j++) {
      const k = i * (radial + 1) + j;
      vertex.fromBufferAttribute(position, k).sub(center).multiplyScalar(radius).add(center);
      position.setXYZ(k, vertex.x, vertex.y, vertex.z);
    }
  }
  geometry.computeVertexNormals();
  rootArches[variant] = shared(geometry);
  return geometry;
}

/**
 * Material de una superficie pintada que corre (un chorro, una ola): la estela gris del
 * elemento teñida con sus tres tonos, que avanza con `uniforms.scroll`. Se dibuja por las dos
 * caras y como pintura, no como luz.
 */
export function paintedFlowMaterial(
  map: THREE.Texture,
  element: ElementId,
): THREE.MeshBasicMaterial & { userData: { scroll: { value: number } } } {
  const [shadow, body, hot] = MAGIC_TONES[element];
  const material = new THREE.MeshBasicMaterial({
    map,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const scroll = { value: 0 };
  const uniforms = {
    uShadow: { value: new THREE.Color(shadow) },
    uBody: { value: new THREE.Color(body) },
    uHot: { value: new THREE.Color(hot).multiplyScalar(HOT_BOOST) },
    uScroll: scroll,
  };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        'void main() {',
        'uniform vec3 uShadow;\nuniform vec3 uBody;\nuniform vec3 uHot;\nuniform float uScroll;\nvoid main() {',
      )
      .replace(
        '#include <map_fragment>',
        `{
          float tone = texture2D( map, vec2( vMapUv.x - uScroll, vMapUv.y ) ).r;
          vec3 painted = mix( uShadow, uBody, smoothstep( 0.5, 0.62, tone ) );
          painted = mix( painted, mix( uBody, uHot, 0.55 ), smoothstep( 0.8, 0.9, tone ) );
          diffuseColor.rgb *= painted;
          diffuseColor.a *= smoothstep( 0.12, 0.32, tone );
        }`,
      );
  };
  material.customProgramCacheKey = () => 'corriente-pintada';
  material.userData.scroll = scroll;
  return material as THREE.MeshBasicMaterial & { userData: { scroll: { value: number } } };
}
