import type { GameEvent, SpellId, Vec2, Wizard } from '@crisol/core';
import * as THREE from 'three';
import type { EffectsView } from './EffectsView';
import type { Particles } from './Particles';
import { fireRainDrop } from './paintedFireRain';
import type { CrackTones } from './paintedFx';
import { SPRAY_DEEP_LIT, SPRAY_DEEP_MATTE, SPRAY_LIT, SPRAY_MATTE } from './paintedGlow';
import { paintedStyle } from './paintedMagic';
import { spearBolts } from './paintedSpear';
import { steamJet } from './paintedSteam';
import { tempestBolts } from './paintedTempest';
import { elementColor, glow } from './palette';

const FIRE = elementColor('brasa');
const STORM = elementColor('tormenta');
const WATER = elementColor('marea');
const ROOT = elementColor('raiz');
const SHADOW = elementColor('umbra');
const ICE = new THREE.Color('#bfe6ff');
const LIGHTNING = new THREE.Color('#e9f6ff');
const MAGMA = new THREE.Color('#ff5a1f');
const STEAM = new THREE.Color('#d9e4ea');

type Burst = Extract<GameEvent, { type: 'burst' }>;
type Line = Extract<GameEvent, { type: 'line' }>;

/** Un abanico de chispas que salen del suelo en un círculo. */
function fountain(
  particles: Particles,
  x: number,
  z: number,
  r: number,
  color: THREE.Color,
  count: number,
  up: number,
): void {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const d = Math.random() * r;
    particles.emit({
      x: x + Math.cos(angle) * d,
      y: 0.2,
      z: z + Math.sin(angle) * d,
      vx: Math.cos(angle) * 1.5,
      vy: up * (0.6 + Math.random() * 0.6),
      vz: Math.sin(angle) * 1.5,
      color,
      life: 0.8,
      size: 0.45,
      gravity: -12,
    });
  }
}

/** El gesto de un Gran hechizo al salir. Devuelve false si no es uno de ellos. */
export function greatReleased(
  fx: EffectsView,
  particles: Particles,
  spell: SpellId,
  caster: Wizard,
): boolean {
  const { x, z } = caster.pos;
  switch (spell) {
    case 'meteor':
    case 'fireRain':
      // Pintada, la columna de luz no va: el fuego sale de las manos, no del cielo.
      if (!paintedStyle.on) fx.column(x, z, FIRE, 0.5, 0.6);
      particles.burst(x, 2.5, z, glow(FIRE, 2), 30, 3, 0.5);
      return true;
    case 'iceAge':
      fx.ring(x, z, ICE, 3, 0.6);
      particles.burst(x, 1, z, glow(ICE, 1.8), 40, 3, 0.7);
      return true;
    case 'steamJet':
      // Pintado, un chorro de vapor hirviendo sale de las manos (ver `paintedSteam.ts`).
      if (paintedStyle.on) steamJet(particles, caster.pos, caster.facing);
      else particles.burst(x, 1, z, glow(STEAM, 1.4), 40, 4, 0.6);
      return true;
    case 'mangrove':
    case 'thornRing':
    case 'sowing':
      fx.ring(x, z, ROOT, 2, 0.4);
      return true;
    case 'rootCatapult':
      fx.ring(x, z, ROOT, 2.5, 0.4);
      particles.burst(x, 0.3, z, new THREE.Color('#6b4a2a'), 30, 4, 0.5);
      return true;
    case 'phantom':
      particles.burst(x, 1, z, SHADOW.clone().multiplyScalar(0.8), 40, 2.5, 0.8);
      particles.burst(x, 1, z, glow(STORM, 1.2), 14, 2, 0.4);
      return true;
    case 'portal':
      fx.ring(x, z, SHADOW, 2, 0.5);
      return true;
    case 'soulPyre':
    case 'nightmare':
    case 'abyss':
      particles.burst(x, 1.6, z, glow(SHADOW, 1.8), 20, 2, 0.5);
      return true;
    case 'skySpear':
    case 'hurricane':
    case 'erraticOrb':
    case 'tidalWave':
      fx.ring(x, z, STORM, 1.8, 0.35);
      return true;
    default:
      return false;
  }
}

/** Explosiones y golpes de los Grandes hechizos. Devuelve false si no es uno de ellos. */
export function greatBurst(fx: EffectsView, particles: Particles, event: Burst): boolean {
  if (paintedStyle.on && paintedGreatBurst(fx, particles, event)) return true;
  const { x, z } = event.pos;
  const r = event.radius;
  switch (event.spell) {
    case 'meteor':
      fx.ring(x, z, FIRE, r * 1.4, 0.7);
      fx.column(x, z, FIRE, 0.4, r / 0.7);
      fx.scorch(x, z, r * 2.2, 6);
      particles.burst(x, 1, z, glow(FIRE, 2.2), 70, 10, 0.8, 'spark');
      particles.burst(x, 1, z, glow(FIRE, 2), 40, 5, 1, 'ember');
      particles.burst(x, 0.5, z, new THREE.Color('#3a2a22'), 40, 4, 1.2);
      return true;
    case 'cauldron':
      fx.ring(x, z, MAGMA, r * 1.2, 0.6);
      fountain(particles, x, z, r, glow(MAGMA, 1.8), 60, 9);
      fountain(particles, x, z, r, glow(STEAM, 1.2), 30, 6);
      return true;
    case 'iceAge':
      fx.ring(x, z, ICE, r, 0.8);
      // Esquirlas de hielo que saltan del suelo y la escarcha que queda.
      particles.burst(x, 0.4, z, glow(ICE, 2), 45, 6, 0.5, 'shard');
      fx.scorch(x, z, r * 2.2, 6, 'escarcha');
      fountain(particles, x, z, r, glow(ICE, 1.8), 90, 4);
      return true;
    case 'abyss':
      fx.ring(x, z, SHADOW, r * 1.1, 0.6);
      fx.scorch(x, z, r * 2.2, 6, 'sombra');
      for (let i = 0; i < 70; i++) {
        const angle = Math.random() * Math.PI * 2;
        const d = r * (0.6 + Math.random() * 0.4);
        particles.emit({
          x: x + Math.cos(angle) * d,
          y: 0.4 + Math.random(),
          z: z + Math.sin(angle) * d,
          vx: -Math.cos(angle) * d * 2.5,
          vz: -Math.sin(angle) * d * 2.5,
          color: glow(SHADOW, 2),
          life: 0.4,
          size: 0.4,
        });
      }
      return true;
    case 'fireRain':
      fx.ring(x, z, FIRE, r, 0.35);
      particles.burst(x, 0.5, z, glow(FIRE, 2), 24, 3, 0.4);
      return true;
    case 'tempest':
      fx.ring(x, z, STORM, r * 1.2, 0.4);
      fx.scorch(x, z, r * 1.6, 4, 'rayo');
      particles.burst(x, 1, z, glow(LIGHTNING, 2), 30, 5, 0.3);
      return true;
    case 'hurricane':
      particles.burst(x, 1.5, z, glow(STORM, 1.6), 30, 4, 0.5);
      return true;
    case 'tidalWave':
      particles.burst(x, 1, z, glow(WATER, 1.6), 30, 3, 0.5);
      return true;
    case 'soulPyre':
      fx.column(x, z, SHADOW, 0.5, 0.5);
      particles.burst(x, 1.4, z, glow(SHADOW, 2.2), 50, 5, 0.5);
      particles.burst(x, 1.4, z, glow(FIRE, 1.8), 20, 4, 0.4);
      return true;
    case 'drown':
      fx.column(x, z, WATER, 0.5, 0.5);
      particles.burst(x, 1.4, z, glow(WATER, 1.8), 40, 4, 0.5);
      return true;
    case 'sowing':
      fx.ring(x, z, ROOT, 1.4, 0.4);
      fountain(particles, x, z, 0.6, glow(ROOT, 1.6), 24, 5);
      return true;
    case 'rootCatapult':
      fx.ring(x, z, ROOT, r, 0.5);
      fx.scorch(x, z, r * 2, 5, 'raices');
      fountain(particles, x, z, r, glow(ROOT, 1.4), 40, 4);
      particles.burst(x, 0.4, z, new THREE.Color('#6b4a2a'), 30, 4, 0.6);
      return true;
    case 'steamJet':
      for (let i = 0; i < 50; i++) {
        const angle = Math.random() * Math.PI * 2;
        const d = Math.random() * r;
        particles.emit({
          x: x + Math.cos(angle) * d,
          y: 1,
          z: z + Math.sin(angle) * d,
          vx: Math.cos(angle) * 2,
          vy: 1.5,
          vz: Math.sin(angle) * 2,
          color: glow(i % 3 === 0 ? FIRE : STEAM, 1.4),
          life: 0.6,
          size: 0.55,
          gravity: 1,
        });
      }
      return true;
    case 'nightmare':
      // Jirones de sombra y humo que suben y se deshacen.
      for (let i = 0; i < 26; i++) {
        const angle = Math.random() * Math.PI * 2;
        const d = Math.random() * 0.9;
        particles.emit({
          x: x + Math.cos(angle) * d,
          y: 0.3 + Math.random() * 1.2,
          z: z + Math.sin(angle) * d,
          vx: Math.cos(angle) * 0.4,
          vy: 1.2 + Math.random() * 1.4,
          vz: Math.sin(angle) * 0.4,
          color: glow(SHADOW, 1.5),
          life: 1.1,
          size: 0.9,
          shape: i % 2 === 0 ? 'shadow' : 'smoke',
        });
      }
      particles.burst(x, 1.8, z, glow(SHADOW, 1.6), 30, 1.5, 0.8);
      return true;
    default:
      return false;
  }
}

/**
 * Los golpes de los Grandes con la magia pintada: estallidos, cristales y rayos dibujados en
 * lugar de columnas y destellos de luz. Devuelve false si el hechizo sigue con su golpe de hoy.
 */
function paintedGreatBurst(fx: EffectsView, particles: Particles, event: Burst): boolean {
  const { x, z } = event.pos;
  const at = event.pos;
  const r = event.radius;
  switch (event.spell) {
    case 'magmaGolem':
      // El Gólem revienta: pedazos de basalto, el suelo rajado con lava y una onda de fuego.
      fx.scorch(x, z, r * 1.8, 5);
      fx.painted.shockwave('brasa', at, r * 1.5);
      fx.painted.lavaCracks(at, r * 0.8, 2.5);
      fx.painted.debris(at, 1.1, 8, 0.3, 7);
      fx.painted.burst('brasa', at, 1, r * 0.3);
      fx.painted.hitstop(0.05);
      particles.burst(x, 1, z, glow(FIRE, 1.8), 24, 5, 0.9, 'ember');
      return true;
    case 'ancientTree':
      // El Árbol ancestral azota: sus raíces revientan el suelo alrededor, hasta su alcance.
      fx.scorch(x, z, r * 2, 3, 'raices');
      fx.painted.shockwave('raiz', at, r * 1.15);
      fx.painted.thorns(at, r * 1.45, r * 2.2);
      particles.burst(x, 0.3, z, new THREE.Color('#4a3a2a'), 18, r * 1.2, 0.7, 'smoke');
      return true;
    case 'meteor':
      // La roca revienta: un estallido grande y dos menores que salen hacia los lados.
      fx.ring(x, z, FIRE, r * 1.3, 0.6);
      fx.scorch(x, z, r * 2.2, 6);
      fx.painted.shockwave('brasa', at, r * 2.4);
      fx.painted.hitstop(0.07);
      // El suelo se raja con lava, la roca vuela en pedazos y el polvo corre por el suelo.
      fx.painted.lavaCracks(at, r * 1.05, 4.5);
      fx.painted.debris(at, 0.9, 10, 0.32, 9);
      fx.painted.dustRing(at, r * 1.4);
      fx.painted.burst('brasa', at, 0.7, r * 0.34);
      for (const side of [-1, 1]) {
        fx.painted.burst('brasa', { x: x + side * r * 0.4, z: z - side * r * 0.2 }, 0.4, r * 0.2);
      }
      particles.burst(x, 1, z, glow(FIRE, 2), 30, 6, 1, 'ember');
      particles.burst(x, 0.5, z, new THREE.Color('#3a2a22'), 30, 4, 1.2);
      return true;
    case 'cauldron':
      // La olla revienta en tres borbotones de magma, con vapor, y el suelo se raja.
      fx.ring(x, z, MAGMA, r * 1.1, 0.6);
      fx.scorch(x, z, r * 1.8, 5);
      fx.painted.shockwave('brasa', at, r * 1.5);
      fx.painted.lavaCracks(at, r * 0.9, 2.2);
      fx.painted.hitstop(0.06);
      for (let i = 0; i < 3; i++) {
        const angle = (i / 3) * Math.PI * 2 + 0.4;
        const d = r * 0.4;
        fx.painted.burst(
          'brasa',
          { x: x + Math.cos(angle) * d, z: z + Math.sin(angle) * d },
          0.3,
          r * 0.26,
        );
      }
      fountain(particles, x, z, r, new THREE.Color('#c9d2d8'), 24, 5);
      return true;
    case 'iceAge':
      // El hielo revienta el suelo: un bosque de cristales que se derrite.
      fx.scorch(x, z, r * 2.2, 6, 'escarcha');
      fx.painted.shockwave('marea', at, r * 1.6);
      fx.painted.crystals(at, r, Math.round(r * 5), 1.1);
      particles.burst(x, 0.4, z, glow(ICE, 1.4), 30, 6, 0.5, 'shard');
      return true;
    case 'abyss':
      fx.ring(x, z, SHADOW, r * 1.1, 0.6);
      fx.scorch(x, z, r * 2.2, 6, 'sombra');
      fx.painted.shockwave('umbra', at, r * 1.8);
      fx.painted.burst('umbra', at, 0.5, r * 0.38);
      return true;
    case 'steamJet':
      // El chorro ya lo pinta la salida (ver `greatReleased`).
      return true;
    case 'fireRain': {
      // Una bola de fuego grande cae sobre el rival y revienta (ver `paintedFireRain.ts`).
      const drop = fireRainDrop(at);
      fx.painted.play(drop.bolt, (delta, time) => {
        if (drop.step(delta, time)) return true;
        fx.painted.burst('brasa', at, 0.3, 0.5);
        fx.painted.shockwave('brasa', at, 1.8);
        fx.painted.lavaCracks(at, 0.8, 1.6);
        fx.scorch(x, z, r * 1.8, 4);
        particles.burst(x, 0.6, z, glow(FIRE, 1.8), 16, 4, 0.5, 'ember');
        return false;
      });
      return true;
    }
    case 'tempest':
      // Tres rayos de la nube que sigue al mago caen sobre donde llega (ver `paintedTempest.ts`).
      tempestBolts(fx.painted, at, (point, index) => tempestImpact(fx, particles, point, index, r));
      fx.scorch(x, z, r * 1.6, 4, 'rayo');
      return true;
    case 'soulPyre':
      // La pira revienta en una columna de fuego de sombra, con brasas, y el suelo se raja.
      fx.painted.burst('umbra', at, 0.4, 0.6);
      fx.painted.burst('umbra', at, 1.6, 0.7);
      fx.painted.burst('umbra', at, 2.9, 0.55);
      fx.painted.burst('brasa', at, 1.2, 0.35);
      fx.painted.shockwave('umbra', at, 2.6);
      fx.painted.lavaCracks(at, 1.1, 1.8, PYRE_CRACKS);
      fx.painted.hitstop(0.05);
      return true;
    case 'drown':
      // El remolino se desploma: una corona de agua alrededor del rival.
      crownSplash(fx, particles, at);
      fx.painted.burst('umbra', at, 1.2, 0.35);
      return true;
    case 'tidalWave':
      // La ola revienta contra el mago: una corona de agua que sube y cae alrededor.
      crownSplash(fx, particles, at);
      return true;
    default:
      return false;
  }
}

/** Una corona de agua: gotas que suben en círculo y caen, con su golpe pintado al centro. */
function crownSplash(fx: EffectsView, particles: Particles, at: Vec2): void {
  const crownLight = paintedStyle.glow ? SPRAY_LIT : SPRAY_MATTE;
  const crownDeep = paintedStyle.glow ? SPRAY_DEEP_LIT : SPRAY_DEEP_MATTE;
  fx.painted.burst('marea', at, 0.8, 0.45);
  fx.painted.shockwave('marea', at, 2.2);
  fx.painted.hitstop(0.04);
  for (let i = 0; i < 26; i++) {
    const angle = (i / 26) * Math.PI * 2 + Math.random() * 0.2;
    const out = 2.5 + Math.random() * 2.5;
    particles.emit({
      x: at.x + Math.cos(angle) * 0.5,
      y: 0.4,
      z: at.z + Math.sin(angle) * 0.5,
      vx: Math.cos(angle) * out,
      vy: 5 + Math.random() * 3,
      vz: Math.sin(angle) * out,
      color: i % 3 === 0 ? crownDeep : crownLight,
      life: 0.7 + Math.random() * 0.2,
      size: 0.35 + Math.random() * 0.3,
      gravity: -16,
      shape: 'drop',
    });
  }
  for (let i = 0; i < 8; i++) {
    const angle = Math.random() * Math.PI * 2;
    particles.emit({
      x: at.x,
      y: 0.8,
      z: at.z,
      vx: Math.cos(angle) * 1.2,
      vy: 6 + Math.random() * 3,
      vz: Math.sin(angle) * 1.2,
      color: crownLight,
      life: 0.6,
      size: 0.8 + Math.random() * 0.4,
      gravity: -14,
      shape: 'splash',
    });
  }
}

/** Lanza del cielo: un rayo enorme a lo largo de la franja. */
export function lineStrike(fx: EffectsView, particles: Particles, event: Line): void {
  const { from, to } = event;
  if (paintedStyle.on) {
    // Pintada: rayos gruesos bajan de la nube uno tras otro a lo largo de la franja (ver
    // `paintedSpear.ts`); cada uno revienta el suelo donde pega.
    spearBolts(fx.painted, from, to, (at, index) => spearImpact(fx, particles, at, index));
    fx.painted.lightning(from, to, 0.35, 0.35, 0.9);
    fx.painted.hitstop(0.06);
    return;
  }
  fx.beam(from, to, LIGHTNING, 0.35, 1.2);
  fx.beam(from, to, STORM, 0.5, 1.2);
  // La lanza de luz cae en tres puntos de la franja y deja la piedra quemada.
  for (const t of [0.15, 0.5, 0.85]) {
    const px = from.x + (to.x - from.x) * t;
    const pz = from.z + (to.z - from.z) * t;
    particles.burst(px, 1, pz, glow(LIGHTNING, 2.2), 10, 7, 0.9, 'bolt');
    fx.scorch(px, pz, 2, 5, 'rayo');
  }
  const steps = 12;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const px = from.x + (to.x - from.x) * t;
    const pz = from.z + (to.z - from.z) * t;
    fx.column(px, pz, LIGHTNING, 0.25, 0.25);
    particles.burst(px, 0.5, pz, glow(LIGHTNING, 2), 6, 4, 0.3);
  }
}

/** Las grietas que deja cada rayo: blancas al pegar, azules y después piedra quemada. */
const SPEAR_CRACKS: CrackTones = {
  white: new THREE.Color('#e4f4ff').multiplyScalar(0.85),
  hot: new THREE.Color('#4f8fd8').multiplyScalar(0.75),
  cool: new THREE.Color('#1a1f30'),
};
const SPEAR_SPARK = new THREE.Color('#bfe3ff').multiplyScalar(0.9);
/** Las grietas de la Pira de almas: sombra encendida que se enfría en negro violeta. */
const PYRE_CRACKS: CrackTones = {
  white: new THREE.Color('#ecd8ff').multiplyScalar(0.8),
  hot: new THREE.Color('#a46cf0').multiplyScalar(0.7),
  cool: new THREE.Color('#1a1024'),
};
const SPEAR_DEEP = new THREE.Color('#4f8fd8');

/** Donde pega cada rayo de la Lanza: estallido, onda, grietas, quemadura y chispas. */
function spearImpact(fx: EffectsView, particles: Particles, at: Vec2, index: number): void {
  fx.painted.burst('tormenta', at, 0.4, 0.38);
  fx.painted.shockwave('tormenta', at, 2.4);
  fx.painted.lavaCracks(at, 1.5, 1.6, SPEAR_CRACKS);
  fx.scorch(at.x, at.z, 2.2, 5, 'rayo');
  boltSparks(fx, particles, at, 12);
  // Piedritas del suelo que saltan con el golpe (solo en el primero y el último: no tapan).
  if (index === 0 || index === 4) fx.painted.debris(at, 0.2, 4, 0.16, 5);
}

/** El destello y las chispas de un rayo que toca el suelo. */
function boltSparks(fx: EffectsView, particles: Particles, at: Vec2, count: number): void {
  fx.flash(at.x, 1.2, at.z, SPEAR_SPARK, 2.6, 0.08);
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const out = 3 + Math.random() * 5;
    particles.emit({
      x: at.x,
      y: 0.3,
      z: at.z,
      vx: Math.cos(angle) * out,
      vy: 3 + Math.random() * 5,
      vz: Math.sin(angle) * out,
      color: i % 3 ? SPEAR_SPARK : SPEAR_DEEP,
      life: 0.35 + Math.random() * 0.25,
      size: 0.35 + Math.random() * 0.25,
      gravity: -14,
      shape: 'spark',
    });
  }
}

/**
 * El golpe de un destello de la Tempestad: el primer rayo revienta el suelo como la Lanza (más
 * ancho, porque el radio es de 2 m); los otros dos solo chispean.
 */
function tempestImpact(
  fx: EffectsView,
  particles: Particles,
  at: Vec2,
  index: number,
  radius: number,
): void {
  if (index > 0) {
    boltSparks(fx, particles, at, 6);
    return;
  }
  fx.painted.burst('tormenta', at, 0.4, radius * 0.22);
  fx.painted.shockwave('tormenta', at, radius * 1.5);
  fx.painted.lavaCracks(at, radius * 0.85, 1.6, SPEAR_CRACKS);
  fx.painted.debris(at, 0.2, 5, 0.16, 6);
  fx.painted.hitstop(0.05);
  boltSparks(fx, particles, at, 14);
}

/** Los saltos de los Grandes hechizos. Devuelve false si no es uno de ellos. */
export function greatBlink(
  fx: EffectsView,
  particles: Particles,
  spell: SpellId,
  from: Vec2,
  to: Vec2,
): boolean {
  switch (spell) {
    case 'emberStride':
      particles.burst(from.x, 0.6, from.z, glow(FIRE, 1.8), 30, 3, 0.4);
      particles.burst(to.x, 0.6, to.z, glow(FIRE, 2), 40, 4, 0.5);
      fx.ring(to.x, to.z, FIRE, 2, 0.4);
      return true;
    case 'darkComet':
      fx.beam(from, to, SHADOW, 0.3, 1.2);
      particles.burst(to.x, 1, to.z, glow(SHADOW, 2), 30, 4, 0.4);
      return true;
    case 'swap':
      fx.beam(from, to, SHADOW, 0.35, 1.2);
      fx.beam(from, to, STORM, 0.25, 1.2);
      particles.burst(to.x, 1, to.z, glow(STORM, 1.8), 20, 3, 0.35);
      return true;
    case 'portal':
      particles.burst(from.x, 1.2, from.z, glow(SHADOW, 2), 24, 2.5, 0.4);
      particles.burst(to.x, 1.2, to.z, glow(FIRE, 1.6), 24, 3, 0.4);
      return true;
    case 'treeStride':
      particles.burst(from.x, 1.2, from.z, glow(ROOT, 1.6), 24, 2.5, 0.5);
      particles.burst(to.x, 1.2, to.z, glow(ROOT, 1.8), 30, 3, 0.5);
      particles.burst(to.x, 1, to.z, SHADOW.clone().multiplyScalar(0.7), 20, 2, 0.6);
      return true;
    case 'tempest':
      if (paintedStyle.on) fx.painted.lightning(from, to, 1.2, 1.2, 0.9);
      else fx.beam(from, to, LIGHTNING, 0.2, 1.2);
      particles.burst(from.x, 1, from.z, glow(STORM, 1.6), 16, 3, 0.3);
      return true;
    default:
      return false;
  }
}
