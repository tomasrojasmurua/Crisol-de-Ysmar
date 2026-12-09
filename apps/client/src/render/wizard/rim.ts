import type * as THREE from 'three';

/** Cómo se ilumina un mago aparte de las luces de la escena. */
export interface WizardLighting {
  /** Cuánto se enciende el contorno con el color de su bando. */
  readonly rim: number;
  /**
   * Luz propia de frente (0 la apaga): aclara lo que mira a la cámara para que el mago se
   * despegue del suelo oscuro y se le vean la cara, las manos y los pliegues. Con luz propia el
   * contorno también es más suave (ver abajo).
   */
  readonly fill: number;
}

/**
 * Borde de luz (rim light): los contornos del mago que dan la espalda a la cámara se encienden
 * con el color de su bando. Así la silueta se lee sobre la piedra oscura y se sabe de un
 * vistazo quién es aliado y quién rival. Son unos cálculos más en el sombreado del material, sin
 * luces nuevas.
 *
 * En partida (con luz propia) el borde es una franja pareja y tenue: el de antes, muy fino y
 * fuerte, dejaba rayitas blancas en los pliegues de la túnica que titilaban al moverse. En el
 * Vestidor y el menú (sin luz propia) queda el borde fino de siempre.
 */
export function addRimLight(
  material: THREE.MeshStandardMaterial,
  color: THREE.Color,
  lighting: WizardLighting,
): void {
  const uniforms = {
    rimColor: { value: color },
    rimStrength: { value: lighting.rim },
    fillStrength: { value: lighting.fill },
    rimSoft: { value: lighting.fill > 0 ? 1 : 0 },
  };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform vec3 rimColor;
uniform float rimStrength;
uniform float fillStrength;
uniform float rimSoft;`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        float rimFacing = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
        #ifndef RIM_WEIGHT
        #define RIM_WEIGHT 1.0
        #endif
        float rimThin = pow(max(1.0 - rimFacing, 0.0), 3.0);
        float rimBand = smoothstep(0.45, 0.9, 1.0 - rimFacing) * 0.6;
        totalEmissiveRadiance += rimColor * mix(rimThin, rimBand, rimSoft) * rimStrength * RIM_WEIGHT;
        totalEmissiveRadiance += diffuseColor.rgb * fillStrength * rimFacing;`,
      );
  };
  // Todos los magos comparten el mismo programa: solo cambian los valores.
  material.customProgramCacheKey = () => 'wizard-rim';
}
