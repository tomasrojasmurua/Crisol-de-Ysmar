/**
 * Cómo se ve la partida en un celular sin pantalla: mide, dos veces por paso (60 por segundo) y con el mismo
 * `interpolated` que usa el dibujo, si tu mago y los rivales se mueven parejo. Lo usa
 * `celular.ts` cuando la prueba pide `SENSACION=1` (ver `sensacion.test.ts`).
 *
 * Qué cuenta:
 * - **Retrocesos:** cuadros en que tu mago dibujado va contra el joystick (una corrección de la
 *   Sala que se nota).
 * - **Tirones:** cuadros en que un mago (tuyo o rival) frena en seco o avanza el doble que en
 *   los cuadros vecinos, caminando parejo.
 * - **Salida de tus hechizos:** cuánto tarda en verse tu proyectil desde que tocaste ✦ y a qué
 *   distancia de tu mano aparece (cuánto se corre respecto de tu mago dibujado).
 */
import type { Intent, SpellEntity, Vec2, Wizard } from '@crisol/core';
import type { NetMatch } from '../src/net/NetMatch';

/** Menos que esto por cuadro (m) es estar quieto; caminando son ~0,09 m. */
const STILL = 0.012;
/** Para contar un tirón, los cuadros vecinos deben ir al menos a esto (caminando parejo). */
const STEADY = 0.05;

export interface Feel {
  /** Segundos medidos jugando, con tu mago en pie. */
  readonly seconds: number;
  readonly selfBackward: number;
  readonly selfBackwardBig: number;
  /** Cada corrección de la Sala a tu mago (m), al momento de llegar. */
  readonly corrections: readonly number[];
  readonly selfHitches: number;
  readonly rivalHitches: number;
  /** Segundos de rival medidos (suma de todos los rivales a la vista). */
  readonly rivalSeconds: number;
  readonly spellDelayMs: readonly number[];
  readonly spellGapM: readonly number[];
}

const moves = (spell: SpellEntity): boolean =>
  spell.kind === 'projectile' || spell.kind === 'guidedBolt' || spell.kind === 'sweeper';

export class FeelMeter {
  private move: Vec2 = { x: 0, z: 0 };
  private readonly casts: number[] = [];
  private readonly seenSpells = new Set<number>();
  /** Los dos últimos desplazamientos dibujados de cada mago. */
  private readonly trail = new Map<number, { pos: Vec2; d1: Vec2 | null; d2: Vec2 | null }>();
  private frames = 0;
  private lastOffset = 0;
  private rivalFrames = 0;
  private selfBackward = 0;
  private selfBackwardBig = 0;
  private readonly corrections: number[] = [];
  private selfHitches = 0;
  private rivalHitches = 0;
  private readonly spellDelayMs: number[] = [];
  private readonly spellGapM: number[] = [];

  constructor(private readonly match: NetMatch) {}

  /** Lo que el dedo mandó en este paso. */
  noteIntents(intents: readonly Intent[]): void {
    for (const intent of intents) {
      if (intent.kind === 'move') this.move = { x: intent.x, z: intent.z };
      if (intent.kind === 'cast') this.casts.push(performance.now());
    }
  }

  /**
   * Después de cada paso, dos cuadros como en una pantalla de 60: a mitad de camino y al final.
   * Con los cuadros atados al paso, el vaivén del reloj de la prueba no se cuenta como tirón.
   */
  stepped(): void {
    // Cuánto corrigió la Sala a tu mago en este paso (lo que `smoothSelf` absorbe de a poco).
    const offset = (this.match as unknown as { selfOffset: Vec2 }).selfOffset;
    const size = Math.hypot(offset.x, offset.z);
    if (size > 0.03 && size > this.lastOffset * 0.8 + 0.02) {
      this.corrections.push(size);
      // Con `SENSACION_DETALLE=1`, cada corrección con lo que decía la Sala (para buscar su causa).
      if (process.env.SENSACION_DETALLE) process.stderr.write(this.detail(size));
    }
    this.lastOffset = size;
    this.frame(0.5);
    this.frame(1);
  }

  private frame(alpha: number): void {
    const match = this.match;
    const state = match.state;
    const me = state.wizards.find((w) => w.id === match.playerId);
    if (match.stage.kind !== 'playing' || !me || me.hp <= 0 || me.fallen) {
      this.trail.clear();
      this.casts.length = 0;
      return;
    }
    const selfDrawn = match.interpolated(me.id, me.pos, alpha);
    this.frames++;
    for (const wizard of state.wizards) {
      if (wizard.hp <= 0 || wizard.fallen || match.isHidden(wizard.id)) {
        this.trail.delete(wizard.id);
        continue;
      }
      const self = wizard.id === me.id;
      const pos = self ? selfDrawn : match.interpolated(wizard.id, wizard.pos, alpha);
      if (!self) this.rivalFrames++;
      const before = this.trail.get(wizard.id);
      const d = before ? { x: pos.x - before.pos.x, z: pos.z - before.pos.z } : null;
      if (d && before?.d1 && before.d2) {
        const a = Math.hypot(before.d2.x, before.d2.z);
        const b = Math.hypot(before.d1.x, before.d1.z);
        const c = Math.hypot(d.x, d.z);
        // El cuadro del medio frena en seco o se adelanta el doble que sus vecinos.
        const steady = a > STEADY && c > STEADY;
        const hitch = steady && (b < STILL || b > 1.8 * Math.max(a, c));
        if (hitch) {
          if (self) this.selfHitches++;
          else this.rivalHitches++;
        }
      }
      if (self && d) {
        const len = Math.hypot(this.move.x, this.move.z);
        const along = len > 0.5 ? (d.x * this.move.x + d.z * this.move.z) / len : 0;
        if (along < -0.004) this.selfBackward++;
        if (along < -0.02) this.selfBackwardBig++;
      }
      this.trail.set(wizard.id, { pos, d1: d, d2: before?.d1 ?? null });
    }
    for (const spell of state.spells) {
      if (this.seenSpells.has(spell.id)) continue;
      this.seenSpells.add(spell.id);
      if (spell.ownerId !== me.id || !moves(spell)) continue;
      const castAt = this.casts.shift();
      if (castAt !== undefined) this.spellDelayMs.push(performance.now() - castAt);
      // Dónde debería verse si saliera de tu mano: igual de lejos de tu mago dibujado que lo que
      // dice la Sala de tu mago en el estado que se muestra.
      const drawn = match.interpolated(spell.id, spell.pos, alpha);
      const hand = {
        x: spell.pos.x + selfDrawn.x - me.pos.x,
        z: spell.pos.z + selfDrawn.z - me.pos.z,
      };
      this.spellGapM.push(Math.hypot(drawn.x - hand.x, drawn.z - hand.z));
    }
    // Un ✦ que nunca dio un proyectil (un hechizo de suelo, un escudo) no se empareja con otro.
    const now = performance.now();
    while (this.casts.length > 0 && now - (this.casts[0] ?? now) > 1500) this.casts.shift();
  }

  private detail(size: number): string {
    const view = this.match as unknown as {
      latest: { ack: number; credit?: number; state: { wizards: Wizard[] } } | null;
      sent: unknown[];
    };
    const me = view.latest?.state.wizards.find((w) => w.id === this.match.playerId);
    const statuses = Object.keys(me?.statuses ?? {}).join(',');
    return `corrección ${size.toFixed(2)} m · ack ${view.latest?.ack} · a cuenta ${view.latest?.credit ?? 0} · canaliza ${me?.channel ? 'sí' : 'no'} · estados ${statuses || '-'} · sin confirmar ${view.sent.length}\n`;
  }

  report(): Feel {
    return {
      seconds: this.frames / 60,
      selfBackward: this.selfBackward,
      selfBackwardBig: this.selfBackwardBig,
      corrections: this.corrections,
      selfHitches: this.selfHitches,
      rivalHitches: this.rivalHitches,
      rivalSeconds: this.rivalFrames / 60,
      spellDelayMs: this.spellDelayMs,
      spellGapM: this.spellGapM,
    };
  }
}
