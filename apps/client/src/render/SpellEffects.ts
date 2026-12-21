import type { GameEvent, SpellId, SummonKind, Vec2, Wizard } from '@crisol/core';
import * as THREE from 'three';
import type { EffectsView } from './EffectsView';
import { fourthBurst, fourthReleased } from './FourthSpellEffects';
import { greatBurst, greatReleased } from './GreatSpellEffects';
import type { Particles } from './Particles';
import { SAP_LIGHT } from './paintedGlow';
import { paintedStyle } from './paintedMagic';
import { elementColor, glow } from './palette';

const FIRE = elementColor('brasa');
const STORM = elementColor('tormenta');
const WATER = elementColor('marea');
const ROOT = elementColor('raiz');
const SHADOW = elementColor('umbra');
const ICE = new THREE.Color('#bfe6ff');
const LIGHTNING = new THREE.Color('#e9f6ff');
const SAP_MOTE = new THREE.Color(SAP_LIGHT).multiplyScalar(1.5);
const LEAF = new THREE.Color('#4f9a3a');
const WISP_BLUE = new THREE.Color('#5fa8ff');

type Burst = Extract<GameEvent, { type: 'burst' }>;

/** El gesto de cada hechizo al salir: lo que ve todo el mundo en quien lo lanza. */
export function spellReleased(
  fx: EffectsView,
  particles: Particles,
  spell: SpellId,
  caster: Wizard,
): void {
  if (greatReleased(fx, particles, spell, caster)) return;
  if (fourthReleased(fx, particles, spell, caster)) return;
  const { x, z } = caster.pos;
  switch (spell) {
    case 'comet':
      fx.ring(x, z, FIRE, 2.5, 0.4);
      particles.burst(x, 0.8, z, glow(FIRE, 1.8), 30, 4, 0.5);
      break;
    case 'step':
      fx.ring(x, z, STORM, 1.6, 0.3);
      break;
    case 'iceCoffin':
      particles.burst(x, 1.2, z, glow(ICE, 1.6), 36, 3, 0.6, 'shard');
      fx.ring(x, z, WATER, 2.2, 0.5);
      break;
    case 'sap':
      particles.burst(x, 1, z, glow(ROOT, 1.5), 20, 2, 0.6, 'leaf');
      break;
    case 'veil':
      particles.burst(x, 1, z, SHADOW.clone().multiplyScalar(0.7), 40, 2.5, 0.8);
      break;
    case 'rootWall':
      fx.ring(x, z, ROOT, 2, 0.35);
      break;
    case 'obsidian':
      // Placas negras que se cierran sobre el mago.
      particles.burst(x, 1.1, z, new THREE.Color('#2a1a12'), 30, 2.5, 0.5);
      particles.burst(x, 1.1, z, glow(FIRE, 1.4), 16, 1.5, 0.4);
      break;
    case 'wisp':
      particles.burst(x, 1.2, z, glow(FIRE, 1.8), 14, 2, 0.4);
      break;
    case 'iceWall':
      particles.burst(x, 1, z, glow(ICE, 1.5), 18, 2.5, 0.4);
      break;
    case 'spring':
      fx.ring(x, z, WATER, 3, 0.6);
      particles.burst(x, 0.4, z, glow(ROOT, 1.4), 20, 2, 0.6);
      break;
    case 'current':
      fx.ring(x, z, WATER, 1.8, 0.4);
      break;
    case 'lightningRod':
    case 'mossGuardian':
      fx.ring(x, z, ROOT, 1.6, 0.4);
      break;
    case 'decoy':
      particles.burst(x, 1, z, SHADOW.clone().multiplyScalar(0.7), 30, 2.5, 0.6);
      break;
    case 'drain':
    case 'claw':
    case 'chainLightning':
    case 'spark':
    case 'fireball':
    case 'splash':
    case 'geyser':
    case 'thornRush':
    case 'blink':
    case 'ignite':
    case 'blizzard':
    case 'shadowStep':
    case 'vine':
    case 'spores':
    case 'blinding':
    case 'shackle':
      break;
    default:
      break;
  }
}

/** Explosiones y brotes en área, cada uno con su aspecto. */
export function spellBurst(fx: EffectsView, particles: Particles, event: Burst): void {
  if (greatBurst(fx, particles, event)) return;
  if (fourthBurst(fx, particles, event)) return;
  const { x, z } = event.pos;
  const r = event.radius;
  switch (event.spell) {
    case 'fireball':
      fx.ring(x, z, FIRE, r * 1.1, 0.5);
      fx.scorch(x, z, r * 1.8);
      // Pintada, la explosión la dibuja el estallido del proyectil (ver `paintedBolt.ts`).
      if (paintedStyle.on) break;
      particles.burst(x, 1, z, glow(FIRE, 2), 40, 8, 0.6, 'spark');
      particles.burst(x, 1, z, glow(FIRE, 1.8), 30, 4, 0.9, 'ember');
      particles.burst(x, 0.4, z, new THREE.Color('#3a2a22'), 20, 2, 1.4, 'smoke');
      break;
    case 'geyser':
      if (paintedStyle.on) {
        // Pintado, la columna la dibuja la vista del aviso (ver `paintedGeyser.ts`); aquí, el
        // golpe: la onda en el suelo y la micro‑pausa.
        fx.painted.shockwave('marea', event.pos, r * 1.4);
        fx.painted.hitstop(0.05);
        break;
      }
      fx.column(x, z, WATER, 0.9, r / 0.7);
      fx.ring(x, z, WATER, r * 1.2, 0.6);
      fx.scorch(x, z, r * 1.8, 4, 'charco');
      for (let i = 0; i < 50; i++) {
        const angle = Math.random() * Math.PI * 2;
        const d = Math.random() * r;
        particles.emit({
          x: x + Math.cos(angle) * d,
          y: 0.2,
          z: z + Math.sin(angle) * d,
          vx: Math.cos(angle) * 1.5,
          vy: 7 + Math.random() * 5,
          vz: Math.sin(angle) * 1.5,
          color: glow(i % 3 === 0 ? ICE : WATER, 1.7),
          life: 0.9,
          size: 0.6,
          gravity: -14,
          shape: 'drop',
        });
      }
      break;
    case 'thornRush':
      fx.ring(x, z, ROOT, r, 0.35);
      fx.scorch(x, z, r * 1.6, 4, 'raices');
      if (paintedStyle.on) {
        // Prueba: espinas de corteza que revientan el suelo y vuelven a hundirse.
        fx.painted.thorns(event.pos, r);
        fx.painted.burst('raiz', event.pos, 0.3, r * 0.35);
        if (paintedStyle.glow) sapMotes(particles, event.pos, r);
        break;
      }
      for (let i = 0; i < 18; i++) {
        const angle = Math.random() * Math.PI * 2;
        particles.emit({
          x: x + Math.cos(angle) * r * 0.5,
          y: 0.1,
          z: z + Math.sin(angle) * r * 0.5,
          vx: Math.cos(angle) * 0.8,
          vy: 4 + Math.random() * 3,
          vz: Math.sin(angle) * 0.8,
          color: glow(i % 2 === 0 ? ROOT : new THREE.Color('#6b4a2a'), 1.4),
          life: 0.45,
          size: 0.5,
          gravity: -12,
          shape: i % 2 === 0 ? 'leaf' : 'shard',
        });
      }
      break;
    case 'splash':
      for (let i = 0; i < 40; i++) {
        const angle = Math.random() * Math.PI * 2;
        const d = Math.random() * r;
        particles.emit({
          x: x + Math.cos(angle) * d,
          y: 0.9,
          z: z + Math.sin(angle) * d,
          vx: Math.cos(angle) * 2,
          vy: 1.5,
          vz: Math.sin(angle) * 2,
          color: glow(WATER, 1.6),
          life: 0.45,
          size: 0.45,
          gravity: -8,
          shape: 'drop',
        });
      }
      break;
    case 'obsidian':
      // La coraza estalla en esquirlas negras y brasas.
      fx.ring(x, z, FIRE, r, 0.45);
      fx.scorch(x, z, r * 1.6);
      particles.burst(x, 1.1, z, new THREE.Color('#3a2418'), 40, 6, 0.6);
      particles.burst(x, 1.1, z, glow(FIRE, 2), 40, 6, 0.5);
      break;
    case 'wisp':
      fx.ring(x, z, FIRE, r * 1.5, 0.4);
      particles.burst(x, 1.1, z, glow(FIRE, 2), 30, 5, 0.45);
      particles.burst(x, 1.1, z, glow(WISP_BLUE, 2), 20, 4, 0.4);
      break;
    case 'ignite':
      // Estallido: el mago revienta en llamas negras y rojas, en un anillo que corre hacia afuera.
      fx.ring(x, z, FIRE, r, 0.35);
      fx.ring(x, z, SHADOW, r * 0.7, 0.3);
      fx.scorch(x, z, r * 1.4);
      particles.burst(x, 1, z, glow(FIRE, 2.2), 60, 10, 0.45, 'spark');
      particles.burst(x, 0.6, z, new THREE.Color('#2a1a14'), 20, 4, 0.8, 'smoke');
      break;
    case 'decoy':
      // El doble cae en el engaño y revienta en sombra que ciega.
      fx.ring(x, z, SHADOW, r * 1.5, 0.4);
      particles.burst(x, 1.1, z, glow(SHADOW, 2), 40, 5, 0.6, 'smoke');
      break;
    case 'mossGuardian':
      particles.burst(x, 0.8, z, glow(ROOT, 1.3), 10, 2.5, 0.3);
      particles.burst(x, 0.5, z, new THREE.Color('#6b6f66'), 8, 2, 0.4);
      break;
    default:
      fx.ring(x, z, glow(LIGHTNING, 1), r, 0.4);
  }
}

/** El rayo del Pararrayos: de la punta del tótem al rival. */
export function zap(
  fx: EffectsView,
  particles: Particles,
  from: Vec2,
  to: Vec2,
  /** De qué invocación sale, si sale de una: el Muñeco vudú o el Pararrayos. */
  source: 'voodooDoll' | 'lightningRod' | null = null,
): void {
  if (paintedStyle.on) {
    if (source === 'lightningRod') {
      // Un rayo pintado desde el cristal de la punta.
      fx.painted.lightning(from, to, 2.3, 1.2, 0.7);
      fx.painted.burst('tormenta', to, 1.2, 0.22);
      return;
    }
    // Pintado, un hilo fino y no una barra de luz (con el resplandor, la barra tapaba todo).
    const doll = source === 'voodooDoll';
    fx.beam({ x: from.x, z: from.z }, to, doll ? SHADOW : STORM, 0.3, doll ? 0.9 : 2.3, true);
    if (!doll) particles.burst(to.x, 1.2, to.z, glow(LIGHTNING, 0.9), 8, 3, 0.25);
    return;
  }
  fx.beam({ x: from.x, z: from.z }, to, LIGHTNING, 0.2, 2.3);
  fx.beam({ x: from.x, z: from.z }, to, STORM, 0.3, 2.3);
  particles.burst(to.x, 1.2, to.z, glow(LIGHTNING, 2), 12, 3, 0.25);
}

/** La Liana: un látigo verde hasta donde se enganchó; si falla, se cae al suelo. */
export function vine(
  fx: EffectsView,
  particles: Particles,
  from: Vec2,
  to: Vec2,
  hit: boolean,
): void {
  fx.beam(from, to, ROOT, hit ? 0.5 : 0.25);
  const steps = 10;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    particles.emit({
      x: from.x + (to.x - from.x) * t,
      y: 1.2,
      z: from.z + (to.z - from.z) * t,
      vy: hit ? 0.5 : -1,
      color: glow(ROOT, 1.4),
      life: hit ? 0.45 : 0.3,
      size: 0.3,
    });
  }
  if (hit) particles.burst(to.x, 1.2, to.z, glow(ROOT, 1.8), 16, 3, 0.35);
}

/** Paso sombrío: se deshace en humo eléctrico y aparece a la espalda del rival. */
export function shadowStepped(fx: EffectsView, particles: Particles, from: Vec2, to: Vec2): void {
  particles.burst(from.x, 1, from.z, SHADOW.clone().multiplyScalar(0.8), 36, 2.5, 0.6);
  particles.burst(from.x, 1, from.z, glow(STORM, 1.4), 10, 3, 0.3);
  particles.burst(to.x, 1, to.z, glow(SHADOW, 1.8), 30, 3.5, 0.4);
  fx.ring(to.x, to.z, SHADOW, 1.8, 0.35);
}

/** Una invocación que se rompe o se apaga. */
export function summonGone(particles: Particles, kind: SummonKind, pos: Vec2): void {
  const { x, z } = pos;
  switch (kind) {
    case 'wisp':
      particles.burst(x, 1.1, z, glow(WISP_BLUE, 1.5), 14, 2, 0.3);
      break;
    case 'lightningRod':
      particles.burst(x, 1.2, z, new THREE.Color('#6b4a2a'), 24, 3, 0.5);
      particles.burst(x, 2.2, z, glow(STORM, 1.8), 12, 3, 0.3);
      break;
    case 'mossGuardian':
      particles.burst(x, 0.7, z, new THREE.Color('#6b6f66'), 30, 3.5, 0.6);
      particles.burst(x, 0.9, z, glow(ROOT, 1.2), 16, 2.5, 0.5);
      break;
    case 'decoy':
      particles.burst(x, 1, z, SHADOW.clone().multiplyScalar(0.8), 40, 3, 0.7);
      break;
    case 'ancientTree':
      // Se viene abajo: astillas de corteza, la copa deshecha en hojas y polvo.
      particles.burst(x, 1.2, z, new THREE.Color('#6b4a2e'), 26, 4, 0.7, 'shard');
      particles.burst(x, 3.4, z, new THREE.Color('#5fa040'), 40, 3, 1.4, 'leaf');
      particles.burst(x, 0.4, z, new THREE.Color('#4a3a2a'), 20, 3, 1, 'smoke');
      break;
  }
}

/** El rayo en cadena: un trazo que salta de punto en punto. */
export function chainLightning(
  fx: EffectsView,
  particles: Particles,
  points: readonly Vec2[],
): void {
  for (let i = 1; i < points.length; i++) {
    const from = points[i - 1];
    const to = points[i];
    if (!from || !to) continue;
    if (paintedStyle.on) {
      // Prueba: un rayo pintado y quebrado que parpadea, y una descarga al llegar.
      fx.painted.lightning(from, to);
      fx.painted.burst('tormenta', to, 1.2, 0.28);
      particles.burst(to.x, 1.2, to.z, glow(LIGHTNING, 0.9), 10, 4, 0.3);
      continue;
    }
    fx.beam(from, to, LIGHTNING, 0.3);
    fx.beam(from, to, STORM, 0.45);
    particles.burst(to.x, 1.2, to.z, glow(LIGHTNING, 2), 16, 4, 0.3);
  }
}

/** Destello: desaparece en una chispa y aparece con un trueno. */
export function blinked(fx: EffectsView, particles: Particles, from: Vec2, to: Vec2): void {
  particles.burst(from.x, 1, from.z, glow(STORM, 1.8), 30, 3, 0.4);
  particles.burst(to.x, 1, to.z, glow(LIGHTNING, 2), 30, 5, 0.35);
  fx.ring(to.x, to.z, STORM, 2.5, 0.4);
}

/**
 * Con la luz de Raíz, las espinas sueltan motas de savia que suben y hojas que saltan (ver
 * `PaintedFx.thorns`).
 */
function sapMotes(particles: Particles, at: Vec2, radius: number): void {
  for (let i = 0; i < 16; i++) {
    const angle = Math.random() * Math.PI * 2;
    const out = radius * (0.2 + Math.random() * 0.6);
    const leaf = i % 4 === 0;
    particles.emit({
      x: at.x + Math.cos(angle) * out,
      y: 0.3 + Math.random() * 0.8,
      z: at.z + Math.sin(angle) * out,
      vx: Math.cos(angle) * (leaf ? 2 : 0.6),
      vy: leaf ? 3 + Math.random() * 2 : 1 + Math.random() * 1.2,
      vz: Math.sin(angle) * (leaf ? 2 : 0.6),
      color: leaf ? LEAF : SAP_MOTE,
      life: leaf ? 0.8 : 0.9 + Math.random() * 0.5,
      size: leaf ? 0.4 : 0.2 + Math.random() * 0.12,
      gravity: leaf ? -9 : 0.4,
      shape: leaf ? 'leaf' : i % 3 === 0 ? 'star' : 'dot',
    });
  }
}
