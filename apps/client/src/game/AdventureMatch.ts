import {
  type AdventureFoe,
  type AdventureNpc,
  type AdventureZone,
  LEARNING_BOT_PROFILES,
  NO_OMEN,
  type StoryLine,
} from '@crisol/content';
import {
  BotController,
  type Controller,
  combineMods,
  createMatch,
  createSeries,
  type ElementId,
  findPath,
  type GameEvent,
  type GameRules,
  type MatchState,
  type SeriesState,
  stepMatch,
  TICK_RATE,
  type Vec2,
  type Wizard,
} from '@crisol/core';
import type { MatchOptions, MatchStage } from './LocalMatch';
import type { MatchSummary, MatchView } from './MatchView';

const PLAYER = 1;
/** Tan lejos que la zona nunca se cierra ni se acaba el tiempo. */
const ENDLESS = 1_000_000_000;
/** A qué distancia alguien te habla. */
const TALK_REACH = 2.4;
/** A qué distancia se recoge algo. */
const PICKUP_REACH = 1.4;
/** Cada cuántos pasos se vuelve a trazar el hilo que guía (tres veces por segundo). */
const GUIDE_EVERY = 10;

/** Lo que la pantalla tiene que mostrar después de un paso de la zona. */
export type AdventureHappening =
  /** Alguien habla o pasa algo: la zona se detiene mientras se ve. */
  | { readonly kind: 'lines'; readonly lines: readonly StoryLine[] }
  /** Una pista corta, sin detener la zona. */
  | { readonly kind: 'hint'; readonly text: string }
  /** Algo nuevo en el diario. */
  | { readonly kind: 'gain'; readonly item: string }
  /** Llegaste a la salida: sigue la aventura. */
  | { readonly kind: 'exit' }
  /** Caíste: la zona empieza de nuevo. */
  | { readonly kind: 'fell' };

/** Lo que la zona necesita saber de lo que ya llevas y de lo que ya pasó. */
export interface AdventureMemory {
  has(id: string): boolean;
  gain(item: string): boolean;
  mark(id: string): void;
}

interface FoeSeat {
  readonly id: number;
  readonly foe: AdventureFoe;
  readonly brain: Controller;
  /** Duerme hasta que un ojo te ve. */
  asleep: boolean;
  /** Ya cayó: no vuelve. */
  down: boolean;
}

/**
 * Una zona de la aventura que se recorre con tu mago: como el entrenamiento, una ronda sin fin
 * en el celular, sin red. La gente es un mago más de tu lado que no teje (los niños de la ronda
 * giran solos); los enemigos son magos de la IA que solo tejen lo que saben. Lo que pasa (alguien
 * habla, recoges algo, llegas a la salida, caes) sale en `takeHappenings`.
 */
export class AdventureMatch implements MatchView {
  readonly options: MatchOptions;
  readonly series: SeriesState = createSeries(2);
  readonly stage: MatchStage = { kind: 'playing' };
  readonly omen = NO_OMEN;
  readonly affinities: ReadonlyMap<number, ElementId | null>;
  readonly playerId = PLAYER;
  readonly endless = true;
  readonly roundNumber = 1;
  readonly rules: GameRules;
  state: MatchState;
  /** Mientras alguien habla, la zona no avanza. */
  paused = false;
  /** Quién es cada mago que no eres tú: la gente y los enemigos, por id. */
  readonly npcs = new Map<number, AdventureNpc>();
  readonly foes = new Map<number, FoeSeat>();
  private readonly previous = new Map<number, Vec2>();
  private happenings: AdventureHappening[] = [];
  /** El camino del hilo que guía, de ti a lo que sigue (vacío: nada que mostrar). */
  guide: readonly Vec2[] = [];
  private exited = false;

  constructor(
    readonly zone: AdventureZone,
    base: GameRules,
    private readonly human: Controller,
    private readonly memory: AdventureMemory,
    affinity: ElementId | null,
    seed: number,
  ) {
    this.rules = {
      ...base,
      arenaRadius: zone.arenaRadius,
      map: zone.map,
      // Sin bestias sueltas: en la zona solo está lo que pone el guion.
      beasts: { ...base.beasts, count: 0 },
      round: {
        ...base.round,
        huntEndTick: ENDLESS,
        convergenceEndTick: ENDLESS + 1,
        durationTicks: ENDLESS + 2,
      },
    };
    this.options = { mode: { kind: 'duel' }, deathRule: 'out', affinity, botLevel: 'apprentice' };
    const people = zone.npcs.map((npc) => ({ team: 0, spawn: npc.pos, knows: QUIET }));
    const foes = zone.foes.map((foe) => ({
      team: 1,
      spawn: foe.pos,
      knows: foe.knows,
      mods: combineMods({ maxHp: (foe.hp ?? base.wizard.maxHp) / base.wizard.maxHp }),
    }));
    this.state = createMatch(
      {
        seed,
        deathRule: 'out',
        wizards: [{ team: 0, spawn: zone.start, knows: zone.knows }, ...people, ...foes],
      },
      this.rules,
    );
    const affinities = new Map<number, ElementId | null>([[PLAYER, affinity]]);
    zone.npcs.forEach((npc, i) => {
      const id = PLAYER + 1 + i;
      this.npcs.set(id, npc);
      affinities.set(id, null);
      const wizard = this.wizard(id);
      if (wizard && npc.facing !== undefined) {
        wizard.facing = { x: Math.sin(npc.facing), z: Math.cos(npc.facing) };
      }
    });
    zone.foes.forEach((foe, i) => {
      const id = PLAYER + 1 + zone.npcs.length + i;
      affinities.set(id, 'umbra');
      const brain = new BotController((seed ^ Math.imul(id, 0x5bd1e995)) >>> 0, this.rules, {
        ...LEARNING_BOT_PROFILES.apprentice,
        focus: PLAYER,
      });
      this.foes.set(id, { id, foe, brain, asleep: foe.sleeps === true, down: false });
    });
    this.affinities = affinities;
    // Los que duermen no están a la vista hasta que despiertan.
    for (const seat of this.foes.values()) if (seat.asleep) this.park(seat.id);
    this.check();
    this.traceGuide();
  }

  get player(): Wizard {
    return this.wizard(PLAYER) as Wizard;
  }

  /** Lo que pasó desde la última vez que se preguntó. */
  takeHappenings(): AdventureHappening[] {
    const out = this.happenings;
    this.happenings = [];
    return out;
  }

  /** Los que no se ven: los enemigos dormidos o ya caídos. */
  isHidden(id: number): boolean {
    const seat = this.foes.get(id);
    return seat !== undefined && (seat.asleep || seat.down);
  }

  /** Las cosas que se pueden recoger ahora (para dibujarlas). */
  pickupsInSight(): { readonly item: string; readonly pos: Vec2 }[] {
    return this.zone.pickups.filter(
      (p) => !this.memory.has(p.item) && (!p.needs || this.memory.has(p.needs)),
    );
  }

  /** Si la salida ya deja pasar (para dibujarla encendida). */
  get exitOpen(): boolean {
    const need = this.zone.exit.needs;
    return (!need || this.memory.has(need)) && !this.fighting;
  }

  step(): readonly GameEvent[] {
    if (this.paused || this.exited) return [];
    this.previous.clear();
    for (const w of this.state.wizards) this.previous.set(w.id, w.pos);
    for (const spell of this.state.spells) {
      if (
        spell.kind === 'projectile' ||
        spell.kind === 'summon' ||
        spell.kind === 'sweeper' ||
        spell.kind === 'guidedBolt'
      ) {
        this.previous.set(spell.id, spell.pos);
      }
    }
    const intents = new Map([[PLAYER, this.human.intentsFor(this.state, this.player)]]);
    for (const seat of this.foes.values()) {
      const self = this.wizard(seat.id);
      if (self && !seat.asleep && !seat.down) {
        intents.set(seat.id, seat.brain.intentsFor(this.state, self));
      }
    }
    stepMatch(this.state, intents, this.rules);
    this.state.winnerTeam = null;
    this.moveRonda();
    // La gente no cae: lo que le llegue de rebote no la toca.
    for (const id of this.npcs.keys()) {
      const npc = this.wizard(id);
      if (npc) {
        npc.hp = npc.maxHp;
        npc.fallen = null;
        npc.statuses = {};
      }
    }
    this.updateFoes();
    if (this.player.fallen) {
      this.exited = true;
      this.happenings.push({ kind: 'fell' });
      return this.state.events;
    }
    // Sin pelea a la vista, la vida vuelve: la zona no castiga por explorar.
    if (!this.fighting) this.player.hp = this.player.maxHp;
    this.check();
    if (this.state.tick % GUIDE_EVERY === 0) this.traceGuide();
    return this.state.events;
  }

  chooseGlyph(): void {}

  matchSummary(): MatchSummary | null {
    return null;
  }

  glyphsOf(): readonly [] {
    return [];
  }

  interpolated(id: number, current: Vec2, alpha: number): Vec2 {
    const before = this.previous.get(id);
    if (!before) return current;
    return {
      x: before.x + (current.x - before.x) * alpha,
      z: before.z + (current.z - before.z) * alpha,
    };
  }

  /**
   * Lo que sigue en la zona, en orden: un enemigo despierto, alguien que todavía tiene algo que
   * decirte (en el orden del guion) o la salida, si ya deja pasar. Lo optativo (los recovecos,
   * los niños de la ronda) no se marca: se descubre.
   */
  goal(): Vec2 | null {
    const here = this.player.pos;
    let nearest: Vec2 | null = null;
    for (const seat of this.foes.values()) {
      if (seat.asleep || seat.down) continue;
      const pos = this.wizard(seat.id)?.pos;
      if (pos && (!nearest || distance(pos, here) < distance(nearest, here))) nearest = pos;
    }
    if (nearest) return nearest;
    for (const [id, npc] of this.npcs) {
      if (npc.circles || !npc.lines || this.memory.has(`${this.zone.id}:${npc.id}`)) continue;
      return this.wizard(id)?.pos ?? null;
    }
    return this.exitOpen ? this.zone.exit.pos : null;
  }

  private traceGuide(): void {
    const goal = this.goal();
    const here = this.player.pos;
    if (!goal || distance(goal, here) < TALK_REACH) {
      this.guide = [];
      return;
    }
    const path = findPath(here, goal, this.rules);
    this.guide = path.length > 0 ? [here, ...path] : [here, goal];
  }

  /** Si hay enemigos despiertos y en pie. */
  private get fighting(): boolean {
    for (const seat of this.foes.values()) if (!seat.asleep && !seat.down) return true;
    return false;
  }

  private wizard(id: number): Wizard | undefined {
    return this.state.wizards.find((w) => w.id === id);
  }

  /** Los niños de la ronda giran alrededor del brasero, mirando hacia adelante. */
  private moveRonda(): void {
    for (const [id, npc] of this.npcs) {
      const circle = npc.circles;
      const wizard = this.wizard(id);
      if (!circle || !wizard) continue;
      const dx = wizard.pos.x - circle.center.x;
      const dz = wizard.pos.z - circle.center.z;
      const radius = Math.hypot(dx, dz) || 1;
      const angle = Math.atan2(dx, dz) + circle.speed / TICK_RATE;
      wizard.pos = {
        x: circle.center.x + Math.sin(angle) * radius,
        z: circle.center.z + Math.cos(angle) * radius,
      };
      wizard.facing = { x: Math.cos(angle), z: -Math.sin(angle) };
    }
  }

  /** Los ojos despiertan a los dormidos; el que cae, queda fuera. */
  private updateFoes(): void {
    const player = this.player;
    const seen =
      !player.statuses.veiled &&
      this.zone.watchers.some((w) => distance(w.pos, player.pos) <= w.range);
    for (const seat of this.foes.values()) {
      const wizard = this.wizard(seat.id);
      if (!wizard) continue;
      if (seat.asleep) {
        if (seen) {
          seat.asleep = false;
          wizard.fallen = null;
          wizard.hp = wizard.maxHp;
        } else {
          this.park(seat.id);
        }
        continue;
      }
      if (wizard.fallen) seat.down = true;
      if (seat.down) {
        wizard.hp = 0;
        wizard.fallen = { respawnTicks: null, reviveProgress: 0 };
        if (player.lockTarget === seat.id) player.lockTarget = null;
      }
    }
    if (this.foes.size > 0 && [...this.foes.values()].every((s) => s.down)) {
      this.memory.mark('hebras');
    }
  }

  /** Un dormido: caído e invisible, sin tejido, hasta que despierte. */
  private park(id: number): void {
    const wizard = this.wizard(id);
    if (!wizard) return;
    wizard.hp = 0;
    wizard.weave = [];
    wizard.channel = null;
    wizard.fallen = { respawnTicks: null, reviveProgress: 0 };
  }

  /** Lo que se dispara por estar donde estás o por tener lo que tienes. */
  private check(): void {
    const zone = this.zone;
    const memory = this.memory;
    const here = this.player.pos;
    const lines: StoryLine[] = [];
    const gains: string[] = [];
    const hints: string[] = [];
    const give = (item?: string): void => {
      if (item && memory.gain(item)) gains.push(item);
    };
    for (const moment of zone.moments) {
      const key = `${zone.id}:${moment.id}`;
      if (memory.has(key)) continue;
      if (moment.needs && !memory.has(moment.needs)) continue;
      if (moment.at && distance(moment.at.pos, here) > moment.at.radius) continue;
      memory.mark(key);
      lines.push(...moment.lines);
      if (moment.hint) hints.push(moment.hint);
      give(moment.gives);
      if (moment.sets) memory.mark(moment.sets);
    }
    for (const [id, npc] of this.npcs) {
      const wizard = this.wizard(id);
      if (!wizard || distance(wizard.pos, here) > TALK_REACH) continue;
      const first = `${zone.id}:${npc.id}`;
      if (npc.lines && !memory.has(first)) {
        memory.mark(first);
        lines.push(...npc.lines);
        give(npc.gives);
        if (npc.sets) memory.mark(npc.sets);
        // Se vuelve hacia ti al hablar.
        const dx = here.x - wizard.pos.x;
        const dz = here.z - wizard.pos.z;
        const d = Math.hypot(dx, dz) || 1;
        if (!npc.circles) wizard.facing = { x: dx / d, z: dz / d };
      }
      for (const answer of npc.answers ?? []) {
        const key = `${zone.id}:${npc.id}:${answer.needs}`;
        if (memory.has(key) || !memory.has(answer.needs)) continue;
        memory.mark(key);
        lines.push(...answer.lines);
        if (answer.sets) memory.mark(answer.sets);
        break;
      }
    }
    for (const pickup of this.pickupsInSight()) {
      if (distance(pickup.pos, here) > PICKUP_REACH) continue;
      const full = zone.pickups.find((p) => p.item === pickup.item);
      give(pickup.item);
      if (full?.lines) lines.push(...full.lines);
    }
    if (lines.length > 0) this.happenings.push({ kind: 'lines', lines });
    for (const item of gains) this.happenings.push({ kind: 'gain', item });
    for (const text of hints) this.happenings.push({ kind: 'hint', text });
    if (lines.length === 0 && this.exitOpen && distance(zone.exit.pos, here) <= zone.exit.radius) {
      this.exited = true;
      this.happenings.push({ kind: 'exit' });
    }
  }
}

/** La gente de la zona no teje nada. */
const QUIET = { elements: [], maxWeave: 1 } as const;

function distance(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}
