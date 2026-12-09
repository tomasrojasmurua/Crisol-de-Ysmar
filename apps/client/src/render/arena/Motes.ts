import { MAP_DECOR } from '@crisol/content';
import * as THREE from 'three';

/** Cuántas motas hay en el mapa grande; en la plaza sola, menos. */
const JUNGLE_COUNT = 320;
const PLAZA_COUNT = 60;

/**
 * Luciérnagas en la jungla y motas de la Trama flotando sobre la plaza: el aire se siente vivo.
 * Todo se mueve en la tarjeta gráfica (el procesador no toca nada después de crearlas) y es una
 * sola llamada de dibujo. Son puntos chicos y aditivos: casi no cuestan, ni en un Android lento.
 */
export function createMotes(arenaRadius: number, time: { value: number }): THREE.Points {
  const jungle = arenaRadius > MAP_DECOR.plazaRadius + 4;
  const count = jungle ? JUNGLE_COUNT : PLAZA_COUNT;
  const positions = new Float32Array(count * 3);
  const extra = new Float32Array(count * 4);
  const plaza = MAP_DECOR.plazaRadius;
  // Semilla fija: igual en todos los celulares y en cada partida.
  let seed = 0x6d07e5;
  const random = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < count; i++) {
    // En la jungla, casi todas entre los árboles; algunas sobre la plaza.
    const firefly = jungle && random() < 0.82;
    const from = firefly ? plaza + 1 : 1.5;
    const to = firefly ? arenaRadius - 1 : plaza;
    const r = Math.sqrt(from * from + random() * (to * to - from * from));
    const angle = random() * Math.PI * 2;
    const height = firefly ? 0.4 + random() * 2.6 : 0.8 + random() * 4;
    positions.set([Math.cos(angle) * r, height, Math.sin(angle) * r], i * 3);
    // Fase, velocidad, si es luciérnaga (1) o mota (0) y tamaño.
    extra.set([random() * 100, 0.4 + random() * 0.8, firefly ? 1 : 0, 0.6 + random() * 0.8], i * 4);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aExtra', new THREE.BufferAttribute(extra, 4));

  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime: time },
    vertexShader: /* glsl */ `
      uniform float uTime;
      attribute vec4 aExtra;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        float t = uTime * aExtra.y + aExtra.x;
        vec3 p = position;
        // Vagan en ochos lentos; las motas además suben y vuelven a empezar.
        p.x += sin(t * 0.7) * 0.9 + sin(t * 1.9) * 0.2;
        p.z += cos(t * 0.6) * 0.9;
        p.y += sin(t * 1.3) * 0.35;
        float rise = fract(t * 0.05);
        p.y += (1.0 - aExtra.z) * rise * 3.0;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        // Las luciérnagas se prenden y apagan; las motas aparecen y se desvanecen al subir.
        float blink = smoothstep(0.2, 0.9, sin(t * 2.3) * 0.5 + 0.5);
        float drift = sin(rise * 3.14159);
        vAlpha = mix(drift * 0.3, blink, aExtra.z);
        vColor = mix(vec3(0.62, 0.5, 1.0), vec3(0.85, 1.0, 0.45), aExtra.z);
        // Tamaño en pantalla según la distancia, con un tope para que de cerca no sean manchas.
        gl_PointSize = clamp(aExtra.w * mix(45.0, 70.0, aExtra.z) / -mv.z, 1.0, 5.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vec2 d = gl_PointCoord - 0.5;
        float glow = 1.0 - smoothstep(0.0, 0.5, length(d));
        gl_FragColor = vec4(vColor * 1.6, clamp(glow * glow * vAlpha, 0.0, 1.0));
      }
    `,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  return points;
}
