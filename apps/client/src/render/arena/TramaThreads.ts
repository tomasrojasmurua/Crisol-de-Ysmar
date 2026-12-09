import { ELEMENT_IDS } from '@crisol/core';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { elementColor } from '../palette';

/**
 * Desde qué altura nacen los hilos: muy por encima de los magos y de la cámara, para no tapar la
 * pelea; se ven al mirar a lo lejos o desde la jungla.
 */
const BOTTOM = 9;
const TOP = 140;
/** Cuánto se abren arriba, en metros: abajo nacen juntos en el centro del Crisol. */
const SPREAD = 34;
const RADIUS = 0.1;

/**
 * Los cinco hilos de la Trama que suben del centro del Crisol hasta perderse en el cielo, como en
 * el menú y el logo. Le dan identidad al horizonte y orientan: desde cualquier punto de la jungla
 * se ve dónde está la plaza. Una sola malla y una sola llamada de dibujo; brillan solos (sin luz)
 * y el resplandor de calidad Alta los hace relucir.
 */
export class TramaThreads {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly time = { value: 0 };
  private readonly strength = { value: 1 };

  constructor() {
    const pieces = ELEMENT_IDS.map((element, i) => {
      const geometry = new THREE.CylinderGeometry(RADIUS, RADIUS * 4, TOP - BOTTOM, 6, 24, true);
      geometry.translate(0, (TOP - BOTTOM) / 2 + BOTTOM, 0);
      // Cada hilo se inclina hacia afuera, como los dedos de una mano abierta.
      const angle = -Math.PI / 2 + (i / ELEMENT_IDS.length) * Math.PI * 2;
      const lean = SPREAD / (TOP - BOTTOM);
      const position = geometry.getAttribute('position');
      for (let v = 0; v < position.count; v++) {
        const up = position.getY(v) - BOTTOM;
        // Una curva suave: casi rectos abajo, se abren arriba.
        const out = lean * up * (0.3 + (0.7 * up) / (TOP - BOTTOM)) + 0.8;
        position.setX(v, position.getX(v) + Math.cos(angle) * out);
        position.setZ(v, position.getZ(v) + Math.sin(angle) * out);
      }
      const color = elementColor(element);
      const colors = new Float32Array(position.count * 4);
      for (let v = 0; v < position.count; v++) {
        colors.set([color.r, color.g, color.b, i], v * 4);
      }
      geometry.setAttribute('aTint', new THREE.BufferAttribute(colors, 4));
      geometry.deleteAttribute('normal');
      return geometry;
    });
    const merged = mergeGeometries(pieces, false);
    for (const piece of pieces) piece.dispose();
    if (!merged) throw new Error('No se pudieron fundir los hilos de la Trama');

    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      side: THREE.DoubleSide,
      forceSinglePass: true,
      blending: THREE.AdditiveBlending,
      uniforms: { uTime: this.time, uStrength: this.strength },
      vertexShader: /* glsl */ `
        attribute vec4 aTint;
        varying vec3 vColor;
        varying float vHeight;
        varying float vSeed;
        void main() {
          vColor = aTint.rgb;
          vSeed = aTint.a;
          vHeight = position.y;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uStrength;
        varying vec3 vColor;
        varying float vHeight;
        varying float vSeed;
        void main() {
          // Nacen suaves sobre la plaza y se desvanecen muy arriba.
          float base = smoothstep(${BOTTOM.toFixed(1)}, ${(BOTTOM + 18).toFixed(1)}, vHeight);
          float top = 1.0 - smoothstep(60.0, ${TOP.toFixed(1)}, vHeight);
          // Pulsos de luz que suben por el hilo, cada uno a su ritmo.
          float pulse = 0.55 + 0.45 * sin(vHeight * 0.18 - uTime * (1.6 + vSeed * 0.23) + vSeed * 2.1);
          float alpha = clamp(base * top * pulse * uStrength, 0.0, 1.0);
          gl_FragColor = vec4(vColor * 1.6, alpha * 0.7);
        }
      `,
    });
    this.mesh = new THREE.Mesh(merged, material);
    // Lejos del resto de lo transparente: se dibuja al final, sobre el cielo.
    this.mesh.renderOrder = 3;
    this.mesh.frustumCulled = false;
  }

  /** `strength` baja los hilos (0 a 1), por ejemplo en el Vestidor. */
  update(timeSeconds: number, strength = 1): void {
    this.time.value = timeSeconds;
    this.strength.value = strength;
  }
}
