import type { ElementId, Vec2 } from '@crisol/core';
import * as THREE from 'three';
import { disposeTree, shared } from './dispose';
import { createFlipbook, type FlipbookSheet, setFlipbookTime } from './flipbook';
import {
  brushTexture,
  coreMaterial,
  createPaintedBurst,
  MAGIC_GLOW,
  releasePaintedBurst,
  setUniform,
  updatePaintedBurst,
} from './paintedBolt';
import { lightPool, SAP_LIGHT, sapVeins } from './paintedGlow';
import {
  addStroke,
  boltCoreMaterial,
  boltRandom,
  boltSheathMaterial,
  clearBolt,
  jaggedPath,
} from './paintedLightning';
import {
  crystalClusterGeometry,
  MAGIC_TONES,
  paintedSolidMaterial,
  paintedStyle,
  rootArchGeometry,
} from './paintedMagic';
import { lavaCrackTexture, rockChunkGeometry, rockChunkMaterial } from './paintedRock';

/**
 * Efectos pintados de un momento (prueba, ver `paintedMagic.ts`): rayos y estallidos que no
 * dependen de un conjuro vivo. Los mueve `EffectsView` en cada cuadro y se quitan solos.
 */
/** Cuántos rayos terminados se guardan para volver a usarlos. */
const FREE_LIGHTNING = 8;

interface Item {
  readonly object: THREE.Object3D;
  /** Avanza el efecto; falso cuando terminó. */
  readonly step: (delta: number, time: number) => boolean;
  /** Qué hacer al terminar en vez de liberarlo (devolverlo a una reserva). */
  readonly release?: (object: THREE.Object3D) => void;
}

/** El anillo de la onda de choque: ancho por fuera y fino por dentro, acostado en el suelo. */
const shockGeometry = shared(new THREE.RingGeometry(0.72, 1, 64, 1).rotateX(-Math.PI / 2));

/** Un cuadrado acostado en el suelo, para las grietas. */
const flatQuad = shared(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2));
/** Una nube de polvo: esfera baja que hierve con el pincel de humo. */
const puffGeometry = shared(new THREE.SphereGeometry(1, 14, 10));
/** La lava de las grietas al enfriarse (sin pasar del blanco: la escena se expone fuerte). */
const WHITE_LAVA = new THREE.Color('#ffe9a8').multiplyScalar(0.8);
const HOT_LAVA = new THREE.Color('#ff6a1f').multiplyScalar(0.7);
const COOL_LAVA = new THREE.Color('#2a1a16');

/** Los tres colores de unas grietas al enfriarse: recién abiertas, calientes y frías. */
export interface CrackTones {
  readonly white: THREE.Color;
  readonly hot: THREE.Color;
  readonly cool: THREE.Color;
}
const LAVA_TONES: CrackTones = { white: WHITE_LAVA, hot: HOT_LAVA, cool: COOL_LAVA };

/** Cuánto dura un rayo: parpadea y se adelgaza hasta desaparecer. */
const BOLT_SECONDS = 0.38;
/** Cada cuántos segundos el rayo cambia de forma (el parpadeo de un rayo de verdad). */
const REJAG_SECONDS = 0.06;

export class PaintedFx {
  private items: Item[] = [];
  /**
   * Rayos terminados, listos para volver a usarse: cada rayo son 8 tubos y 2 materiales, y la
   * Tormenta lanza varios por segundo en una pelea de 6.
   */
  private freeBolts: {
    group: THREE.Group;
    core: THREE.ShaderMaterial;
    sheath: THREE.ShaderMaterial;
  }[] = [];
  private time = 0;

  constructor(private readonly scene: THREE.Scene) {}

  /** Lo que queda de la micro‑pausa del golpe: mientras dura, la magia se queda quieta. */
  private pause = 0;

  /**
   * La micro‑pausa de un golpe grande: la magia se congela una fracción de segundo justo al
   * chocar, y el golpe se siente pesado. Solo lo dibujado: la partida sigue igual.
   */
  hitstop(seconds: number): void {
    this.pause = Math.max(this.pause, seconds);
  }

  update(delta: number): void {
    const frozen = this.pause > 0;
    this.pause = Math.max(0, this.pause - delta);
    const step = frozen ? 0 : delta;
    this.time += step;
    this.items = this.items.filter((item) => {
      if (item.step(step, this.time)) return true;
      if (item.release) {
        item.release(item.object);
        return false;
      }
      item.object.removeFromParent();
      disposeTree(item.object);
      return false;
    });
  }

  /** Pone en la escena un efecto propio, que avanza con `step` hasta que devuelva falso. */
  play(object: THREE.Object3D, step: (delta: number, time: number) => boolean): void {
    this.scene.add(object);
    this.items.push({ object, step });
  }

  /**
   * Una animación cuadro a cuadro (video pintado convertido en hoja) de `size` metros de ancho,
   * de pie en `at`. Se quita sola al terminar; si es de loop, dura `seconds`.
   */
  flipbook(sheet: FlipbookSheet, at: Vec2, size: number, seconds = 0): void {
    const mesh = createFlipbook(sheet, size);
    mesh.position.set(at.x, 0, at.z);
    this.scene.add(mesh);
    let age = 0;
    this.items.push({
      object: mesh,
      step: (delta) => {
        age += delta;
        if (sheet.loop) {
          setFlipbookTime(mesh, sheet, age);
          // Las de loop se apagan en el último cuarto de segundo.
          setUniform(
            mesh.material as THREE.ShaderMaterial,
            'uOpacity',
            Math.min(1, (seconds - age) / 0.25),
          );
          return age < seconds;
        }
        return setFlipbookTime(mesh, sheet, age);
      },
    });
  }

  /**
   * La onda de choque: un anillo pintado que corre por el suelo desde `at` hasta `radius` en un
   * tercio de segundo, frenando, y se deshace en pinceladas.
   */
  shockwave(element: ElementId, at: Vec2, radius: number): void {
    const material = new THREE.MeshBasicMaterial({
      color: new THREE.Color(MAGIC_TONES[element][1]).multiplyScalar(0.5),
      alphaMap: brushTexture('humo'),
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(shockGeometry, material);
    mesh.position.set(at.x, 0.07, at.z);
    mesh.rotation.y = Math.random() * Math.PI * 2;
    mesh.renderOrder = 1;
    this.scene.add(mesh);
    let age = 0;
    this.items.push({
      object: mesh,
      step: (delta) => {
        age += delta;
        const t = Math.min(1, age / 0.45);
        const grow = 1 - (1 - t) ** 3;
        mesh.scale.setScalar(Math.max(0.01, radius * (0.15 + grow * 0.85)));
        material.opacity = (1 - t) ** 1.5;
        return t < 1;
      },
    });
  }

  /**
   * Pedazos de roca que salen volando desde `at` en arcos, giran, pican una vez en el suelo,
   * se quedan un momento y se hunden. `power` es la velocidad con que salen (m/s).
   */
  debris(at: Vec2, y: number, count: number, size: number, power: number): void {
    const group = new THREE.Group();
    group.position.set(at.x, 0, at.z);
    const seed = Math.random() * 100;
    interface Chunk {
      readonly mesh: THREE.Mesh;
      readonly velocity: THREE.Vector3;
      readonly spin: THREE.Vector3;
      readonly radius: number;
      bounced: boolean;
    }
    const chunks: Chunk[] = [];
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(rockChunkGeometry(i), rockChunkMaterial());
      const radius = size * (0.5 + random(seed + i) * 0.7);
      mesh.scale.setScalar(radius);
      mesh.position.set(0, y, 0);
      mesh.castShadow = true;
      const angle = (i / count) * Math.PI * 2 + random(seed + i + 3) * 0.8;
      const out = power * (0.45 + random(seed + i + 5) * 0.55);
      const velocity = new THREE.Vector3(
        Math.cos(angle) * out,
        power * (0.6 + random(seed + i + 7) * 0.7),
        Math.sin(angle) * out,
      );
      const spin = new THREE.Vector3(
        random(seed + i + 9) * 12 - 6,
        random(seed + i + 11) * 12 - 6,
        random(seed + i + 13) * 12 - 6,
      );
      group.add(mesh);
      chunks.push({ mesh, velocity, spin, radius, bounced: false });
    }
    this.scene.add(group);
    let age = 0;
    const settle = 1.5;
    const end = settle + 0.5;
    this.items.push({
      object: group,
      step: (delta) => {
        age += delta;
        for (const chunk of chunks) {
          const { mesh, velocity, spin } = chunk;
          const floor = chunk.radius * 0.6;
          if (age < settle && (velocity.lengthSq() > 0 || mesh.position.y > floor)) {
            velocity.y -= 24 * delta;
            mesh.position.addScaledVector(velocity, delta);
            mesh.rotation.x += spin.x * delta;
            mesh.rotation.y += spin.y * delta;
            mesh.rotation.z += spin.z * delta;
            if (mesh.position.y < floor) {
              mesh.position.y = floor;
              if (chunk.bounced) {
                velocity.set(0, 0, 0);
                spin.set(0, 0, 0);
              } else {
                // Pica una vez: rebota bajo y frena.
                chunk.bounced = true;
                velocity.set(velocity.x * 0.35, -velocity.y * 0.25, velocity.z * 0.35);
                spin.multiplyScalar(0.4);
              }
            }
          }
          // Al final se hunden en el suelo.
          if (age > settle) mesh.position.y = floor - ((age - settle) / 0.5) * chunk.radius * 1.4;
        }
        return age < end;
      },
    });
  }

  /**
   * Grietas de lava en el suelo: se abren de golpe desde el centro, brillan y se enfrían de
   * amarillo a rojo y a piedra quemada en `seconds`.
   */
  lavaCracks(at: Vec2, radius: number, seconds: number, tones: CrackTones = LAVA_TONES): void {
    const material = new THREE.MeshBasicMaterial({
      map: lavaCrackTexture(),
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -8,
    });
    const mesh = new THREE.Mesh(flatQuad, material);
    mesh.position.set(at.x, 0.045, at.z);
    mesh.rotation.y = Math.random() * Math.PI * 2;
    mesh.renderOrder = 1;
    this.scene.add(mesh);
    let age = 0;
    this.items.push({
      object: mesh,
      step: (delta) => {
        age += delta;
        const t = age / seconds;
        // Se abren en 0,15 s, como la piedra que revienta.
        mesh.scale.setScalar(radius * 2 * Math.min(1, 0.3 + (age / 0.15) * 0.7));
        // La lava se enfría: amarillo, naranjo, rojo y piedra quemada.
        const heat = Math.max(0, 1 - t * 1.6);
        material.color
          .copy(tones.cool)
          .lerp(tones.hot, heat)
          .lerp(tones.white, Math.max(0, 1 - age / 0.25));
        material.opacity = t < 0.7 ? 1 : Math.max(0, (1 - t) / 0.3);
        return t < 1;
      },
    });
  }

  /** Un anillo de polvo y humo que corre bajo por el suelo desde `at` hasta `radius`. */
  dustRing(at: Vec2, radius: number): void {
    const group = new THREE.Group();
    group.position.set(at.x, 0, at.z);
    const noise = brushTexture('humo');
    interface Puff {
      readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
      readonly angle: number;
      readonly grow: number;
    }
    const puffs: Puff[] = [];
    const count = 12;
    for (let i = 0; i < count; i++) {
      const material = coreMaterial('brasa');
      setUniform(material, 'uNoise', noise);
      setUniform(material, 'uHeat', 0);
      setUniform(material, 'uBoil', 0.8);
      setUniform(material, 'uSeed', i * 1.7);
      (material.uniforms.uSmoke?.value as THREE.Color | undefined)?.set('#4a3e3a');
      const mesh = new THREE.Mesh(puffGeometry, material);
      group.add(mesh);
      puffs.push({
        mesh,
        angle: (i / count) * Math.PI * 2 + random(i) * 0.4,
        grow: 0.7 + random(i + 4) * 0.6,
      });
    }
    this.scene.add(group);
    let age = 0;
    const life = 1.3;
    this.items.push({
      object: group,
      step: (delta, time) => {
        age += delta;
        const t = Math.min(1, age / life);
        const out = 1 - (1 - t) ** 3;
        for (const puff of puffs) {
          const r = radius * (0.25 + out * 0.75);
          puff.mesh.position.set(
            Math.cos(puff.angle) * r,
            0.25 + t * 0.6,
            Math.sin(puff.angle) * r,
          );
          puff.mesh.scale.set(
            radius * 0.16 * puff.grow * (0.6 + t * 0.8),
            radius * 0.1 * puff.grow * (0.6 + t * 0.8),
            radius * 0.16 * puff.grow * (0.6 + t * 0.8),
          );
          setUniform(puff.mesh.material, 'uTime', time);
          setUniform(puff.mesh.material, 'uFade', (1 - t) * 0.6);
        }
        return t < 1;
      },
    });
  }

  /** Un estallido pintado de un elemento, apoyado a `y` metros del suelo. */
  burst(element: ElementId, at: Vec2, y: number, size: number): void {
    const object = createPaintedBurst(element, size);
    object.position.set(at.x, y, at.z);
    this.scene.add(object);
    this.items.push({
      object,
      step: (delta, time) => updatePaintedBurst(object, delta, time),
      release: releasePaintedBurst,
    });
  }

  /**
   * Espinas pintadas que revientan el suelo en `at`: salen de golpe inclinadas hacia afuera,
   * se quedan un momento y se hunden. Con la luz de Raíz, la savia de las vetas se enciende al
   * brotar y se apaga, y el suelo se tiñe de verde un instante (`poolSize` metros de ancho).
   */
  thorns(at: Vec2, radius: number, poolSize = radius * 3): void {
    const group = new THREE.Group();
    group.position.set(at.x, 0, at.z);
    const lit = paintedStyle.glow;
    const material = paintedSolidMaterial({
      base: '#4e3822',
      rim: '#7fe07a',
      rimStrength: lit ? 1.6 : 1.2,
      // La corteza lleva el pincel de hojas: vetas pintadas y no un color plano.
      map: brushTexture('hojas'),
      ...(lit ? sapVeins(SAP_LIGHT, 1.4) : {}),
    });
    const light = lit ? lightPool(new THREE.Color(SAP_LIGHT).multiplyScalar(0.5), poolSize) : null;
    if (light) group.add(light);
    const count = 6;
    const seed = Math.random() * 100;
    for (let i = 0; i < count; i++) {
      const thorn = new THREE.Mesh(rootArchGeometry(i), material);
      const angle = (i / count) * Math.PI * 2 + random(seed + i) * 0.6;
      const out = radius * (0.25 + random(seed + i + 9) * 0.45);
      thorn.position.set(Math.cos(angle) * out, 0, Math.sin(angle) * out);
      // De espaldas al centro, para que se abran como una flor de espinas.
      thorn.rotation.set(0, -angle + Math.PI / 2, 0);
      thorn.userData.height = 1.2 + random(seed + i + 3) * 0.9;
      thorn.userData.thick = 0.8 + random(seed + i + 6) * 0.5;
      thorn.scale.setScalar(0.001);
      thorn.castShadow = true;
      group.add(thorn);
    }
    this.scene.add(group);
    let age = 0;
    this.items.push({
      object: group,
      step: (delta) => {
        age += delta;
        // Sale en 0,08 s (con un poco de rebote), espera y se hunde.
        const rise =
          age < 0.08 ? age / 0.08 : 1 + Math.sin(Math.min(1, (age - 0.08) / 0.12) * Math.PI) * 0.08;
        const sink = age > 0.45 ? Math.max(0, 1 - (age - 0.45) / 0.25) : 1;
        const grow = rise * sink;
        for (const thorn of group.children) {
          const thick = thorn.userData.thick as number | undefined;
          if (!thick) continue;
          thorn.scale.set(thick, Math.max(0.001, (thorn.userData.height as number) * grow), thick);
        }
        if (light) {
          // La savia arde al brotar y se apaga mientras se hunden.
          material.emissiveIntensity = 1.4 * (1 + 1.2 * Math.exp(-age * 8)) * sink;
          light.material.opacity = Math.min(1, age / 0.06) * sink;
        }
        return age < 0.7;
      },
    });
  }

  /**
   * Cristales de hielo pintados que brotan del suelo en un círculo de `radius`: salen de golpe,
   * se quedan `hold` segundos y se hunden derritiéndose.
   */
  crystals(at: Vec2, radius: number, count: number, hold = 0.9): void {
    const group = new THREE.Group();
    group.position.set(at.x, 0, at.z);
    const material = paintedSolidMaterial({
      base: '#7fb6dc',
      rim: '#e8f8ff',
      rimStrength: 1.1,
      glow: '#1c3a5a',
      map: brushTexture('agua'),
    });
    const seed = Math.random() * 100;
    for (let i = 0; i < count; i++) {
      const crystal = new THREE.Mesh(crystalClusterGeometry(), material);
      const angle = random(seed + i) * Math.PI * 2;
      // Más juntos hacia el centro, como si el frío saliera de ahí.
      const out = radius * Math.sqrt(random(seed + i + 9)) * 0.9;
      crystal.position.set(Math.cos(angle) * out, 0, Math.sin(angle) * out);
      // Se inclinan hacia afuera.
      crystal.rotation.set(
        Math.sin(angle) * 0.35,
        random(seed + i + 4) * 6,
        -Math.cos(angle) * 0.35,
      );
      crystal.userData.size = 0.7 + random(seed + i + 3) * 0.8 * (1 - out / radius);
      crystal.userData.delay = (out / radius) * 0.12;
      crystal.scale.setScalar(0.001);
      crystal.castShadow = true;
      group.add(crystal);
    }
    this.scene.add(group);
    let age = 0;
    const end = 0.2 + hold + 0.35;
    this.items.push({
      object: group,
      step: (delta) => {
        age += delta;
        for (const crystal of group.children) {
          const local = age - (crystal.userData.delay as number);
          const rise =
            local <= 0
              ? 0
              : Math.min(1, local / 0.12) *
                (1 + Math.sin(Math.min(1, local / 0.25) * Math.PI) * 0.1);
          const sink = age > end - 0.35 ? Math.max(0, (end - age) / 0.35) : 1;
          crystal.scale.setScalar(Math.max(0.001, (crystal.userData.size as number) * rise * sink));
        }
        return age < end;
      },
    });
  }

  /**
   * Un rayo pintado de `from` a `to` (ver `paintedLightning.ts`): un trazo quebrado con centro
   * blanco y vaina azul, con dos ramas, que cambia de forma varias veces mientras dura, parpadea
   * una vez y se adelgaza al apagarse.
   */
  lightning(from: Vec2, to: Vec2, fromY = 1.3, toY = 1.2, width = 1): void {
    // Un rayo terminado vuelve a usarse con sus mallas y materiales (ver `freeBolts`).
    const reused = this.freeBolts.pop();
    const group = reused?.group ?? new THREE.Group();
    const core = reused?.core ?? boltCoreMaterial();
    const sheath = reused?.sheath ?? boltSheathMaterial();
    clearBolt(group);
    group.visible = true;
    this.scene.add(group);
    const start = new THREE.Vector3(from.x, fromY, from.z);
    const end = new THREE.Vector3(to.x, toY, to.z);
    const length = start.distanceTo(end);
    const segments = Math.max(4, Math.min(14, Math.round(length * 1.1)));
    const spread = Math.min(0.55, 0.15 + length * 0.04);
    let age = 0;
    let sinceJag = REJAG_SECONDS;
    let seed = Math.random() * 1000;
    // Cada salto nuevo del rayo da un golpe de luz que se apaga enseguida, como un relámpago.
    let pulse = 1;
    const rebuild = (width: number) => {
      clearBolt(group);
      const main = jaggedPath(start, end, segments, spread, seed);
      // Un leve arco hacia arriba, como una descarga que salta de un punto a otro.
      main.forEach((point, i) => {
        point.y += Math.sin((i / segments) * Math.PI) * Math.min(0.5, length * 0.05);
      });
      addStroke(group, main, 0.09 * width, 0.2, core, sheath);
      // Un hilo más fino que se cruza con el trazo: los rayos de verdad nunca son una sola línea.
      const strand = jaggedPath(start, end, segments, spread * 0.8, seed + 7);
      addStroke(group, strand, 0.035 * width, 0.3, core, sheath, 1.8);
      // Dos ramas que salen del trazo y se pierden a un lado.
      const side = new THREE.Vector3()
        .subVectors(end, start)
        .normalize()
        .cross(new THREE.Vector3(0, 1, 0));
      for (let b = 0; b < 2; b++) {
        const at = main[Math.round(segments * (0.3 + b * 0.3))] ?? start;
        const tip = at
          .clone()
          .addScaledVector(side, (b === 0 ? 1 : -1) * (0.6 + boltRandom(seed + b) * 0.7))
          .add(new THREE.Vector3(0, -0.2 - boltRandom(seed + b + 5) * 0.6, 0));
        const branch = jaggedPath(at, tip, 3, 0.15, seed + 17 + b);
        addStroke(group, branch, 0.04 * width, 0.8, core, sheath);
      }
    };
    this.items.push({
      object: group,
      release: () => {
        group.removeFromParent();
        if (this.freeBolts.length < FREE_LIGHTNING) this.freeBolts.push({ group, core, sheath });
        else disposeTree(group);
      },
      step: (delta, time) => {
        age += delta;
        sinceJag += delta;
        const t = age / BOLT_SECONDS;
        // Se apaga un instante y vuelve por otro camino.
        group.visible = !(t > 0.3 && t < 0.38);
        setUniform(core, 'uTime', time);
        setUniform(sheath, 'uTime', time);
        setUniform(sheath, 'uFade', 1 - t * t);
        pulse = Math.max(0, pulse - delta * 14);
        setUniform(core, 'uGlow', MAGIC_GLOW.tormenta * (0.45 + pulse * 0.5) * (1 - t * 0.5));
        if (sinceJag >= REJAG_SECONDS) {
          sinceJag = 0;
          pulse = 1;
          seed += 31;
          rebuild(width * Math.max(0.25, 1 - t * t));
        }
        return t < 1;
      },
    });
  }
}

/** Un número fijo entre 0 y 1 por semilla. */
function random(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}
