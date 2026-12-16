import { ELEMENTS } from '@crisol/content';
import {
  type ElementId,
  type GameEvent,
  type MatchState,
  type StatusId,
  TICK_RATE,
  type Vec2,
  type Wizard,
} from '@crisol/core';
import { SIGN_NAMES, SIGN_OF_STATUS } from '../render/statusIcons';

/**
 * Las jugadas que piden leer al rival, para avisarlas sobre el blanco: no se premia apretar más
 * botones, sino responder bien. Todo sale de los eventos y del estado que ya llegan a cada
 * celular (sin cambios en la red).
 */
export type PlayKind = 'disarmed' | 'interrupted' | 'freed' | 'parried' | 'stolen';

export const PLAY_KINDS: readonly PlayKind[] = [
  'disarmed',
  'interrupted',
  'freed',
  'parried',
  'stolen',
];

export interface PlayCall {
  readonly kind: PlayKind;
  readonly text: string;
  /** Sobre quién sale; null si va en un punto (`at`), como un choque en el aire. */
  readonly targetId: number | null;
  readonly at?: Vec2;
}

/** Entre dos avisos, al menos esto: que no se vuelva ruido. Las jugadas se cuentan igual. */
const GAP_TICKS = 2 * TICK_RATE;
/** Cuánto después de soltar un hechizo una jugada todavía es tuya. */
const RELEASE_WINDOW = Math.round(0.5 * TICK_RATE);
/** El Sifón vuela un rato antes de robar. */
const SIPHON_WINDOW = 2 * TICK_RATE;
/** A qué distancia del choque se busca de quién era cada proyectil. */
const CLASH_REACH = 2.5;
/** Un control del que sales con algo más que esto por delante cuenta como "¡Libre!". */
const FREED_MIN_TICKS = Math.round(0.4 * TICK_RATE);

/** Lo que corta un tejido a medio canalizar (ver `canAct` en el núcleo). */
const INTERRUPTING: readonly StatusId[] = [
  'stunned',
  'frozen',
  'asleep',
  'silenced',
  'airborne',
  'halted',
  'stasis',
];

/** Lo que te ata o te frena y del que se puede salir antes: con Paso, una cura, un salto. */
const ESCAPABLE: readonly StatusId[] = ['root', 'deepRooted', 'slow', 'sluggish', 'silenced'];

interface Snapshot {
  readonly tick: number;
  readonly projectiles: readonly { readonly team: number; readonly pos: Vec2 }[];
  readonly channeling: ReadonlySet<number>;
  /** Tus controles con lo que les quedaba. */
  readonly controls: ReadonlyMap<StatusId, number>;
  readonly primed: boolean;
  readonly essence: Readonly<Record<ElementId, number>> | null;
  readonly statuses: ReadonlySet<StatusId>;
}

const near = (a: Vec2, b: Vec2, reach: number): boolean =>
  Math.hypot(a.x - b.x, a.z - b.z) <= reach;

function snapshot(state: MatchState, me: Wizard | undefined): Snapshot {
  const projectiles: { team: number; pos: Vec2 }[] = [];
  for (const spell of state.spells) {
    if (spell.kind === 'projectile') projectiles.push({ team: spell.team, pos: { ...spell.pos } });
  }
  const controls = new Map<StatusId, number>();
  for (const status of ESCAPABLE) {
    const instance = me?.statuses[status];
    if (instance) controls.set(status, instance.ticks);
  }
  return {
    tick: state.tick,
    projectiles,
    channeling: new Set(state.wizards.filter((w) => w.channel !== null).map((w) => w.id)),
    controls,
    primed: me?.statuses.primed !== undefined,
    essence: me ? { ...me.essence } : null,
    statuses: new Set(me ? (Object.keys(me.statuses) as StatusId[]) : []),
  };
}

/** Lo robado, en pocas palabras: "Esencia de Brasa", "Fortalecido" o "un refuerzo". */
function loot(before: Snapshot, me: Wizard): string {
  for (const element of ELEMENTS) {
    const id = element.id as ElementId;
    if (me.essence[id] > (before.essence?.[id] ?? 0)) return `Esencia de ${element.name}`;
  }
  for (const status of Object.keys(me.statuses) as StatusId[]) {
    if (before.statuses.has(status)) continue;
    const sign = SIGN_OF_STATUS.get(status);
    return sign && !sign.harmful ? SIGN_NAMES[sign.id] : 'un refuerzo';
  }
  return 'un refuerzo';
}

/**
 * Lee cada paso y dice qué jugada inteligente hiciste: desarmar un proyectil, interrumpir un
 * tejido, salir de un control a tiempo, atajar con el Cortocircuito o robar con el Sifón.
 * También las cuenta, para el resultado y los logros.
 */
export class PlayReader {
  private before: Snapshot | null = null;
  private lastRelease = Number.NEGATIVE_INFINITY;
  private lastSiphon = Number.NEGATIVE_INFINITY;
  private lastCall = Number.NEGATIVE_INFINITY;
  private readonly tally = new Map<PlayKind, number>();

  /** Cuántas veces hiciste cada jugada en esta partida. */
  get counts(): ReadonlyMap<PlayKind, number> {
    return this.tally;
  }

  reset(): void {
    this.before = null;
    this.lastRelease = Number.NEGATIVE_INFINITY;
    this.lastSiphon = Number.NEGATIVE_INFINITY;
    this.lastCall = Number.NEGATIVE_INFINITY;
    this.tally.clear();
  }

  onStep(events: readonly GameEvent[], state: MatchState, playerId: number): PlayCall[] {
    const me = state.wizards.find((w) => w.id === playerId);
    const before = this.before;
    this.before = snapshot(state, me);
    const tick = state.tick;
    const released = new Set<number>();
    for (const event of events) {
      if (event.type !== 'release') continue;
      released.add(event.wizardId);
      if (event.wizardId !== playerId) continue;
      this.lastRelease = tick;
      if (event.spell === 'siphon') this.lastSiphon = tick;
    }
    if (!me || !before || me.hp <= 0) return [];
    const recentRelease = tick - this.lastRelease <= RELEASE_WINDOW;
    const found: PlayCall[] = [];

    // Desarmado: tu hechizo deshizo un proyectil rival en el aire.
    for (const event of events) {
      if (event.type !== 'clash') continue;
      const rival = before.projectiles.some(
        (p) => p.team !== me.team && near(p.pos, event.pos, CLASH_REACH),
      );
      const mine =
        recentRelease ||
        before.projectiles.some((p) => p.team === me.team && near(p.pos, event.pos, CLASH_REACH));
      // Si el que siguió fue el rival, solo lo debilitaste: no cuenta.
      const rivalSurvived =
        event.survivorId !== null &&
        state.spells.some(
          (s) => s.id === event.survivorId && s.kind === 'projectile' && s.team !== me.team,
        );
      if (rival && mine && !rivalSurvived) {
        found.push({ kind: 'disarmed', text: '¡Desarmado!', targetId: null, at: event.pos });
      }
    }

    // Interrumpido: un rival tejía y tu control se lo cortó.
    for (const wizard of state.wizards) {
      if (wizard.team === me.team || !before.channeling.has(wizard.id)) continue;
      if (wizard.channel !== null || released.has(wizard.id)) continue;
      const byYou = INTERRUPTING.some((s) => wizard.statuses[s]?.sourceId === playerId);
      if (byYou) found.push({ kind: 'interrupted', text: '¡Interrumpido!', targetId: wizard.id });
    }

    // ¡Libre!: saliste de un control mucho antes de que se acabara, con un hechizo tuyo.
    if (recentRelease) {
      for (const [status, left] of before.controls) {
        if (left > FREED_MIN_TICKS && me.statuses[status] === undefined) {
          found.push({ kind: 'freed', text: '¡Libre!', targetId: playerId });
          break;
        }
      }
    }

    // Atajado: tu Cortocircuito anuló un hechizo (y aturdió a quien lo lanzó).
    if (before.primed && me.statuses.primed === undefined) {
      const strike = events.find((e) => e.type === 'attacked' && e.targetId === playerId);
      if (strike?.type === 'attacked') {
        found.push({ kind: 'parried', text: '¡Atajado!', targetId: strike.sourceId });
      }
    }

    // Robado: tu Sifón se llevó una Esencia o un refuerzo.
    if (tick - this.lastSiphon <= SIPHON_WINDOW) {
      const zap = events.find((e) => e.type === 'zap' && near(e.to, me.pos, 0.6));
      if (zap) {
        found.push({ kind: 'stolen', text: `Robado · ${loot(before, me)}`, targetId: playerId });
        this.lastSiphon = Number.NEGATIVE_INFINITY;
      }
    }

    for (const call of found) this.tally.set(call.kind, (this.tally.get(call.kind) ?? 0) + 1);
    // Se muestra la primera; las demás del mismo momento se cuentan sin aviso.
    const first = found[0];
    if (!first || tick - this.lastCall < GAP_TICKS) return [];
    this.lastCall = tick;
    return [first];
  }
}
