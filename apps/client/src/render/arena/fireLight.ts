import * as THREE from 'three';

/**
 * Fuego y luz falsa, todo en una sola malla (una llamada de dibujo) y sin luces reales: cada
 * fuego es una llama dibujada con ruido que sube, un halo suave alrededor y, si se pide, un
 * charco de luz en el suelo. Las llamas son tarjetas que miran a la cámara; el charco queda
 * acostado. Lo muy brillante del centro lo toma el resplandor (bloom) en calidad Alta.
 */
export interface Fire {
  /** La base de la llama (el fondo del cuenco o de la cámara del farol). */
  readonly position: THREE.Vector3;
  readonly color: THREE.Color;
  /** Ancho y alto de la llama, en metros. */
  readonly width: number;
  readonly height: number;
  /** Diámetro del halo alrededor de la llama (0 sin halo). */
  readonly halo: number;
  /** Diámetro del charco de luz en el suelo (0 sin charco) y a qué altura queda. */
  readonly pool?: { readonly size: number; readonly y: number };
}

const FLAME = 0;
const HALO = 1;
const POOL = 2;

const vertexShader = /* glsl */ `
  attribute vec3 aCenter;
  attribute vec2 aCorner;
  attribute vec2 aSize;
  attribute vec3 aColor;
  attribute float aKind;
  attribute float aPhase;
  varying vec2 vUv;
  varying vec3 vColor;
  varying float vKind;
  varying float vPhase;
  void main() {
    vUv = aCorner + 0.5;
    vColor = aColor;
    vKind = aKind;
    vPhase = aPhase;
    vec4 view;
    if (aKind > 1.5) {
      // Charco: acostado en el suelo, centrado en el fuego.
      vec3 world = aCenter + vec3(aCorner.x * aSize.x, 0.0, aCorner.y * aSize.y);
      view = viewMatrix * vec4(world, 1.0);
    } else {
      // Llama y halo: de frente a la cámara. La llama crece desde su base; el halo, desde el centro.
      view = viewMatrix * vec4(aCenter, 1.0);
      vec2 corner = aKind > 0.5 ? aCorner : vec2(aCorner.x, aCorner.y + 0.5);
      view.xy += corner * aSize;
      // Un poco hacia la cámara, para que el cuenco no corte la base de la llama.
      view.z += 0.25;
    }
    gl_Position = projectionMatrix * view;
  }
`;

const fragmentShader = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;
  varying vec3 vColor;
  varying float vKind;
  varying float vPhase;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
               mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }

  void main() {
    if (vKind > 1.5) {
      // Charco de luz: cálido al centro y apagándose suave hacia el borde.
      float d = length(vUv - 0.5) * 2.0;
      float light = pow(max(0.0, 1.0 - d), 2.2);
      gl_FragColor = vec4(vColor * light * 0.55, 1.0);
      return;
    }
    if (vKind > 0.5) {
      // Halo: un resplandor que late apenas con la llama.
      float d = length(vUv - 0.5) * 2.0;
      float beat = 0.85 + 0.15 * sin(uTime * 9.0 + vPhase);
      float light = pow(max(0.0, 1.0 - d), 2.5) * beat;
      gl_FragColor = vec4(vColor * light * 0.22, 1.0);
      return;
    }
    // Llama: el ruido sube y empuja los bordes; la punta se deshace en lenguas.
    float t = uTime + vPhase;
    vec2 uv = vUv;
    float rise = noise(vec2(uv.x * 4.0, uv.y * 3.0 - t * 2.6)) * 0.65
               + noise(vec2(uv.x * 9.0, uv.y * 6.0 - t * 4.2)) * 0.35;
    uv.x += (rise - 0.5) * 0.28 * uv.y;
    float width = 0.46 * pow(max(1.0 - uv.y, 0.0), 0.6) * smoothstep(0.0, 0.18, uv.y + 0.04);
    float side = abs(uv.x - 0.5) / max(width, 1e-3);
    float body = 1.0 - smoothstep(0.55, 1.0, side + (rise - 0.45) * 0.6 * uv.y);
    body *= 1.0 - smoothstep(0.6, 1.0, uv.y + (rise - 0.5) * 0.35);
    if (body <= 0.0) discard;
    // Blanco caliente al centro y abajo; el color del elemento hacia los bordes y la punta.
    float core = smoothstep(0.6, 1.0, body) * (1.0 - smoothstep(0.05, 0.45, uv.y));
    vec3 color = mix(vColor * 1.25, vColor * 0.6 + vec3(0.9, 0.85, 0.7), core * 0.8);
    gl_FragColor = vec4(color * body * (0.55 + 0.45 * (1.0 - uv.y)), 1.0);
  }
`;

export interface FireLights {
  readonly mesh: THREE.Mesh;
  /** Avanza las llamas (segundos desde el inicio). */
  update(timeSeconds: number): void;
}

/** Arma la malla de todos los fuegos. */
export function createFireLights(fires: readonly Fire[]): FireLights {
  const center: number[] = [];
  const corner: number[] = [];
  const size: number[] = [];
  const color: number[] = [];
  const kind: number[] = [];
  const phase: number[] = [];
  const index: number[] = [];
  const quad = (
    at: THREE.Vector3,
    w: number,
    h: number,
    tint: THREE.Color,
    k: number,
    p: number,
  ) => {
    const base = center.length / 3;
    for (const [cx, cy] of [
      [-0.5, -0.5],
      [0.5, -0.5],
      [0.5, 0.5],
      [-0.5, 0.5],
    ] as const) {
      center.push(at.x, at.y, at.z);
      corner.push(cx, cy);
      size.push(w, h);
      color.push(tint.r, tint.g, tint.b);
      kind.push(k);
      phase.push(p);
    }
    index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  fires.forEach((fire, i) => {
    const p = i * 2.3;
    if (fire.pool && fire.pool.size > 0) {
      const at = new THREE.Vector3(fire.position.x, fire.pool.y, fire.position.z);
      quad(at, fire.pool.size, fire.pool.size, fire.color, POOL, p);
    }
    if (fire.halo > 0) {
      const at = fire.position.clone().add(new THREE.Vector3(0, fire.height * 0.4, 0));
      quad(at, fire.halo, fire.halo, fire.color, HALO, p);
    }
    quad(fire.position, fire.width, fire.height, fire.color, FLAME, p);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(center, 3));
  geometry.setAttribute('aCenter', new THREE.Float32BufferAttribute(center, 3));
  geometry.setAttribute('aCorner', new THREE.Float32BufferAttribute(corner, 2));
  geometry.setAttribute('aSize', new THREE.Float32BufferAttribute(size, 2));
  geometry.setAttribute('aColor', new THREE.Float32BufferAttribute(color, 3));
  geometry.setAttribute('aKind', new THREE.Float32BufferAttribute(kind, 1));
  geometry.setAttribute('aPhase', new THREE.Float32BufferAttribute(phase, 1));
  geometry.setIndex(index);
  const time = { value: 0 };
  const material = new THREE.ShaderMaterial({
    uniforms: { uTime: time },
    vertexShader,
    fragmentShader,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  // Las tarjetas se mueven en el sombreador: la caja de la malla no sirve para recortar.
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  return {
    mesh,
    update(timeSeconds: number) {
      time.value = timeSeconds;
    },
  };
}
