import { REACTION_TEXT } from '@crisol/content';
import type { ComboId, Vec2 } from '@crisol/core';
import * as THREE from 'three';
import { IMPACT_HEAVY, IMPACT_MEDIUM, impact } from '../render/impact';
import { el } from './dom';
import { viewportSize } from './viewport';

const LIFE_SECONDS = 1.3;
/** Altura del aviso sobre el suelo, por encima del tejido. */
const CALLOUT_Y = 3.1;
/** El color de cada reacción: el del elemento que la provoca. */
const COMBO_COLORS: Readonly<Record<ComboId, string>> = {
  conduction: '#8fd8ff',
  shatter: '#cfe9ff',
  kindling: '#ff8a3d',
  steam: '#e8f4ff',
  ashenCurse: '#b48cff',
  mire: '#9bd27a',
};

interface Callout {
  readonly root: HTMLElement;
  /** Sobre quién flota; null si queda en un punto fijo (`at`). */
  readonly targetId: number | null;
  /** Un punto fijo del mundo, como el lugar de un choque de tejidos. */
  readonly at?: Vec2;
  /** Altura de donde nace. */
  readonly height: number;
  age: number;
  /** Cuánto más arriba nace: el nombre de un combo va sobre el de la reacción. */
  readonly lift: number;
  /** Corrimiento de lado, en píxeles: los números seguidos no se pisan. */
  readonly dx?: number;
  /** Lo que dura; por defecto `LIFE_SECONDS`. Un número de daño que sube se alarga. */
  life?: number;
  /** Cuánto se pasa de tamaño al nacer antes de asentarse (el rebote de un golpe grande). */
  punch?: number;
  /** Es un número de daño (los que se juntan cuando los golpes siguen). */
  readonly damage?: boolean;
}

/** Lo que dura un número de daño: más corto que una reacción, para no ensuciar la pelea. */
const DAMAGE_LIFE = 0.85;
/** La pausa más larga entre dos golpes que todavía se juntan (la misma de la mejor jugada). */
const RUN_GAP_SECONDS = 2;

/** El tamaño del número según el daño: mediano o grande (ver `render/impact.ts`). */
function damageTier(total: number): string {
  return total >= IMPACT_HEAVY ? ' heavy' : total >= IMPACT_MEDIUM ? ' medium' : '';
}

function punchFor(total: number): number {
  return total >= IMPACT_HEAVY ? 0.55 : total >= IMPACT_MEDIUM ? 0.25 : 0;
}

function damageLife(total: number): number {
  return DAMAGE_LIFE + (total >= IMPACT_HEAVY ? 0.25 : 0);
}

/** Corrimientos de lado que van rotando, para que dos números seguidos se lean. */
const DAMAGE_OFFSETS = [0, 22, -20, 12, -12];

/**
 * El nombre de la reacción que flota sobre quien la recibe ("¡Conducción!"), para que se aprendan
 * jugando. Sube y se apaga en poco más de un segundo.
 */
export class ComboCallouts {
  private readonly layer: HTMLElement;
  private readonly callouts: Callout[] = [];
  private readonly projected = new THREE.Vector3();
  private damageCount = 0;
  /** El reloj de los avisos, en segundos, para saber si un golpe sigue a otro. */
  private clock = 0;
  /** La suma de golpes seguidos a cada rival y cuándo fue el último. */
  private readonly runs = new Map<number, { total: number; last: number }>();

  constructor(parent: HTMLElement) {
    this.layer = el('div', 'combo-callouts');
    parent.append(this.layer);
  }

  show(combo: ComboId, targetId: number): void {
    this.add(`¡${REACTION_TEXT[combo].name}!`, COMBO_COLORS[combo], targetId, false);
  }

  /**
   * Un combo de hechizos del catálogo: en oro y algo más grande que una reacción, porque es
   * una jugada tuya entera. Si a la vez salió una reacción, queda encima de ella.
   */
  showCombo(name: string, targetId: number): void {
    this.add(`¡${name}!`, '#f3dfb0', targetId, true);
  }

  /** Una seguidilla que todavía no está en el Grimorio: "Huella · 1 de 2", sin su nombre. */
  showTrace(text: string, targetId: number): void {
    this.add(text, '#e9d3a6', targetId, true);
  }

  /**
   * Choque de tejidos: "¡Choque!" donde se encontraron. Si uno siguió debilitado, lo dice.
   * Nace a la altura de los proyectiles.
   */
  showClash(at: Vec2, weakened: boolean): void {
    const root = el('div', 'combo-callout', weakened ? '¡Choque! · debilitado' : '¡Choque!');
    root.style.setProperty('--combo', '#f0e6ff');
    this.layer.append(root);
    this.callouts.push({ root, targetId: null, at, height: 1.6, age: 0, lift: 0 });
  }

  /** Un número rojo, chico y efímero, sobre quien recibió tu daño. */
  showDamage(amount: number, targetId: number): void {
    // Impacto nuevo: los golpes seguidos al mismo rival (sin pausas de más de 2 s, como una
    // ráfaga) se juntan en un número que sube. Si el número todavía se ve, salta de nuevo con
    // la suma; si ya se apagó, nace otro con la suma.
    let total = amount;
    if (impact.on) {
      const run = this.runs.get(targetId);
      if (run && this.clock - run.last <= RUN_GAP_SECONDS) total += run.total;
      this.runs.set(targetId, { total, last: this.clock });
      const live = this.callouts.find((c) => c.damage && c.targetId === targetId);
      if (live && total !== amount) {
        live.root.textContent = String(Math.round(total));
        live.root.className = `combo-callout damage${damageTier(total)}`;
        live.age = 0;
        live.punch = punchFor(total);
        live.life = damageLife(total);
        return;
      }
    }
    const tier = impact.on ? damageTier(total) : '';
    const root = el('div', `combo-callout damage${tier}`, String(Math.round(total)));
    root.style.setProperty('--combo', '#ff5a4f');
    this.layer.append(root);
    const dx = DAMAGE_OFFSETS[this.damageCount++ % DAMAGE_OFFSETS.length] ?? 0;
    this.callouts.push({
      root,
      targetId,
      height: 2.2,
      age: 0,
      lift: 0,
      dx,
      life: impact.on ? damageLife(total) : DAMAGE_LIFE,
      punch: impact.on ? punchFor(total) : 0,
      damage: true,
    });
  }

  /** La palabra de un estado que no hace daño ("Atrapado", "Ciego"), sobre quien lo recibe. */
  showStatus(word: string, targetId: number): void {
    const root = el('div', 'combo-callout status', word);
    root.style.setProperty('--combo', '#e9ddff');
    this.layer.append(root);
    this.callouts.push({ root, targetId, height: 2.6, age: 0, lift: 0, life: 1.1 });
  }

  private add(text: string, color: string, targetId: number, big: boolean): void {
    const root = el('div', big ? 'combo-callout big' : 'combo-callout', text);
    root.style.setProperty('--combo', color);
    this.layer.append(root);
    this.callouts.push({ root, targetId, height: CALLOUT_Y, age: 0, lift: big ? 0.9 : 0 });
  }

  clear(): void {
    for (const callout of this.callouts) callout.root.remove();
    this.callouts.length = 0;
    this.runs.clear();
  }

  update(camera: THREE.Camera, positionOf: (id: number) => Vec2 | undefined, delta: number): void {
    this.clock += delta;
    for (let i = this.callouts.length - 1; i >= 0; i--) {
      const callout = this.callouts[i];
      if (!callout) continue;
      callout.age += delta;
      const pos = callout.targetId === null ? callout.at : positionOf(callout.targetId);
      const life = callout.life ?? LIFE_SECONDS;
      if (callout.age >= life || !pos) {
        callout.root.remove();
        this.callouts.splice(i, 1);
        continue;
      }
      const t = callout.age / life;
      this.projected.set(pos.x, callout.height + callout.lift + t * 0.8, pos.z).project(camera);
      const behind = this.projected.z > 1;
      const { width, height } = viewportSize();
      const x = ((this.projected.x + 1) / 2) * width + (callout.dx ?? 0);
      const y = ((1 - this.projected.y) / 2) * height;
      const punch = callout.punch ?? 0;
      const scale =
        punch > 0
          ? punchScale(callout.age, punch)
          : t < 0.12
            ? 0.6 + (t / 0.12) * 0.5
            : 1.1 - Math.min(0.1, (t - 0.12) * 0.3);
      callout.root.style.opacity = behind ? '0' : String(t > 0.7 ? (1 - t) / 0.3 : 1);
      callout.root.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%) scale(${scale})`;
    }
  }
}

/**
 * El rebote de un número de daño con peso: nace grande de golpe (en 60 ms), se pasa y vuelve
 * a su tamaño con un rebote corto, todo en un cuarto de segundo.
 */
function punchScale(age: number, punch: number): number {
  if (age < 0.06) return 0.8 + (age / 0.06) * (0.3 + punch);
  const settle = Math.min(1, (age - 0.06) / 0.2);
  const wobble = Math.cos(settle * Math.PI * 1.5) * (1 - settle);
  return 1 + punch * Math.max(-0.25, wobble);
}
