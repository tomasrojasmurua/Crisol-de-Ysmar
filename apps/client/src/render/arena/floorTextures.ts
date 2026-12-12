import * as THREE from 'three';
import leavesUrl from '../../assets/suelos/hojarasca.webp';
import jungleUrl from '../../assets/suelos/jungla.webp';
import mossUrl from '../../assets/suelos/musgo.webp';
import plazaUrl from '../../assets/suelos/plaza.webp';
import pathUrl from '../../assets/suelos/sendero.webp';
import { uploadEarly } from '../earlyUpload';

/**
 * Los suelos ilustrados: tierra de la jungla, musgo y el detalle de la piedra de la plaza. Cada
 * textura nace con un color liso (o con el suelo dibujado en código) y la imagen la reemplaza
 * apenas baja, así nunca se ve un suelo negro mientras carga. El reemplazo tiene que medir lo
 * mismo que la imagen: la tarjeta gráfica reserva el tamaño la primera vez y después solo
 * acepta imágenes que quepan.
 */
export const FLOOR_IMAGE_SIZE = 1024;

function swapIn(texture: THREE.Texture, url: string): THREE.Texture {
  new THREE.ImageLoader().load(url, (image) => {
    texture.image = image;
    texture.needsUpdate = true;
    uploadEarly(texture);
  });
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

function flat(color: string): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = FLOOR_IMAGE_SIZE;
  canvas.height = FLOOR_IMAGE_SIZE;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, FLOOR_IMAGE_SIZE, FLOOR_IMAGE_SIZE);
  }
  return new THREE.CanvasTexture(canvas);
}

/** La tierra de la jungla; mientras baja, `fallback` (el suelo dibujado en código). */
export function jungleGround(fallback: THREE.Texture): THREE.Texture {
  return swapIn(fallback, jungleUrl);
}

/** El musgo que se mezcla con la tierra en manchas grandes. */
export function mossGround(): THREE.Texture {
  const texture = swapIn(flat('#2c3a12'), mossUrl);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Las losas viejas del Crisol medio enterradas en tierra pisada: el piso de los senderos. */
export function pathGround(): THREE.Texture {
  const texture = swapIn(flat('#5e4a36'), pathUrl);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Hojas, ramas y piedritas: el suelo bajo los árboles (kit v2). */
export function leafLitter(): THREE.Texture {
  const texture = swapIn(flat('#3f2f22'), leavesUrl);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Las losas de la plaza, pintadas (kit v2): una sola imagen redonda, ver `paintPlaza`. */
export function plazaStone(): THREE.Texture {
  const texture = swapIn(flat('#3b322a'), plazaUrl);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}

/**
 * Pinta la plaza con `plaza.webp` (el mapa del material): la imagen entera en el centro, de
 * `inner` metros de radio, y afuera dos bandas que repiten su anillo exterior (de 0,62 a 0,98 de
 * su radio) alrededor del centro, 1 vuelta la primera y 2 la segunda. Así las losas quedan de un
 * tamaño parejo (~1,5 m) y del mismo dibujo hasta el borde. `size` es el diámetro del disco.
 */
export function paintPlaza(
  material: THREE.MeshLambertMaterial,
  options: { readonly size: number; readonly inner: number; readonly bake: GroundBake },
): void {
  const half = (options.size / 2).toFixed(2);
  const inner = options.inner.toFixed(2);
  material.onBeforeCompile = (shader) => {
    addBakeUniforms(shader, options.bake);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${BAKE_DECLARATIONS}`)
      .replace(
        '#include <map_fragment>',
        `vec2 world = vec2((vMapUv.x - 0.5) * ${options.size.toFixed(2)}, (0.5 - vMapUv.y) * ${options.size.toFixed(2)});
        float r = length(world);
        vec2 center = world / (2.0 * ${inner}) + 0.5;
        vec2 at = center;
        if (r >= ${inner}) {
          float band = (${half} - ${inner}) / 2.0;
          float k = r < ${inner} + band ? 0.0 : 1.0;
          float ri = 0.62 + clamp((r - ${inner} - k * band) / band, 0.0, 1.0) * 0.36;
          float ai = atan(world.y, world.x) * (1.0 + k) + k * 0.9;
          at = vec2(cos(ai), sin(ai)) * ri * 0.5 + 0.5;
        }
        // Las derivadas del centro: el ángulo salta en un borde y la textura elegiría el mipmap
        // más chico ahí (una raya).
        diffuseColor *= textureGrad(map, at, dFdx(center), dFdy(center)) * vec4(vec3(0.75), 1.0);
        diffuseColor.rgb *= bakeAt(world);`,
      );
  };
  material.customProgramCacheKey = () => 'floor-plaza';
}

/**
 * La luz horneada en Blender (`terrain.ts`): sombras suaves y charcos de los braseros. Gris medio
 * es sin cambio. `on` la apaga sin recompilar (1v1, zonas de la aventura: ahí no hay jungla).
 */
export interface GroundBake {
  readonly on: { value: number };
  readonly light: THREE.Texture;
  /** Media anchura en metros del cuadrado que cubre la imagen (`TERRAIN_EXTENT`). */
  readonly extent: number;
}

const BAKE_DECLARATIONS = `
uniform sampler2D floorBake;
uniform float bakeOn;
uniform float bakeExtent;
// La luz horneada en el punto del suelo (x, z) en metros; 1 donde no hay.
vec3 bakeAt(vec2 world) {
  vec2 at = vec2(world.x, -world.y) / (2.0 * bakeExtent) + 0.5;
  if (bakeOn < 0.5 || at.x < 0.0 || at.x > 1.0 || at.y < 0.0 || at.y > 1.0) return vec3(1.0);
  // Un poco más marcada que en Blender: de noche el suelo es oscuro y la diferencia se perdía.
  return max(vec3(0.0), 1.0 + (texture2D(floorBake, at).rgb * 2.0 - 1.0) * 1.7);
}`;

function addBakeUniforms(shader: THREE.WebGLProgramParametersWithUniforms, bake: GroundBake): void {
  shader.uniforms.floorBake = { value: bake.light };
  shader.uniforms.bakeOn = bake.on;
  shader.uniforms.bakeExtent = { value: bake.extent };
}

/** Lo que el suelo necesita saber para pintar los senderos (ver `paintGround`). */
export interface GroundPaths {
  /** 1 con senderos (jungla), 0 sin ellos (1v1, menú). */
  readonly on: { value: number };
  /** Hasta dónde llegan los senderos rectos, en metros desde el centro. */
  readonly end: { value: number };
}

/** Cuántos senderos rectos caben en el sombreador. */
const MAX_PATHS = 8;

/**
 * Pinta el suelo de la jungla en un solo sombreado, sin mallas aparte:
 *
 * - Musgo mezclado con la tierra en manchas grandes que no se repiten a la vista (la forma sale
 *   de unas ondas, sin otra textura).
 * - Los senderos (el anillo y los rayos que salen de la plaza): losas viejas medio enterradas
 *   (`pathGround`), con el borde irregular y un labio de musgo oscuro donde la jungla se come el camino. Antes eran
 *   franjas planas encima del suelo, de borde recto.
 *
 * `size` es el lado del plano del suelo y `repeat` cuántas veces se repite la textura en él: con
 * eso se saca la posición en metros a partir de la coordenada de la textura.
 */
export function paintGround(
  material: THREE.MeshLambertMaterial,
  moss: THREE.Texture,
  path: THREE.Texture,
  options: {
    readonly size: number;
    readonly repeat: number;
    readonly ring: { readonly from: number; readonly to: number };
    readonly start: number;
    readonly halfWidth: number;
    readonly angles: readonly number[];
    readonly paths: GroundPaths;
    readonly bake: GroundBake;
    /** La hojarasca bajo los árboles: su textura y el mapa con cuánta hay (azul de `relieve.png`). */
    readonly leaves: { readonly texture: THREE.Texture; readonly amount: THREE.Texture };
  },
): void {
  const directions = Array.from({ length: MAX_PATHS }, (_, i) => {
    const angle = options.angles[i];
    return angle === undefined
      ? new THREE.Vector2(0, 0)
      : new THREE.Vector2(Math.cos(angle), Math.sin(angle));
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.floorMoss = { value: moss };
    shader.uniforms.floorPath = { value: path };
    shader.uniforms.pathsOn = options.paths.on;
    shader.uniforms.pathEnd = options.paths.end;
    shader.uniforms.pathDirs = { value: directions };
    addBakeUniforms(shader, options.bake);
    shader.uniforms.floorLeaves = { value: options.leaves.texture };
    shader.uniforms.floorLeafAmount = { value: options.leaves.amount };
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D floorMoss;
        uniform sampler2D floorPath;
        uniform float pathsOn;
        uniform float pathEnd;
        uniform vec2 pathDirs[${MAX_PATHS}];
        ${BAKE_DECLARATIONS}
        uniform sampler2D floorLeaves;
        uniform sampler2D floorLeafAmount;
        // Distancia en metros al sendero más cercano (negativa adentro).
        float pathDistance(vec2 p) {
          float r = length(p);
          float d = abs(r - ${((options.ring.from + options.ring.to) / 2).toFixed(2)})
            - ${((options.ring.to - options.ring.from) / 2).toFixed(2)};
          for (int i = 0; i < ${MAX_PATHS}; i++) {
            vec2 dir = pathDirs[i];
            if (dot(dir, dir) < 0.5) continue;
            float along = dot(p, dir);
            if (along < ${options.start.toFixed(1)} || along > pathEnd) continue;
            d = min(d, abs(p.x * dir.y - p.y * dir.x) - ${options.halfWidth.toFixed(2)});
          }
          return d;
        }`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        vec2 patchAt = vMapUv * 1.2;
        float waves = sin(patchAt.x * 1.7 + sin(patchAt.y * 0.9) * 2.1)
          + sin(patchAt.y * 1.3 + sin(patchAt.x * 1.1) * 1.7)
          + 0.5 * sin((patchAt.x + patchAt.y) * 2.9);
        float mossy = smoothstep(0.6, 1.5, waves);
        vec3 mossColor = texture2D(floorMoss, vMapUv * 1.3).rgb * 0.85;
        vec2 world = vec2(
          (vMapUv.x / ${options.repeat.toFixed(3)} - 0.5) * ${options.size.toFixed(1)},
          (0.5 - vMapUv.y / ${options.repeat.toFixed(3)}) * ${options.size.toFixed(1)}
        );
        // Hojarasca bajo los árboles (solo con la jungla, como la luz horneada).
        vec2 terrainAt = vec2(world.x, -world.y) / (2.0 * bakeExtent) + 0.5;
        if (bakeOn > 0.5 && terrainAt.x > 0.0 && terrainAt.x < 1.0 && terrainAt.y > 0.0 && terrainAt.y < 1.0) {
          float leafAmount = texture2D(floorLeafAmount, terrainAt).b;
          diffuseColor.rgb = mix(diffuseColor.rgb, texture2D(floorLeaves, world / 6.0).rgb, leafAmount);
          mossy *= 1.0 - 0.6 * leafAmount;
        }
        if (pathsOn > 0.5) {
          // El borde ondula en dos escalas: curvas largas y mordiscos chicos.
          float wobble = 0.35 * sin(world.x * 0.9 + sin(world.y * 0.7) * 1.6)
            + 0.25 * sin(world.y * 1.3 + world.x * 0.4)
            + 0.12 * sin((world.x - world.y) * 4.1);
          float d = pathDistance(world) + wobble;
          float inside = 1.0 - smoothstep(-0.12, 0.12, d);
          // Las losas del sendero, una baldosa cada 4,5 m.
          vec3 trodden = texture2D(floorPath, world / 4.5).rgb;
          // Labio de musgo oscuro justo afuera del borde.
          float lip = smoothstep(0.0, 0.15, d) * (1.0 - smoothstep(0.5, 1.6, d));
          mossy = max(mossy * (1.0 - inside), lip * 0.9);
          diffuseColor.rgb = mix(diffuseColor.rgb, trodden, inside);
          // Una sombra suave en el canto, como si el camino estuviera un poco hundido.
          diffuseColor.rgb *= 1.0 - 0.35 * (1.0 - smoothstep(0.0, 0.2, abs(d)));
          mossColor *= mix(1.0, 0.6, lip);
        }
        diffuseColor.rgb = mix(diffuseColor.rgb, mossColor, mossy);
        diffuseColor.rgb *= bakeAt(world);`,
      );
  };
  material.customProgramCacheKey = () => 'floor-ground-paths';
}
