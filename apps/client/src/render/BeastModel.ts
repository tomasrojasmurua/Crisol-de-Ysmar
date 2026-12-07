import type { ElementId } from '@crisol/core';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import brasaUrl from '../assets/bestias/brasa.glb?url';
import mareaUrl from '../assets/bestias/marea.glb?url';
import raizUrl from '../assets/bestias/raiz.glb?url';
import tormentaUrl from '../assets/bestias/tormenta.glb?url';
import umbraUrl from '../assets/bestias/umbra.glb?url';
import { shared } from './dispose';

/**
 * Las bestias hechas en Meshy (ver `scripts/bestia-3d.py`): una por elemento, sin esqueleto.
 * Cada vértice sabe de qué miembro es (pata, ala) y desde dónde gira, y el sombreador los mueve:
 * una sola malla y una sola llamada de dibujo por bestia, de cerca y de lejos.
 *
 * Presupuesto por bestia: unos 3.000 triángulos, una textura de 512 y un mapa de brillo de 256
 * (unos 220 kB).
 */
const MODELS: Readonly<Record<ElementId, string>> = {
  brasa: brasaUrl,
  tormenta: tormentaUrl,
  marea: mareaUrl,
  raiz: raizUrl,
  umbra: umbraUrl,
};

/** Cómo se mueve cada una (en el juego, no en el balance: son solo de la vista). */
export interface BeastMotion {
  /** Cuánto se abren las patas al caminar (radianes). */
  readonly swing: number;
  /** Pasos por segundo a toda velocidad. */
  readonly pace: number;
  /** Cuánto se abren las alas (radianes); 0 si no tiene. */
  readonly flap: number;
  /** Flota a esta altura (metros); 0 si camina. */
  readonly hover: number;
  /** Cuánto brillan las grietas, ojos y crines. */
  readonly glow: number;
}

export const BEAST_MOTION: Readonly<Record<ElementId, BeastMotion>> = {
  brasa: { swing: 0.55, pace: 9, flap: 0.35, hover: 0, glow: 2.6 },
  tormenta: { swing: 0.5, pace: 11, flap: 0, hover: 0, glow: 1.8 },
  marea: { swing: 0.4, pace: 13, flap: 0, hover: 0, glow: 3 },
  raiz: { swing: 0.3, pace: 6, flap: 0, hover: 0, glow: 3 },
  umbra: { swing: 0, pace: 0, flap: 0, hover: 0.3, glow: 2.4 },
};

/** Lo que una bestia de Meshy comparte con las demás de su elemento. */
export interface BeastModelData {
  readonly geometry: THREE.BufferGeometry;
  readonly material: THREE.MeshStandardMaterial;
  /** Alto del modelo en metros (para poner encima las esquirlas del Guardián). */
  readonly height: number;
}

/** Lo que cada bestia mueve en su sombreador, en cada cuadro. */
export interface BeastUniforms {
  readonly stride: THREE.IUniform<number>;
  readonly swing: THREE.IUniform<number>;
  readonly flap: THREE.IUniform<number>;
  /** Destello al recibir daño y tinte de enojo (se suman al brillo propio). */
  readonly tint: THREE.IUniform<THREE.Color>;
}

const models = new Map<ElementId, BeastModelData>();
const pending = new Map<ElementId, Promise<void>>();
let loader: GLTFLoader | null = null;

/** El modelo de Meshy de un elemento, si ya bajó (si no, la bestia se arma con piezas). */
export function beastModel(element: ElementId): BeastModelData | null {
  return models.get(element) ?? null;
}

/**
 * Baja las bestias de Meshy (unos 1,1 MB entre las cinco). Se pide después del menú, para no
 * atrasarlo; si una no llegó cuando empieza la ronda, esa ronda usa la bestia de piezas.
 */
export function preloadBeastModels(): Promise<void> {
  return Promise.all(
    (Object.keys(MODELS) as ElementId[]).map((element) => loadBeastModel(element)),
  ).then(() => undefined);
}

function loadBeastModel(element: ElementId): Promise<void> {
  if (models.has(element)) return Promise.resolve();
  const running = pending.get(element);
  if (running) return running;
  loader ??= new GLTFLoader();
  const done = loader.loadAsync(MODELS[element]).then(
    (gltf) => {
      let mesh: THREE.Mesh | null = null;
      gltf.scene.traverse((object) => {
        if (object instanceof THREE.Mesh) mesh = object;
      });
      if (!mesh) return;
      const { geometry, material } = mesh as THREE.Mesh;
      const standard = material as THREE.MeshStandardMaterial;
      shared(geometry);
      if (standard.map) shared(standard.map);
      if (standard.emissiveMap) shared(standard.emissiveMap);
      geometry.computeBoundingBox();
      models.set(element, {
        geometry,
        material: standard,
        height: geometry.boundingBox?.max.y ?? 1.5,
      });
      pending.delete(element);
    },
    () => {
      // Sin señal: la próxima bestia de este elemento lo vuelve a pedir.
      pending.delete(element);
    },
  );
  pending.set(element, done);
  return done;
}

/** Pide el modelo de un elemento que todavía no bajó (para la próxima ronda). */
export function requestBeastModel(element: ElementId): void {
  void loadBeastModel(element);
}

/**
 * Luz propia de frente, la misma que los magos en partida (ver `WizardView`): sin ella, en la
 * arena oscura las bestias se veían como una mancha.
 */
const BEAST_FILL = 0.6;

/**
 * La piel de una bestia de Meshy: el material del modelo, con patas y alas que se mueven en el
 * sombreador. Todas comparten el mismo programa; cada una tiene sus propios valores.
 */
export function beastSkin(
  model: BeastModelData,
  element: ElementId,
): { material: THREE.MeshStandardMaterial; uniforms: BeastUniforms } {
  const material = model.material.clone();
  material.emissive.setScalar(BEAST_MOTION[element].glow);
  const uniforms: BeastUniforms = {
    stride: { value: 0 },
    swing: { value: 0 },
    flap: { value: 0 },
    tint: { value: new THREE.Color(0, 0, 0) },
  };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      limbStride: uniforms.stride,
      limbSwing: uniforms.swing,
      limbFlap: uniforms.flap,
      beastTint: uniforms.tint,
    });
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec4 _limb;
uniform float limbStride;
uniform float limbSwing;
uniform float limbFlap;
// Giro de un miembro: las patas adelante y atrás (eje X), las alas arriba y abajo (eje Z).
mat3 limbTurn() {
  float kind = floor(_limb.w);
  float weight = fract(_limb.w);
  if (kind < 0.5) return mat3(1.0);
  if (kind < 2.5) {
    float angle = sin(limbStride + (kind > 1.5 ? PI : 0.0)) * limbSwing * weight;
    float c = cos(angle);
    float s = sin(angle);
    return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c);
  }
  float angle = limbFlap * weight * (kind > 3.5 ? -1.0 : 1.0);
  float c = cos(angle);
  float s = sin(angle);
  return mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0);
}`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
mat3 limbRotation = limbTurn();
objectNormal = limbRotation * objectNormal;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
transformed = limbRotation * (transformed - _limb.xyz) + _limb.xyz;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 beastTint;')
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
totalEmissiveRadiance += beastTint;
totalEmissiveRadiance += diffuseColor.rgb * ${BEAST_FILL.toFixed(2)} * clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);`,
      );
  };
  material.customProgramCacheKey = () => 'beast-limbs';
  return { material, uniforms };
}
