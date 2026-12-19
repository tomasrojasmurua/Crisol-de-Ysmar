import * as THREE from 'three';
import { shared } from './dispose';

/**
 * Animaciones cuadro a cuadro de los hechizos (piloto): videos pintados (Kling) convertidos en
 * una hoja de cuadros con el fondo quitado. Cada hoja trae el color ya multiplicado por su alfa,
 * así una misma imagen tiene humo que tapa (alfa alto) y fuego que suma luz (alfa bajo y color
 * claro), como en los juegos grandes.
 */
export interface FlipbookSheet {
  readonly url: string;
  /** Columnas y filas de la hoja; los cuadros van de izquierda a derecha y de arriba abajo. */
  readonly cols: number;
  readonly rows: number;
  /** Cuántos cuadros trae (puede sobrar espacio al final de la hoja). */
  readonly frames: number;
  /** Cuadros por segundo a los que se grabó. */
  readonly fps: number;
  /** Si el último cuadro calza con el primero (fuego, olas): se repite sin costura. */
  readonly loop: boolean;
  /** Ancho sobre alto de cada cuadro. */
  readonly aspect: number;
}

/** Cambia el valor de un uniforme sin reemplazar el objeto (three guarda la referencia). */
export function setValue(material: THREE.ShaderMaterial, name: string, value: unknown): void {
  const uniform = material.uniforms[name];
  if (uniform) uniform.value = value;
}

const sheets = new Map<string, THREE.Texture>();

/** La textura de una hoja, cargada una sola vez y compartida. */
export function flipbookTexture(sheet: FlipbookSheet): THREE.Texture {
  let texture = sheets.get(sheet.url);
  if (!texture) {
    texture = new THREE.TextureLoader().load(sheet.url);
    texture.colorSpace = THREE.SRGBColorSpace;
    // El color viene multiplicado por el alfa desde la conversión.
    texture.premultiplyAlpha = false;
    texture.generateMipmaps = false;
    texture.minFilter = THREE.LinearFilter;
    sheets.set(sheet.url, shared(texture));
  }
  return texture;
}

/**
 * El material de una hoja: muestra el cuadro `uFrame` (con decimales: funde con el siguiente,
 * así un video de 24 cuadros no se ve a saltos aunque el juego corra a 60).
 */
export function flipbookMaterial(sheet: FlipbookSheet): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uMap: { value: null },
        uFrame: { value: 0 },
        uOpacity: { value: 1 },
        // La escena se expone fuerte (1,7): un video sin luz propia se quemaría a blanco.
        uBrightness: { value: 0.5 },
        uGrid: { value: new THREE.Vector2(sheet.cols, sheet.rows) },
        uFrames: { value: sheet.frames },
        uLoop: { value: sheet.loop ? 1 : 0 },
      },
    ]),
    vertexShader: /* glsl */ `
      #include <fog_pars_vertex>
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 mvPosition = modelViewMatrix * vec4( position, 1.0 );
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <fog_pars_fragment>
      uniform sampler2D uMap;
      uniform float uFrame;
      uniform float uOpacity;
      uniform float uBrightness;
      uniform vec2 uGrid;
      uniform float uFrames;
      uniform float uLoop;
      varying vec2 vUv;
      vec4 frameAt( float index ) {
        float col = mod( index, uGrid.x );
        float row = floor( index / uGrid.x );
        vec2 uv = ( vec2( col, uGrid.y - 1.0 - row ) + vUv ) / uGrid;
        return texture2D( uMap, uv );
      }
      void main() {
        float a = floor( uFrame );
        float b = uLoop > 0.5 ? mod( a + 1.0, uFrames ) : min( a + 1.0, uFrames - 1.0 );
        vec4 c = mix( frameAt( a ), frameAt( b ), fract( uFrame ) ) * uOpacity;
        c.rgb *= uBrightness;
        if ( c.a < 0.004 && max( c.r, max( c.g, c.b ) ) < 0.004 ) discard;
        gl_FragColor = c;
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
    fog: true,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    // Alfa premultiplicado: el humo tapa y el fuego suma luz, con una sola mezcla.
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    premultipliedAlpha: true,
  });
}

const quad = shared(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0));

/**
 * Un cartel con la animación, de `size` metros de ancho y apoyado abajo (el pie del efecto
 * queda en la posición del cartel). Mira siempre a la cámara, girando solo en vertical para no
 * acostarse en una vista desde arriba.
 */
export function createFlipbook(sheet: FlipbookSheet, size: number): THREE.Mesh {
  const material = flipbookMaterial(sheet);
  setValue(material, 'uMap', flipbookTexture(sheet));
  const mesh = new THREE.Mesh(quad, material);
  mesh.scale.set(size, size / sheet.aspect, 1);
  mesh.renderOrder = 2;
  mesh.onBeforeRender = (_renderer, _scene, camera) => {
    // Solo gira alrededor de su eje vertical: de pie frente a la cámara.
    const parent = mesh.parent;
    camera.getWorldPosition(toCamera);
    mesh.getWorldPosition(here);
    toCamera.sub(here);
    const yaw = Math.atan2(toCamera.x, toCamera.z);
    mesh.rotation.set(0, yaw - (parent ? parentYaw(parent) : 0), 0);
    // three arma la matriz de vista justo después de esta llamada: se aplica en este cuadro.
    mesh.updateMatrixWorld();
  };
  return mesh;
}

const toCamera = new THREE.Vector3();
const here = new THREE.Vector3();
const parentQuat = new THREE.Quaternion();
const euler = new THREE.Euler();

function parentYaw(parent: THREE.Object3D): number {
  parent.getWorldQuaternion(parentQuat);
  return euler.setFromQuaternion(parentQuat, 'YXZ').y;
}

/** Pone el cartel en el segundo `seconds` de su animación; falso si ya terminó (sin loop). */
export function setFlipbookTime(mesh: THREE.Mesh, sheet: FlipbookSheet, seconds: number): boolean {
  const material = mesh.material as THREE.ShaderMaterial;
  const frame = seconds * sheet.fps;
  if (!sheet.loop && frame >= sheet.frames - 1) return false;
  setValue(material, 'uFrame', sheet.loop ? frame % sheet.frames : frame);
  return true;
}

/** Las hojas del piloto. Se llenan al llegar los videos de Kling (ver `prueba/flipbook.py`). */
export const FLIPBOOKS: Partial<Record<string, FlipbookSheet>> = {};
