import { REACTION_TEXT } from '@crisol/content';
import type { ComboId, Vec2 } from '@crisol/core';
import * as THREE from 'three';
import { IMPACT_HEAVY, IMPACT_MEDIUM, impact } from '../render/impact';
import { el } from './dom';
import type { UiObstacles } from './UiObstacles';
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
  /** Lo que dura; por defecto `LIFE_SECONDS`. */
  readonly life?: number;
  /** Cuánto se pasa de tamaño al nacer antes de asentarse (el rebote de un golpe grande). */
  readonly punch?: number;
  /** Es un número de daño: sobre un botón se vuelve casi transparente. */
  readonly damage?: boolean;
}

/** Lo que dura un número de daño: más corto que una reacción, para no ensuciar la pelea. */
const DAMAGE_LIFE = 0.85;
/** Lo que ocupa más o menos un número de daño grande, en píxeles, para ver si tapa un botón. */
const DAMAGE_BOX = { width: 44, height: 28 } as const;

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

  constructor(
    parent: HTMLElement,
    /** Dónde están los botones: un número encima de uno casi no se ve, para no taparlo. */
    private readonly obstacles: UiObstacles | null = null,
  ) {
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

  /**
   * Una jugada que pide leer al rival ("¡Desarmado!", "¡Interrumpido!", "¡Libre!"…): grande y
   * en oro viejo, como las seguidillas, porque es una decisión tuya. Va sobre el blanco o, si
   * fue en el aire, donde pasó.
   */
  showPlay(text: string, targetId: number | null, at?: Vec2): void {
    const root = el('div', 'combo-callout big play', text);
    root.style.setProperty('--combo', '#f3dfb0');
    this.layer.append(root);
    this.callouts.push(
      targetId === null && at
        ? { root, targetId: null, at, height: 1.9, age: 0, lift: 0, life: 1.6 }
        : { root, targetId, height: 2.9, age: 0, lift: 0, life: 1.6 },
    );
  }

  /** Un número rojo, chico y efímero, sobre quien recibió tu daño. */
  showDamage(amount: number, targetId: number): void {
    // Impacto nuevo: cada golpe con su número, que pesa según el golpe (mediano, algo más
    // grande; grande, más grande, dorado al centro y con rebote).
    const tier = impact.on ? damageTier(amount) : '';
    const root = el('div', `combo-callout damage${tier}`, String(Math.round(amount)));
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
      life: impact.on ? damageLife(amount) : DAMAGE_LIFE,
      punch: impact.on ? punchFor(amount) : 0,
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
  }

  update(camera: THREE.Camera, positionOf: (id: number) => Vec2 | undefined, delta: number): void {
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
      const covering =
        callout.damage === true &&
        this.obstacles?.coversControl(x, y, DAMAGE_BOX.width, DAMAGE_BOX.height) === true;
      const fade = t > 0.7 ? (1 - t) / 0.3 : 1;
      callout.root.style.opacity = behind ? '0' : String(covering ? fade * 0.15 : fade);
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
