import { type ElementId, type EntityId, type StatusId, TICK_RATE } from '@crisol/core';
import type { ReadingStep } from './MatchReading';

/**
 * La partida contada para todos, para el resumen después del resultado: cómo fue subiendo el
 * daño de cada mago, cuánta vida recuperó, cuántos golpes le atajó un escudo, qué bestias mató
 * y cuándo, y cuándo derribó o cayó. Solo mira (no toca la partida ni la red): en red cada
 * celular ve a todos los magos, así que todos ven el mismo resumen.
 * Los tiempos van en segundos de juego, sumando las rondas una tras otra.
 */

/** Cada cuántos segundos se anota el daño acumulado (los puntos del gráfico). */
export const STORY_SAMPLE_SECONDS = 5;
/** Una bestia que otro bando golpeó hace menos que esto y remataste tú, se la robaste. */
export const STEAL_SECONDS = 5;

/** Lo que corta un tejido a medio canalizar (ver `canAct` en el núcleo). */
const INTERRUPTING: readonly StatusId[] = [
  'stunned',
  'frozen',
  'asleep',
  'silenced',
  'airborne',
  'halted',
];

/** Los estados que atan a un rival: cuentan como control puesto por quien los lanzó. */
const CONTROL: readonly StatusId[] = [
  ...INTERRUPTING,
  'root',
  'deepRooted',
  'slow',
  'sluggish',
  'blind',
];

export interface StoryBeast {
  /** Segundo de la partida en que cayó. */
  readonly t: number;
  readonly element: ElementId;
  readonly guardian: boolean;
  /** Otro bando la venía golpeando y la remató este mago. */
  readonly stolen: boolean;
}

export interface WizardStory {
  /** Daño hecho a rivales, acumulado, un punto cada `STORY_SAMPLE_SECONDS` (empieza en 0). */
  readonly damage: readonly number[];
  readonly dealt: number;
  readonly taken: number;
  /** Vida recuperada (curas, robo de vida, pociones…), sin contar reaparecer. */
  readonly healed: number;
  /** Golpes rivales que le atajó un escudo, el Ataúd, el Espejo… */
  readonly saves: number;
  readonly beasts: readonly StoryBeast[];
  /** Segundos en que derribó a alguien. */
  readonly knockouts: readonly number[];
  /** Segundos en que cayó. */
  readonly falls: readonly number[];
  /** Tejidos rivales que cortó con un control suyo. */
  readonly interrupts: number;
  /** Segundos que tuvo atado a algún rival (cada rival cuenta aparte). */
  readonly control: number;
}

export interface StoryData {
  /** Segundos jugados en toda la partida. */
  readonly duration: number;
  /** El segundo en que empezó cada ronda después de la primera. */
  readonly rounds: readonly number[];
  readonly wizards: ReadonlyMap<EntityId, WizardStory>;
}

interface Tally {
  damage: number[];
  dealt: number;
  taken: number;
  healed: number;
  saves: number;
  beasts: StoryBeast[];
  knockouts: number[];
  falls: number[];
  interrupts: number;
  /** En pasos: se pasa a segundos al entregar. */
  control: number;
}

const fresh = (): Tally => ({
  damage: [0],
  dealt: 0,
  taken: 0,
  healed: 0,
  saves: 0,
  beasts: [],
  knockouts: [],
  falls: [],
  interrupts: 0,
  control: 0,
});

export class MatchStory {
  private readonly tallies = new Map<EntityId, Tally>();
  /** Pasos jugados en las rondas anteriores, y el último paso visto de esta. */
  private before = 0;
  private lastTick = -1;
  private round = -1;
  private readonly roundStarts: number[] = [];
  private readonly hp = new Map<EntityId, number>();
  /** Quién golpeó a cada bestia por última vez, por bando: bando → paso (de toda la partida). */
  private readonly beastHits = new Map<EntityId, Map<number, number>>();
  /** El último aviso de quién golpeó a cada mago: para saber quién lo derribó. */
  private readonly lastHitBy = new Map<EntityId, EntityId>();
  /** Quiénes estaban tejiendo en el paso anterior. */
  private channeling = new Set<EntityId>();

  private tally(id: EntityId): Tally {
    let t = this.tallies.get(id);
    if (!t) {
      t = fresh();
      this.tallies.set(id, t);
    }
    return t;
  }

  /** Pasos de toda la partida hasta ahora. */
  private get now(): number {
    return this.before + Math.max(0, this.lastTick);
  }

  onStep({ events, state, round }: Pick<ReadingStep, 'events' | 'state' | 'round'>): void {
    if (round !== this.round) {
      if (this.round !== -1) {
        this.before += Math.max(0, this.lastTick);
        this.roundStarts.push(this.before / TICK_RATE);
      }
      this.round = round;
      this.lastTick = state.tick;
      this.hp.clear();
      this.lastHitBy.clear();
      this.channeling.clear();
    }
    this.lastTick = Math.max(this.lastTick, state.tick);
    const now = this.now;
    const teamOf = new Map(state.wizards.map((w) => [w.id, w.team]));
    for (const w of state.wizards) {
      const t = this.tally(w.id);
      const before = this.hp.get(w.id);
      // Subir de 0 es reaparecer o revivir: no es vida recuperada.
      if (before !== undefined && before > 0 && w.hp > before) t.healed += w.hp - before;
      this.hp.set(w.id, w.hp);
    }
    for (const event of events) {
      if (event.type === 'hit') {
        const target = teamOf.get(event.targetId);
        if (target === undefined) continue;
        this.tally(event.targetId).taken += event.amount;
        const source = teamOf.get(event.sourceId);
        if (event.form === 'zone' || event.form === 'beast' || source === undefined) continue;
        this.lastHitBy.set(event.targetId, event.sourceId);
        if (source !== target) this.tally(event.sourceId).dealt += event.amount;
      } else if (event.type === 'attacked') {
        if (teamOf.has(event.targetId)) this.tally(event.targetId).saves++;
      } else if (event.type === 'beastHit') {
        const team = teamOf.get(event.sourceId);
        if (team === undefined) continue;
        let hits = this.beastHits.get(event.beastId);
        if (!hits) {
          hits = new Map();
          this.beastHits.set(event.beastId, hits);
        }
        hits.set(team, now);
      } else if (event.type === 'beastSlain') {
        const hits = this.beastHits.get(event.beastId);
        this.beastHits.delete(event.beastId);
        const killer = event.killerId;
        const team = killer === null ? undefined : teamOf.get(killer);
        if (killer === null || team === undefined) continue;
        const stolen = [...(hits ?? [])].some(
          ([other, tick]) => other !== team && now - tick <= STEAL_SECONDS * TICK_RATE,
        );
        this.tally(killer).beasts.push({
          t: Math.round(now / TICK_RATE),
          element: event.element,
          guardian: event.guardian,
          stolen,
        });
      } else if (event.type === 'defeated') {
        const t = Math.round(now / TICK_RATE);
        this.tally(event.wizardId).falls.push(t);
        const by = this.lastHitBy.get(event.wizardId);
        if (by !== undefined && teamOf.get(by) !== teamOf.get(event.wizardId)) {
          this.tally(by).knockouts.push(t);
        }
      }
    }
    this.countControl(events, state);
    // Un punto del gráfico cada tanto: el daño acumulado de cada uno hasta ese momento.
    const sample = STORY_SAMPLE_SECONDS * TICK_RATE;
    for (const t of this.tallies.values()) {
      while (t.damage.length * sample <= now) t.damage.push(t.dealt);
    }
  }

  /**
   * El control de cada uno: cuánto tuvo atado a cada rival y cuántas veces le cortó un tejido
   * (tejía en el paso anterior, ya no teje, no soltó nada y tiene encima un control tuyo).
   */
  private countControl(events: ReadingStep['events'], state: ReadingStep['state']): void {
    const released = new Set<EntityId>();
    for (const event of events) if (event.type === 'release') released.add(event.wizardId);
    const teamOf = new Map(state.wizards.map((w) => [w.id, w.team]));
    const rivalSource = (target: { id: EntityId; team: number }, source: EntityId): boolean => {
      const team = teamOf.get(source);
      return source !== target.id && team !== undefined && team !== target.team;
    };
    for (const w of state.wizards) {
      if (w.hp <= 0) continue;
      const sources = new Set<EntityId>();
      for (const status of CONTROL) {
        const source = w.statuses[status]?.sourceId;
        if (source !== undefined && rivalSource(w, source)) sources.add(source);
      }
      for (const source of sources) this.tally(source).control++;
      if (this.channeling.has(w.id) && w.channel === null && !released.has(w.id)) {
        const by = INTERRUPTING.map((s) => w.statuses[s]?.sourceId).find(
          (source) => source !== undefined && rivalSource(w, source),
        );
        if (by !== undefined) this.tally(by).interrupts++;
      }
    }
    this.channeling = new Set(state.wizards.filter((w) => w.channel !== null).map((w) => w.id));
  }

  get data(): StoryData {
    const wizards = new Map<EntityId, WizardStory>();
    for (const [id, t] of this.tallies) {
      wizards.set(id, {
        ...t,
        // El último punto, con lo que llevaba al terminar.
        damage: [...t.damage, t.dealt].map(Math.round),
        dealt: Math.round(t.dealt),
        taken: Math.round(t.taken),
        healed: Math.round(t.healed),
        control: Math.round(t.control / TICK_RATE),
      });
    }
    return { duration: Math.round(this.now / TICK_RATE), rounds: [...this.roundStarts], wizards };
  }
}
