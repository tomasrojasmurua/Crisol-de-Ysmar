import {
  type Drown,
  type ElementId,
  type FireRain,
  type Portal,
  type Pyre,
  type SpellId,
  type Strike,
  type Sweeper,
  type ThornRing,
  TICK_RATE,
  type Trap,
  type Wall,
} from '@crisol/core';
import * as THREE from 'three';
import { createGlowTexture } from './arena/textures';
import { shared } from './dispose';
import type { Particles } from './Particles';
import { brushTexture, createPaintedBolt, updatePaintedBolt } from './paintedBolt';
import { createPaintedCauldron, isPaintedCauldron, updatePaintedCauldron } from './paintedCauldron';
import { createPaintedDrown, isPaintedDrown, updatePaintedDrown } from './paintedDrown';
import { createPaintedGeyser, isPaintedGeyser, updatePaintedGeyser } from './paintedGeyser';
import { EMBER_SAP_LIGHT, flowSap, sapVeins } from './paintedGlow';
import { MAGIC_TONES, paintedSolidMaterial, paintedStyle, rootArchGeometry } from './paintedMagic';
import { createPaintedPyre, isPaintedPyre, updatePaintedPyre } from './paintedPyre';
import { lavaRockMaterial, meteorRockGeometry } from './paintedRock';
import { createPaintedSpear, isPaintedSpear, updatePaintedSpear } from './paintedSpear';
import { createPaintedTornado, isPaintedTornado, updatePaintedTornado } from './paintedTornado';
import { createPaintedTrap, isPaintedTrap, updatePaintedTrap } from './paintedTrap';
import { createPaintedWave, paintedWaveOf, updatePaintedWave } from './paintedWave';
import { elementColor, glow } from './palette';
import { flowTexture, type GreatArt, greatTexture } from './vfxTextures';

const FIRE = elementColor('brasa');
const STORM = elementColor('tormenta');
const WATER = elementColor('marea');
const ROOT = elementColor('raiz');
const SHADOW = elementColor('umbra');
const ICE = new THREE.Color('#bfe6ff');
const LIGHTNING = new THREE.Color('#e9f6ff');
const MAGMA = new THREE.Color('#ff5a1f');
const BLOSSOM = new THREE.Color('#ff9ad0');

type Position = { x: number; z: number };

const discGeometry = new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2);
const ringGeometry = new THREE.RingGeometry(0.9, 1, 56).rotateX(-Math.PI / 2);
const planeGeometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5);
const spikeGeometry = new THREE.ConeGeometry(0.16, 1, 5).translate(0, 0.5, 0);
const glowTexture = createGlowTexture();
/** Un cuadrado acostado en el suelo, para pintar una imagen de hechizo. */
const artPlane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

function additive(color: THREE.Color, opacity: number): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    forceSinglePass: true,
  });
}

/** Un trazo de tinta: color plano y mezcla normal, sin sumar luz (para la magia pintada). */
function inked(color: THREE.Color, opacity: number): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    // La escena se expone fuerte (1,7): un color plano sin bajar se quema a blanco.
    color: color.clone().multiplyScalar(0.45),
    transparent: true,
    opacity,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
  });
}

function halo(color: THREE.Color, size: number): THREE.Sprite {
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTexture,
      color,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
    }),
  );
  sprite.scale.setScalar(size);
  return sprite;
}

/**
 * La imagen propia de un Gran hechizo como sprite aditivo de su color. `center` es el punto
 * de la imagen que queda en la posición del sprite (0,5 / 0 = apoyada en el suelo).
 */
export function artSprite(
  art: GreatArt,
  color: THREE.Color,
  size: number,
  center: readonly [number, number] = [0.5, 0.5],
): THREE.Sprite {
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: greatTexture(art),
      color,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
    }),
  );
  sprite.center.set(center[0], center[1]);
  sprite.scale.setScalar(size);
  return sprite;
}

const fade = (ticksLeft: number, durationTicks: number): number =>
  Math.min(1, ticksLeft / 15, (durationTicks - ticksLeft + 1) / 6);

// ---------- Golpes con aviso: Géiser, Meteoro, Hervidero, Era de hielo, Abismo, Lanza ----------

/** El color del aviso de cada golpe. */
function strikeColor(spell: SpellId): THREE.Color {
  switch (spell) {
    case 'meteor':
      return FIRE;
    case 'cauldron':
      return MAGMA;
    case 'iceAge':
      return ICE;
    case 'abyss':
      return SHADOW;
    case 'skySpear':
      return LIGHTNING;
    default:
      return WATER;
  }
}

/** El elemento de cada golpe, para pintar su aviso con sus tonos. */
function strikeElement(spell: SpellId): ElementId {
  switch (spell) {
    case 'meteor':
    case 'cauldron':
      return 'brasa';
    case 'abyss':
      return 'umbra';
    case 'skySpear':
      return 'tormenta';
    default:
      return 'marea';
  }
}

/** El aviso en el suelo: un círculo (o una franja) que se llena hasta que cae el golpe. */
export function createStrike(strike: Strike): THREE.Object3D {
  // Pintada, la Lanza del cielo arma una nube de tormenta sobre la franja (ver `paintedSpear.ts`).
  if (strike.payload.spell === 'skySpear' && strike.line && paintedStyle.on) {
    const spear = createPaintedSpear(strike);
    spear.userData.lastTime = -1;
    return spear;
  }
  // Pintado, el Géiser moja el suelo y revienta en una columna de agua (ver `paintedGeyser.ts`).
  if (strike.payload.spell === 'geyser' && paintedStyle.on) return createPaintedGeyser(strike);
  // Pintado, el Hervidero es un pozo que se calienta y hierve (ver `paintedCauldron.ts`).
  if (strike.payload.spell === 'cauldron' && paintedStyle.on) return createPaintedCauldron(strike);
  const color = strikeColor(strike.payload.spell);
  const group = new THREE.Group();
  group.position.set(strike.pos.x, 0.05, strike.pos.z);
  if (strike.line) {
    // Una franja que sale de los pies de quien la lanzó.
    group.rotation.y = Math.atan2(strike.line.dir.x, strike.line.dir.z);
    const edge = new THREE.Mesh(planeGeometry, additive(glow(color, 0.8), 0.18));
    edge.scale.set(strike.radius * 2, 1, strike.line.length);
    const fill = new THREE.Mesh(planeGeometry, additive(glow(STORM, 1.2), 0.2));
    fill.scale.set(strike.radius * 2, 1, 0.01);
    group.add(edge, fill);
    group.userData.fill = fill;
    group.userData.length = strike.line.length;
    return group;
  }
  // Pintado, el aviso es tinta del color del elemento y no una luz blanca: se lee igual, sin
  // quemarse con el resplandor.
  const ring = new THREE.Mesh(
    ringGeometry,
    paintedStyle.on
      ? inked(new THREE.Color(MAGIC_TONES[strikeElement(strike.payload.spell)][1]), 0.85)
      : additive(glow(color, 1.8), 0.8),
  );
  ring.scale.setScalar(strike.radius);
  const fill = new THREE.Mesh(
    discGeometry,
    paintedStyle.on
      ? inked(new THREE.Color(MAGIC_TONES[strikeElement(strike.payload.spell)][0]), 0.15)
      : additive(glow(color, 1.2), 0.15),
  );
  fill.scale.setScalar(strike.radius);
  group.add(ring, fill);
  group.userData.fill = fill;
  if (strike.payload.spell === 'abyss') {
    // El remolino del abismo pintado en el suelo; gira con el aviso y crece hasta el golpe.
    const art = new THREE.Mesh(artPlane, additive(glow(SHADOW, 1.6), 0.3));
    (art.material as THREE.MeshBasicMaterial).map = greatTexture('abismo');
    art.position.y = 0.02;
    group.add(art);
    group.userData.art = art;
  }
  if (strike.payload.spell === 'meteor' && paintedStyle.on) {
    // Pintada, cae una roca de basalto con lava en las vetas, envuelta en su cola de fuego.
    const rock = createPaintedBolt('brasa', 1.25, { pool: false });
    const parts = rock.userData.bolt as { core: THREE.Object3D } | undefined;
    // Sin la bola de fuego del centro: ahí va la roca, que se ve.
    if (parts) parts.core.visible = false;
    const stone = new THREE.Mesh(meteorRockGeometry(), lavaRockMaterial());
    stone.scale.setScalar(1.05);
    stone.castShadow = true;
    rock.add(stone);
    rock.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 0, 1),
      new THREE.Vector3(6, -22, 0).normalize(),
    );
    rock.userData.painted = true;
    rock.userData.stone = stone;
    group.add(rock);
    group.userData.rock = rock;
  } else if (strike.payload.spell === 'meteor') {
    // La roca que cae, cada vez más cerca y más brillante.
    const rock = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.9, 1),
      new THREE.MeshStandardMaterial({
        color: '#2b1a12',
        emissive: FIRE,
        emissiveIntensity: 0.8,
        flatShading: true,
      }),
    );
    rock.add(halo(glow(FIRE, 1.8), 4));
    group.add(rock);
    group.userData.rock = rock;
  }
  return group;
}

const rockAt = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const FORWARD = new THREE.Vector3(0, 0, 1);
/** Hacia dónde cae el meteoro (de arriba a la izquierda hacia el punto). */
const FALL = new THREE.Vector3(6, -22, 0).normalize();

export function updateStrike(
  view: THREE.Object3D,
  strike: Strike,
  time: number,
  particles: Particles,
): void {
  const progress = 1 - strike.ticksLeft / strike.delayTicks;
  if (isPaintedSpear(view)) {
    const last = view.userData.lastTime as number;
    const delta = last < 0 ? 0 : Math.max(0, time - last);
    view.userData.lastTime = time;
    updatePaintedSpear(view, progress, time, delta, particles);
    return;
  }
  if (isPaintedGeyser(view)) {
    updatePaintedGeyser(view, progress, time, particles);
    return;
  }
  if (isPaintedCauldron(view)) {
    updatePaintedCauldron(view, progress, time, particles);
    return;
  }
  const fill = view.userData.fill as THREE.Mesh;
  const material = fill.material as THREE.MeshBasicMaterial;
  material.opacity = strike.line ? 0.12 + 0.25 * progress : 0.15 + 0.35 * progress;
  const spell = strike.payload.spell;
  if (strike.line) {
    const length = view.userData.length as number;
    fill.scale.z = Math.max(0.01, length * progress);
    if (Math.random() < 0.5) {
      const t = Math.random() * length;
      const dir = strike.line.dir;
      particles.emit({
        x: strike.pos.x + dir.x * t,
        y: 0.2,
        z: strike.pos.z + dir.z * t,
        vy: 2 + progress * 4,
        color: glow(LIGHTNING, 1.8),
        life: 0.25,
        size: 0.3,
      });
    }
    return;
  }
  fill.scale.setScalar(strike.radius * Math.max(0.05, progress));
  view.rotation.y = time * (spell === 'abyss' ? -3 : 2);
  const rock = view.userData.rock as THREE.Object3D | undefined;
  if (rock) {
    rock.position.set(-6 * (1 - progress), 0.6 + 22 * (1 - progress), 0);
    if (rock.userData.painted) {
      // El aviso gira; la bola no: se deshace el giro para que caiga derecha.
      rock.position.applyAxisAngle(UP, -view.rotation.y);
      rock.quaternion.setFromUnitVectors(
        FORWARD,
        FALL.clone().applyAxisAngle(UP, -view.rotation.y),
      );
      updatePaintedBolt(rock, time);
      const stone = rock.userData.stone as THREE.Object3D | undefined;
      // La roca gira sobre sí misma mientras cae.
      if (stone) stone.rotation.set(time * 2.3, time * 1.7, 0);
    } else rock.rotation.set(time * 3, time * 2, 0);
    // La cola de fuego: lenguas de llama que la roca va soltando al caer.
    rock.getWorldPosition(rockAt);
    for (let i = 0; i < 2; i++) {
      particles.emit({
        x: rockAt.x + (Math.random() - 0.5) * 0.8,
        y: rockAt.y + (Math.random() - 0.5) * 0.8,
        z: rockAt.z + (Math.random() - 0.5) * 0.8,
        vy: 4,
        color: glow(FIRE, 2),
        life: 0.5,
        size: 1.1,
        shape: 'ember',
      });
    }
  }
  const art = view.userData.art as THREE.Mesh | undefined;
  if (art) {
    art.scale.setScalar(strike.radius * 2.3 * Math.max(0.1, progress));
    (art.material as THREE.MeshBasicMaterial).opacity = 0.3 + 0.6 * progress;
  }
  const color = spell === 'cauldron' && Math.random() < 0.5 ? WATER : strikeColor(spell);
  if (Math.random() < 0.4 + progress) {
    const angle = Math.random() * Math.PI * 2;
    const r = Math.random() * strike.radius;
    const inward = spell === 'abyss' ? -1.5 : 0;
    particles.emit({
      x: strike.pos.x + Math.cos(angle) * r,
      y: 0.1,
      z: strike.pos.z + Math.sin(angle) * r,
      vx: Math.cos(angle) * inward,
      vy: spell === 'iceAge' ? 0.3 : 0.8 + progress * 2,
      vz: Math.sin(angle) * inward,
      color: glow(color, 1.6),
      life: 0.4,
      size: spell === 'cauldron' ? 0.45 : 0.35,
    });
  }
}

// ---------- Lo que avanza solo: Huracán, Orbe errático y Maremoto ----------

export function createSweeper(sweeper: Sweeper): THREE.Object3D {
  if (sweeper.mode === 'wave' && paintedStyle.on) {
    // Pintado, el Maremoto es una ola de verdad que se curva y rompe (ver `paintedWave.ts`).
    const wave = createPaintedWave(sweeper);
    wave.rotation.y = Math.atan2(sweeper.velocity.x, sweeper.velocity.z);
    return wave;
  }
  // Pintado, el Huracán es un embudo de viento y agua con volumen (ver `paintedTornado.ts`).
  if (sweeper.mode === 'tornado' && paintedStyle.on) return createPaintedTornado(sweeper);
  const group = new THREE.Group();
  if (sweeper.mode === 'tornado') {
    // Un embudo de viento que gira: anillos que se ensanchan hacia arriba, abiertos y tenues.
    // Por cada anillo corre el trazo de la tormenta, así el viento se ve pasar.
    const flow = flowTexture('tormenta');
    group.userData.flow = flow;
    for (let i = 0; i < 7; i++) {
      const t = i / 6;
      const material = additive(glow(i % 2 === 0 ? STORM : ICE, 1.6), 0.6 - t * 0.25);
      material.map = flow;
      const band = new THREE.Mesh(
        new THREE.TorusGeometry(
          0.3 + t * sweeper.radius * 1.3,
          0.08 + t * 0.1,
          6,
          24,
          Math.PI * 1.4,
        ),
        material,
      );
      band.rotation.x = Math.PI / 2;
      band.position.y = 0.2 + t * 3.6;
      band.userData.twist = 6 - t * 3;
      group.add(band);
    }
  } else if (sweeper.mode === 'orb' && paintedStyle.on) {
    // Pintado, el orbe es una bola de rayo que hierve, con su cola de chispas.
    const orb = createPaintedBolt('tormenta', sweeper.radius * 0.75);
    orb.position.y = 1.4;
    group.add(orb);
    group.userData.orb = orb;
  } else if (sweeper.mode === 'orb') {
    const core = new THREE.Mesh(
      new THREE.IcosahedronGeometry(sweeper.radius * 0.7, 2),
      new THREE.MeshBasicMaterial({ color: glow(LIGHTNING, 1.2) }),
    );
    core.position.y = 1.4;
    const shell = new THREE.Mesh(
      new THREE.IcosahedronGeometry(sweeper.radius * 1.6, 1),
      additive(glow(STORM, 1), 0.25),
    );
    shell.position.y = 1.4;
    shell.userData.spin = 4;
    const glowSprite = halo(glow(STORM, 0.5), 1.8);
    glowSprite.position.y = 1.4;
    group.add(core, shell, glowSprite);
  } else if (sweeper.mode === 'bird') {
    // Un ave de fuego: cuerpo encendido y dos alas que aletean.
    const body = new THREE.Mesh(
      new THREE.ConeGeometry(0.28, 1.1, 6).rotateX(Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: glow(FIRE, 2.2) }),
    );
    body.position.y = 1.6;
    group.add(body);
    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(
        new THREE.PlaneGeometry(1.3, 0.6).translate(side * 0.65, 0, 0).rotateX(-Math.PI / 2),
        additive(glow(side < 0 ? FIRE : MAGMA, 1.6), 0.75),
      );
      wing.position.y = 1.6;
      wing.userData.flap = side;
      group.add(wing);
    }
    const light = halo(glow(FIRE, 0.7), 2.4);
    light.position.y = 1.6;
    group.add(light);
  } else if (sweeper.mode === 'stampede') {
    // Una fila de bestias de raíz y piedra que cargan juntas.
    const hide = new THREE.MeshStandardMaterial({ color: '#4a3a26', roughness: 0.9 });
    const moss = new THREE.MeshStandardMaterial({
      color: '#3f6a2a',
      emissive: ROOT,
      emissiveIntensity: 0.25,
    });
    const count = 4;
    for (let i = 0; i < count; i++) {
      const beast = new THREE.Group();
      const torso = new THREE.Mesh(new THREE.DodecahedronGeometry(0.45, 0), hide);
      torso.scale.set(0.9, 0.7, 1.3);
      torso.position.y = 0.55;
      const back = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.6, 5), moss);
      back.position.set(0, 0.95, -0.1);
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.45, 5).rotateX(Math.PI / 2), hide);
      horn.position.set(0, 0.7, 0.7);
      beast.add(torso, back, horn);
      beast.position.x = ((i / (count - 1)) * 2 - 1) * sweeper.halfWidth;
      beast.scale.setScalar(1.4);
      beast.userData.gallop = i;
      group.add(beast);
    }
  } else if (sweeper.mode === 'soulTide') {
    // Una ola de almas: un velo violeta con caras pálidas que se arrastran.
    const veil = new THREE.Mesh(
      new THREE.CylinderGeometry(1, 1, sweeper.radius * 2, 16, 1, true, 0, Math.PI),
      additive(glow(SHADOW, 1.1), 0.35),
    );
    veil.rotation.z = Math.PI / 2;
    veil.position.y = 0.2;
    group.add(veil);
  } else {
    // Una ola ancha, curvada hacia adelante.
    const flow = flowTexture('marea');
    group.userData.flow = flow;
    const wave = new THREE.Mesh(
      new THREE.CylinderGeometry(1.2, 1.2, sweeper.halfWidth * 2, 16, 1, true, 0, Math.PI),
      new THREE.MeshStandardMaterial({
        color: '#1f5f8a',
        emissive: WATER,
        // Corrientes de agua que suben por la curva de la ola (la estela de marea).
        emissiveMap: flow,
        emissiveIntensity: 1.1,
        transparent: true,
        opacity: 0.4,
        depthWrite: false,
        roughness: 0.3,
        side: THREE.DoubleSide,
        forceSinglePass: true,
      }),
    );
    wave.rotation.z = Math.PI / 2;
    wave.position.y = 0.2;
    group.add(wave);
  }
  group.rotation.y = Math.atan2(sweeper.velocity.x, sweeper.velocity.z);
  return group;
}

export function updateSweeper(
  view: THREE.Object3D,
  sweeper: Sweeper,
  pos: Position,
  time: number,
  delta: number,
  particles: Particles,
): void {
  view.position.set(pos.x, 0, pos.z);
  // El Ave de ceniza da la vuelta: mira siempre hacia donde va.
  view.rotation.y = Math.atan2(sweeper.velocity.x, sweeper.velocity.z);
  if (paintedWaveOf(view)) {
    updatePaintedWave(view, pos, time, delta, particles);
    return;
  }
  if (isPaintedTornado(view)) {
    updatePaintedTornado(view, time, delta, particles);
    return;
  }
  for (const child of view.children) {
    const spin = child.userData.spin as number | undefined;
    if (spin) child.rotation.y += spin * delta;
    const twist = child.userData.twist as number | undefined;
    if (twist) child.rotation.z += twist * delta;
    const flap = child.userData.flap as number | undefined;
    if (flap) child.rotation.z = flap * Math.sin(time * 14) * 0.6;
    const flicker = child.userData.flicker as number | undefined;
    if (flicker !== undefined)
      child.scale.y = 0.8 + 0.5 * Math.abs(Math.sin(time * 9 + flicker * 1.3));
    const gallop = child.userData.gallop as number | undefined;
    if (gallop !== undefined)
      child.position.y = Math.abs(Math.sin(time * 12 + gallop * 1.7)) * 0.25;
  }
  if (sweeper.mode === 'bird') {
    particles.emit({
      x: pos.x + (Math.random() - 0.5) * 0.6,
      y: 1.6 + (Math.random() - 0.5) * 0.3,
      z: pos.z + (Math.random() - 0.5) * 0.6,
      vy: -0.6,
      color: glow(Math.random() < 0.6 ? FIRE : MAGMA, 1.6),
      life: 0.6,
      size: 0.35,
      gravity: 1.5,
    });
    return;
  }
  if (sweeper.mode === 'stampede') {
    const dir = { x: Math.sin(view.rotation.y), z: Math.cos(view.rotation.y) };
    const t = (Math.random() * 2 - 1) * sweeper.halfWidth;
    particles.emit({
      x: pos.x - dir.z * t - dir.x * 0.6,
      y: 0.15,
      z: pos.z + dir.x * t - dir.z * 0.6,
      vy: 0.8,
      color: new THREE.Color('#6a5a40').multiplyScalar(0.7),
      life: 0.7,
      size: 0.6,
    });
    return;
  }
  if (sweeper.mode === 'soulTide') {
    const dir = { x: Math.sin(view.rotation.y), z: Math.cos(view.rotation.y) };
    for (let i = 0; i < 2; i++) {
      const t = (Math.random() * 2 - 1) * sweeper.radius;
      particles.emit({
        x: pos.x - dir.z * t,
        y: 0.4 + Math.random() * 1.2,
        z: pos.z + dir.x * t,
        vx: dir.x * 2,
        vy: 0.6,
        vz: dir.z * 2,
        color: glow(i === 0 ? SHADOW : LIGHTNING, i === 0 ? 1.4 : 0.6),
        life: 0.6,
        size: 0.45,
      });
    }
    return;
  }
  if (sweeper.mode === 'tornado') {
    const flow = view.userData.flow as THREE.Texture | undefined;
    if (flow) flow.offset.x -= delta * 2.2;
    const angle = time * 9;
    // Polvo y hojas que el embudo levanta y hace girar.
    if (Math.random() < 0.5) {
      const around = Math.random() * Math.PI * 2;
      particles.emit({
        x: pos.x + Math.cos(around) * sweeper.radius * 0.8,
        y: 0.3,
        z: pos.z + Math.sin(around) * sweeper.radius * 0.8,
        vx: -Math.sin(around) * 4,
        vy: 3 + Math.random() * 2,
        vz: Math.cos(around) * 4,
        color: new THREE.Color(Math.random() < 0.5 ? '#7a6a52' : '#5f7a3a'),
        life: 0.7,
        size: 0.4,
        shape: Math.random() < 0.6 ? 'smoke' : 'leaf',
      });
    }
    particles.emit({
      x: pos.x + Math.cos(angle) * sweeper.radius,
      y: 0.2 + Math.random() * 3,
      z: pos.z + Math.sin(angle) * sweeper.radius,
      vx: -Math.sin(angle) * 3,
      vy: 1.5,
      vz: Math.cos(angle) * 3,
      color: glow(Math.random() < 0.5 ? STORM : ICE, 1.2),
      life: 0.4,
      size: 0.35,
    });
  } else if (sweeper.mode === 'orb') {
    const orb = view.userData.orb as THREE.Object3D | undefined;
    if (orb) updatePaintedBolt(orb, time);
    if (Math.random() < 0.6) {
      const angle = Math.random() * Math.PI * 2;
      particles.emit({
        x: pos.x,
        y: 1.4,
        z: pos.z,
        vx: Math.cos(angle) * 4,
        vy: (Math.random() - 0.5) * 3,
        vz: Math.sin(angle) * 4,
        color: glow(LIGHTNING, 2),
        life: 0.15,
        size: 0.22,
      });
    }
  } else {
    // El agua corre por la curva de la ola.
    const flow = view.userData.flow as THREE.Texture | undefined;
    if (flow) flow.offset.x -= delta * 1.4;
    // Espuma y salpicaduras que saltan de la cresta hacia adelante.
    const dir = { x: Math.sin(view.rotation.y), z: Math.cos(view.rotation.y) };
    for (let i = 0; i < 3; i++) {
      const t = (Math.random() * 2 - 1) * sweeper.halfWidth;
      particles.emit({
        x: pos.x - dir.z * t + dir.x * 0.6,
        y: 1.2 + Math.random() * 0.5,
        z: pos.z + dir.x * t + dir.z * 0.6,
        vx: dir.x * (3 + Math.random() * 2),
        vy: 1.5 + Math.random() * 2,
        vz: dir.z * (3 + Math.random() * 2),
        color: glow(i === 0 ? ICE : WATER, 1.5),
        life: 0.5,
        size: i === 0 ? 0.6 : 0.4,
        gravity: -9,
        shape: i === 0 ? 'splash' : 'drop',
      });
    }
  }
}

// ---------- Marcas sobre un rival: Pira de almas y Ahogo ----------

/** Pira de almas: una llama violeta que crece sobre la cabeza del marcado. */
export function createPyre(): THREE.Object3D {
  // Pintada, una pira de sombra a los pies del rival y la marca sobre su cabeza (ver
  // `paintedPyre.ts`).
  if (paintedStyle.on) return createPaintedPyre();
  const group = new THREE.Group();
  const flame = new THREE.Mesh(
    new THREE.ConeGeometry(0.28, 0.8, 8).translate(0, 0.4, 0),
    additive(glow(SHADOW, 2.2), 0.8),
  );
  group.add(flame, halo(glow(FIRE, 1.2), 1.4));
  group.userData.flame = flame;
  return group;
}

export function updatePyre(
  view: THREE.Object3D,
  pyre: Pyre,
  delayTicks: number,
  target: Position | undefined,
  time: number,
  particles: Particles,
): void {
  view.visible = target !== undefined;
  if (!target) return;
  const progress = 1 - pyre.ticksLeft / delayTicks;
  if (isPaintedPyre(view)) {
    updatePaintedPyre(view, progress, target, time, particles);
    return;
  }
  view.position.set(target.x, 2.4, target.z);
  const flame = view.userData.flame as THREE.Mesh;
  flame.scale.setScalar(0.6 + progress * 1.2 + 0.1 * Math.sin(time * 20));
  if (Math.random() < 0.3 + progress) {
    particles.emit({
      x: target.x + (Math.random() - 0.5) * 0.3,
      y: 2.5,
      z: target.z + (Math.random() - 0.5) * 0.3,
      vy: 1.5,
      color: glow(Math.random() < 0.6 ? SHADOW : FIRE, 2),
      life: 0.4,
      size: 0.3,
      gravity: 1,
    });
  }
}

/** Ahogo: una columna de agua que sube por el rival y un hilo hasta quien la lanzó. */
export function createDrown(): THREE.Object3D {
  // Pintado, un remolino de agua sube girando por el rival (ver `paintedDrown.ts`).
  if (paintedStyle.on) return createPaintedDrown();
  const group = new THREE.Group();
  const column = new THREE.Mesh(
    new THREE.CylinderGeometry(0.6, 0.6, 1, 18, 1, true).translate(0, 0.5, 0),
    additive(glow(WATER, 1.4), 0.35),
  );
  group.add(column);
  group.userData.column = column;
  return group;
}

export function updateDrown(
  view: THREE.Object3D,
  drown: Drown,
  caster: Position | undefined,
  target: Position | undefined,
  time: number,
  particles: Particles,
): void {
  view.visible = target !== undefined;
  if (!target) return;
  if (isPaintedDrown(view)) {
    updatePaintedDrown(view, drown, caster, target, time, particles);
    return;
  }
  const progress = 1 - drown.ticksLeft / drown.durationTicks;
  view.position.set(target.x, 0, target.z);
  const column = view.userData.column as THREE.Mesh;
  column.scale.y = 0.2 + progress * 2;
  if (caster && Math.random() < 0.6) {
    const t = Math.random();
    particles.emit({
      x: caster.x + (target.x - caster.x) * t,
      y: 1.2,
      z: caster.z + (target.z - caster.z) * t,
      vx: (target.x - caster.x) * 0.8,
      vz: (target.z - caster.z) * 0.8,
      color: glow(Math.random() < 0.5 ? WATER : SHADOW, 1.6),
      life: 0.3,
      size: 0.25,
    });
  }
}

// ---------- Lluvia de fuego ----------

/** Lluvia de fuego: un anillo tenue de su alcance alrededor de quien la lanzó. */
export function createFireRain(radius: number): THREE.Object3D {
  const ring = new THREE.Mesh(ringGeometry, additive(glow(FIRE, 1.2), 0.25));
  ring.scale.setScalar(radius);
  ring.userData.radius = radius;
  return ring;
}

export function updateFireRain(
  view: THREE.Object3D,
  rain: FireRain,
  owner: Position | undefined,
  time: number,
  particles: Particles,
): void {
  view.visible = owner !== undefined;
  if (!owner) return;
  const radius = view.userData.radius as number;
  view.position.set(owner.x, 0.06, owner.z);
  view.rotation.y = time * 0.5;
  ((view as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity =
    0.25 * Math.min(1, rain.ticksLeft / 15);
  // Brasas que caen del cielo en todo el alcance.
  for (let i = 0; i < 2; i++) {
    const angle = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * radius;
    particles.emit({
      x: owner.x + Math.cos(angle) * r,
      y: 7,
      z: owner.z + Math.sin(angle) * r,
      vy: -10,
      color: glow(FIRE, 1.8),
      life: 0.65,
      size: 0.35,
    });
  }
}

// ---------- Portal, Anillo de zarzas, Siembra y Manglar ----------

function portalMouth(color: THREE.Color): THREE.Object3D {
  const group = new THREE.Group();
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(1, 0.08, 8, 40),
    new THREE.MeshBasicMaterial({ color: glow(color, 2.4) }),
  );
  ring.position.y = 1.3;
  const inside = new THREE.Mesh(
    new THREE.PlaneGeometry(2.3, 2.3),
    additive(glow(color, 1.3), 0.85),
  );
  // El remolino pintado del portal, del color de su boca.
  (inside.material as THREE.MeshBasicMaterial).map = greatTexture('portal');
  inside.position.y = 1.3;
  const floor = new THREE.Mesh(ringGeometry, additive(glow(color, 1.4), 0.5));
  floor.position.y = 0.06;
  group.add(ring, inside, floor);
  return group;
}

/** Portal: dos bocas de sombra con borde de brasas. */
export function createPortal(portal: Portal): THREE.Object3D {
  const group = new THREE.Group();
  const a = portalMouth(FIRE);
  const b = portalMouth(STORM);
  a.position.set(portal.a.x, 0, portal.a.z);
  b.position.set(portal.b.x, 0, portal.b.z);
  a.scale.setScalar(portal.radius);
  b.scale.setScalar(portal.radius);
  group.add(a, b);
  return group;
}

export function updatePortal(
  view: THREE.Object3D,
  portal: Portal,
  time: number,
  particles: Particles,
): void {
  const scale = portal.radius * fade(portal.ticksLeft, portal.durationTicks);
  for (const mouth of view.children) {
    mouth.scale.setScalar(Math.max(0.01, scale));
    // Las bocas giran despacio para que se lean desde cualquier ángulo.
    mouth.rotation.y = time * 0.8;
    if (Math.random() < 0.5) {
      const angle = time * 4 + Math.random();
      particles.emit({
        x: mouth.position.x + Math.cos(angle) * portal.radius,
        y: 1.3 + Math.sin(angle) * portal.radius,
        z: mouth.position.z,
        vy: 0.3,
        color: glow(SHADOW, 2),
        life: 0.5,
        size: 0.3,
      });
    }
  }
}

/** Anillo de zarzas: espinas ardientes en círculo. */
export function createThornRing(ring: ThornRing): THREE.Object3D {
  const group = new THREE.Group();
  group.position.set(ring.pos.x, 0, ring.pos.z);
  if (paintedStyle.on) return paintedThornRing(group, ring);
  const material = new THREE.MeshStandardMaterial({
    color: '#3b2a1c',
    emissive: FIRE,
    emissiveIntensity: 0.45,
    roughness: 0.9,
    flatShading: true,
  });
  const count = Math.round(ring.radius * 2 * Math.PI * 2.2);
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2;
    const spike = new THREE.Mesh(spikeGeometry, material);
    spike.position.set(Math.cos(angle) * ring.radius, 0, Math.sin(angle) * ring.radius);
    spike.rotation.set(Math.sin(i * 2.1) * 0.35, 0, Math.cos(i * 1.7) * 0.35);
    spike.userData.height = 0.9 + Math.abs(Math.sin(i * 1.3)) * 0.8;
    spike.scale.set(1, 0.01, 1);
    group.add(spike);
  }
  const glowRing = new THREE.Mesh(ringGeometry, additive(glow(FIRE, 1.4), 0.4));
  glowRing.scale.setScalar(ring.radius);
  glowRing.position.y = 0.05;
  group.add(glowRing);
  return group;
}

/**
 * El anillo pintado: raíces con espinas que arquean hacia afuera, de corteza con vetas y el
 * borde encendido de brasa, y un trazo de tinta en el suelo.
 */
function paintedThornRing(group: THREE.Group, ring: ThornRing): THREE.Object3D {
  // Con la luz de Raíz, la savia de la zarza arde: brasas que suben por las vetas.
  const lit = paintedStyle.glow;
  const material = paintedSolidMaterial({
    base: '#5a3a24',
    rim: '#e0541c',
    rimStrength: lit ? 1.2 : 0.9,
    map: brushTexture('hojas'),
    ...(lit ? sapVeins(EMBER_SAP_LIGHT, 1.3, true) : {}),
  });
  if (lit) group.userData.sap = material;
  const count = Math.round(ring.radius * 2 * Math.PI * 1.1);
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + Math.sin(i * 3.1) * 0.08;
    const thorn: THREE.Mesh = new THREE.Mesh(rootArchGeometry(i), material);
    const out = ring.radius * (0.92 + Math.sin(i * 2.3) * 0.08);
    thorn.position.set(Math.cos(angle) * out, 0, Math.sin(angle) * out);
    // De espaldas al centro: las espinas se curvan hacia afuera, contra quien quiera pasar.
    thorn.rotation.set(0, -angle + Math.PI / 2 + Math.sin(i * 1.7) * 0.3, 0);
    thorn.userData.height = 0.8 + Math.abs(Math.sin(i * 1.3)) * 0.5;
    thorn.userData.thick = 0.6 + Math.abs(Math.cos(i * 2.9)) * 0.3;
    // Brotan una tras otra alrededor del anillo, no todas juntas.
    thorn.userData.delay = (i / count) * 0.45;
    thorn.scale.set(1, 0.01, 1);
    thorn.castShadow = true;
    group.add(thorn);
  }
  const line = new THREE.Mesh(ringGeometry, inked(new THREE.Color('#ff6a2b'), 0.55));
  line.scale.setScalar(ring.radius);
  line.position.y = 0.05;
  group.add(line);
  return group;
}

export function updateThornRing(view: THREE.Object3D, ring: ThornRing, particles: Particles): void {
  const grow = fade(ring.ticksLeft, ring.durationTicks);
  const age = (ring.durationTicks - ring.ticksLeft) / TICK_RATE;
  const sap = view.userData.sap as THREE.MeshToonMaterial | undefined;
  if (sap) flowSap(sap, age);
  for (const spike of view.children) {
    const height = spike.userData.height as number | undefined;
    if (!height) continue;
    const thick = spike.userData.thick as number | undefined;
    const delay = (spike.userData.delay as number | undefined) ?? 0;
    // Cada una brota con su retraso y se pasa un poco de largo antes de asentarse.
    const t = Math.min(1, Math.max(0, (age - delay) / 0.22));
    const pop = t < 1 ? t * (1 + 0.25 * Math.sin(t * Math.PI)) : 1;
    const y = Math.max(0.01, height * Math.min(grow, pop));
    if (thick) spike.scale.set(thick, y, thick);
    else spike.scale.y = y;
  }
  if (Math.random() < 0.6) {
    const angle = Math.random() * Math.PI * 2;
    particles.emit({
      x: ring.pos.x + Math.cos(angle) * ring.radius,
      y: 0.6 + Math.random() * 0.6,
      z: ring.pos.z + Math.sin(angle) * ring.radius,
      vy: 1.4,
      color: glow(FIRE, 1.7),
      life: 0.45,
      size: 0.3,
      gravity: 1,
      shape: 'ember',
    });
  }
  // Zarzas que asoman entre las espinas del anillo y se secan.
  if (Math.random() < 0.35) {
    const angle = Math.random() * Math.PI * 2;
    const r = ring.radius * (0.85 + Math.random() * 0.3);
    particles.emit({
      x: ring.pos.x + Math.cos(angle) * r,
      y: 0.4 + Math.random() * 0.5,
      z: ring.pos.z + Math.sin(angle) * r,
      vy: 0.3,
      color: glow(new THREE.Color('#8a5a2a'), 1.3),
      life: 0.9,
      size: 0.8,
      shape: 'thorns',
    });
  }
}

/** Una trampa de la Siembra: una semilla con pétalos que se abren al armarse. */
export function createTrap(trap: Trap): THREE.Object3D {
  // Pintada, un bulbo con hojas que se abren como una flor (ver `paintedTrap.ts`).
  if (paintedStyle.on) return createPaintedTrap(trap);
  const group = new THREE.Group();
  group.position.set(trap.pos.x, 0.04, trap.pos.z);
  // Las flores del Jardín son claras, para que tus aliados sepan que pueden pisarlas.
  const petals = new THREE.Mesh(
    new THREE.CircleGeometry(trap.radius, trap.friendly ? 5 : 6).rotateX(-Math.PI / 2),
    additive(glow(trap.friendly ? BLOSSOM : ROOT, 1.2), 0.45),
  );
  const seed = new THREE.Mesh(
    new THREE.SphereGeometry(0.14, 8, 6),
    new THREE.MeshStandardMaterial({ color: '#4a3424', emissive: WATER, emissiveIntensity: 0.4 }),
  );
  seed.position.y = 0.08;
  group.add(petals, seed);
  group.userData.petals = petals;
  return group;
}

export function updateTrap(view: THREE.Object3D, trap: Trap, time: number): void {
  if (isPaintedTrap(view)) {
    updatePaintedTrap(view, trap, time);
    return;
  }
  const petals = view.userData.petals as THREE.Mesh;
  const armed = trap.armTicks === 0;
  petals.scale.setScalar(armed ? 1 : 0.4);
  petals.rotation.y = time * (armed ? 0.6 : 3);
  (petals.material as THREE.MeshBasicMaterial).opacity = armed
    ? 0.3 + 0.12 * Math.sin(time * 4 + trap.id)
    : 0.6;
}

/** Manglar: troncos de agua y raíz que dejan pasar a los magos. */
export function createMangrove(wall: Wall): THREE.Object3D {
  const group = new THREE.Group();
  group.position.set(wall.center.x, 0, wall.center.z);
  group.rotation.y = -Math.atan2(wall.along.z, wall.along.x);
  // Pintados, los troncos son corteza mojada con el borde del agua; los de hoy, vidrio.
  const material = paintedStyle.on
    ? paintedSolidMaterial({
        base: '#6a7a52',
        rim: '#4f9ee8',
        rimStrength: paintedStyle.glow ? 1.4 : 0.9,
        map: brushTexture('hojas'),
      })
    : new THREE.MeshStandardMaterial({
        color: '#2f4a3a',
        emissive: WATER,
        emissiveIntensity: 0.3,
        transparent: true,
        opacity: 0.7,
        roughness: 0.6,
        flatShading: true,
      });
  const count = Math.round(wall.halfLength * 2.4);
  for (let i = 0; i <= count; i++) {
    const t = i / count;
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.16, 1, 5).translate(0, 0.5, 0),
      material,
    );
    trunk.position.set((t * 2 - 1) * wall.halfLength, 0, Math.sin(i * 2.7) * 0.25);
    trunk.rotation.z = Math.sin(i * 1.9) * 0.3;
    trunk.userData.height = 1.8 + Math.sin(i * 3.3) * 0.4;
    trunk.scale.set(1, 0.01, 1);
    group.add(trunk);
  }
  const water = new THREE.Mesh(planeGeometry, additive(glow(WATER, 1), 0.25));
  water.scale.set(wall.halfLength * 2, 1, wall.thickness * 2);
  water.position.set(0, 0.05, -wall.thickness);
  group.add(water);
  return group;
}

export function updateMangrove(view: THREE.Object3D, wall: Wall): void {
  const grow = fade(wall.ticksLeft, wall.durationTicks);
  for (const trunk of view.children) {
    const height = trunk.userData.height as number | undefined;
    if (height) trunk.scale.y = Math.max(0.01, height * grow);
  }
}

// Compartidas por todas las vistas de este archivo: no se liberan al quitar una.
for (const resource of [discGeometry, ringGeometry, planeGeometry, spikeGeometry, glowTexture])
  shared(resource);
