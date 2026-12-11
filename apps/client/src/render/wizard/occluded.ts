import * as THREE from 'three';

/**
 * La silueta de un mago tapado: cuando un árbol, un muro o una roca queda entre la cámara y un
 * mago, la parte tapada se ve como un brillo suave del color de su bando (tú en marfil, tus
 * aliados en verde agua, los rivales en carmesí). Así no se pierde a nadie detrás de la jungla.
 *
 * Cómo se dibuja, sin pasadas extra de pantalla completa (en un Android de gama media se notan):
 * 1. Primero todo lo sólido de la escena, salvo los magos.
 * 2. Luego la silueta de cada mago, solo donde algo ya dibujado queda más cerca de la cámara que
 *    él (prueba de profundidad al revés) y sin escribir profundidad.
 * 3. Al final los magos de verdad, que tapan la silueta donde se ven. Por eso un brazo detrás
 *    del propio cuerpo, o un mago detrás de otro, no se pinta de color: solo lo tapado por la
 *    arena.
 *
 * Cuesta una llamada de dibujo por mago con un sombreador mínimo, y la tarjeta gráfica descarta
 * casi todos sus píxeles antes de pintarlos.
 */

/** Orden de dibujo de la silueta: después de todo lo sólido de la arena (que va en 0 a 2). */
const SILHOUETTE_ORDER = 10;
/** Orden de dibujo del cuerpo del mago: después de su silueta, para taparla donde se ve. */
export const WIZARD_BODY_ORDER = 11;

/** Cuánto brilla el relleno de la silueta y cuánto su borde (sobre 1, el color del bando). */
const FILL = 0.18;
const EDGE = 0.75;
/**
 * Cerca del suelo la silueta se apaga: el ruedo de la túnica roza el piso y, si no, dejaba una
 * mancha de color a los pies de cada mago aunque nada lo tapara (en metros sobre el suelo).
 */
const GROUND_FADE_FROM = 0.08;
const GROUND_FADE_TO = 0.4;

const vertexShader = /* glsl */ `
#include <common>
#include <skinning_pars_vertex>
varying vec3 vViewNormal;
varying vec3 vViewDir;
varying float vHeight;
void main() {
  #include <skinbase_vertex>
  #include <beginnormal_vertex>
  #include <skinnormal_vertex>
  #include <begin_vertex>
  #include <skinning_vertex>
  #include <project_vertex>
  vViewNormal = normalize(normalMatrix * objectNormal);
  vViewDir = -mvPosition.xyz;
  vHeight = (modelMatrix * vec4(transformed, 1.0)).y;
}
`;

const fragmentShader = /* glsl */ `
uniform vec3 color;
uniform float reach;
varying vec3 vViewNormal;
varying vec3 vViewDir;
varying float vHeight;
void main() {
  float facing = abs(dot(normalize(vViewNormal), normalize(vViewDir)));
  float edge = pow(max(1.0 - facing, 0.0), 2.0);
  float ground = smoothstep(${GROUND_FADE_FROM.toFixed(2)}, ${GROUND_FADE_TO.toFixed(2)}, vHeight);
  float strength = (${FILL.toFixed(2)} + ${EDGE.toFixed(2)} * edge) * ground * reach;
  gl_FragColor = vec4(color * strength, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** Un material por color de bando: todos comparten el mismo programa. */
const MATERIALS = new Map<string, THREE.ShaderMaterial>();

function silhouetteMaterial(color: THREE.Color): THREE.ShaderMaterial {
  const key = color.getHexString();
  let material = MATERIALS.get(key);
  if (!material) {
    material = new THREE.ShaderMaterial({
      uniforms: { color: { value: color.clone() }, reach: { value: 1 } },
      vertexShader,
      fragmentShader,
      // Solo donde algo sólido quedó delante del mago.
      depthFunc: THREE.GreaterDepth,
      depthWrite: false,
      // Se suma a lo que hay detrás: brilla sobre el tronco sin borrarlo. Va con la escena sólida
      // (`transparent` en falso) para dibujarse antes que los magos.
      transparent: false,
      blending: THREE.AdditiveBlending,
    });
    MATERIALS.set(key, material);
  }
  return material;
}

/**
 * Arma la silueta de un mago: comparte la malla y el esqueleto del cuerpo, así que se mueve con
 * sus animaciones sin cálculo extra. Va junto al cuerpo, con su misma posición.
 */
export function createOccludedSilhouette(
  body: THREE.SkinnedMesh,
  color: THREE.Color,
  /** Cuánto se ve ahora (de 0 a 1): se lee justo antes de dibujarla. */
  reach: () => number,
): THREE.SkinnedMesh {
  const material = silhouetteMaterial(color);
  const silhouette = new THREE.SkinnedMesh(body.geometry, material);
  // El material se comparte entre los magos del mismo color: la intensidad de cada uno se
  // sube justo antes de dibujarlo.
  silhouette.onBeforeRender = () => {
    const uniform = material.uniforms.reach;
    if (uniform) uniform.value = reach();
    material.uniformsNeedUpdate = true;
  };
  silhouette.bindMode = body.bindMode;
  silhouette.bind(body.skeleton, body.bindMatrix);
  silhouette.boundingSphere = body.boundingSphere;
  silhouette.position.copy(body.position);
  silhouette.quaternion.copy(body.quaternion);
  silhouette.scale.copy(body.scale);
  silhouette.castShadow = false;
  silhouette.receiveShadow = false;
  silhouette.renderOrder = SILHOUETTE_ORDER;
  silhouette.name = 'silueta-tapado';
  body.renderOrder = WIZARD_BODY_ORDER;
  body.parent?.add(silhouette);
  return silhouette;
}
