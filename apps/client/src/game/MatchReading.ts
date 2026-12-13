import { SPELL_INTENTS, visibleEnemies } from '@crisol/content';
import {
  type EntityId,
  type GameEvent,
  type GameRules,
  liveRules,
  type MatchState,
  SPELL_WEAVES,
  type SpellForm,
  type SpellId,
  spellOf,
  TICK_RATE,
  type Vec2,
  type Weave,
  type Wizard,
} from '@crisol/core';
import { PLAN_MOMENTS, type Plan } from './BattlePlan';

/** A qué distancia de ti un rival ya está "en pelea" (para contar cobertura y cansancio). */
export const FIGHT_RANGE = 14;
/** Cuántas invocaciones rivales a tu alrededor ya son "te rodearon". */
export const CROWD_SUMMONS = 2;
/** El radio en que se cuentan las invocaciones rivales a tu alrededor. */
export const CROWD_RADIUS = 8;
/** Pegado a un árbol, roca o ruina: a esta distancia de su borde, cuenta como cubierto. */
export const COVER_MARGIN = 1.5;
/** Los primeros segundos de cada ronda (los minutos iniciales, cuando cubrirse rinde más). */
export const EARLY_SECONDS = 45;
/** Un rival que estuvo escondido hace menos que esto (en segundos) pega "desde lo oculto". */
const HIDDEN_GRACE_SECONDS = 2;
/** Un hechizo tuyo lanzado más allá de su alcance por este margen no llega. */
const RANGE_SLACK = 1.15;
/** Los trabajos que apuntan a alguien: para esos, el alcance importa. */
const AIMED_JOBS = new Set(['projectile', 'strike']);
/** Los hechizos que te protegen (escudo, coraza, devolver o atraer proyectiles). */
export const GUARD_SPELLS: ReadonlySet<SpellId> = new Set<SpellId>([
  'obsidian',
  'bubble',
  'humanRod',
  'waterMirror',
]);
/** Un escudo que en estos segundos no atajó ningún golpe rival se gastó al aire. */
export const GUARD_SECONDS = 4;

/**
 * Lo que el maestro ve de una partida, solo de ti: cómo te ganaron y cómo jugaste. Son números
 * sueltos (se guardan tal cual en la memoria de partidas); el maestro decide qué decir con ellos.
 * Los tiempos van en pasos de la simulación.
 */
export interface MatchRead {
  /** Daño que te hicieron los rivales (sin la zona ni las bestias). */
  readonly taken: number;
  /** Ese daño según qué trabajo hacía el hechizo que te pegó (proyectil, invocación, zona…). */
  readonly byJob: Readonly<Record<string, number>>;
  /** Daño de rivales que no veías (niebla, árboles en medio, Velo, Bosque maldito…). */
  readonly unseen: number;
  /** Daño de rivales que estaban escondidos justo antes (Velo, Bosque maldito, Sombra prestada). */
  readonly fromHiding: number;
  /** Daño que te hicieron desde más lejos de lo que alcanza lo tuyo. */
  readonly outranged: number;
  /** Lo más lejos que alcanza lo que daña de tu tríada (null si nada apunta). */
  readonly reach: number | null;
  /** Daño de proyectiles en los primeros segundos de cada ronda. */
  readonly earlyProjectiles: number;
  /**
   * Daño de proyectiles que recibiste teniendo con qué moverte, listo y sin cansar: lo de tu
   * tríada que te mueve, o Paso (se teje aunque no esté en la tríada).
   */
  readonly dodgeable: number;
  /** Golpes rivales que te atajó un escudo (o el Ataúd, el Espejo…). */
  readonly saves: number;
  /** Pasos con dos o más invocaciones rivales a tu alrededor. */
  readonly crowdTicks: number;
  /** Pasos con un rival cerca (en pelea), y de esos, cuántos pegado a algo sólido. */
  readonly fightTicks: number;
  readonly coverTicks: number;
  /** Pasos en pelea con todo lo de tu tríada esperando a que descanse su elemento. */
  readonly tiredTicks: number;
  /** Hechizos tuyos lanzados con el rival más cerca fuera de su alcance. */
  readonly outOfReach: number;
  /** Campamentos de bestias que cayeron por tu equipo y por los rivales (sin el Guardián). */
  readonly campsMine: number;
  readonly campsRival: number;
  /** Daño que les hiciste a los magos rivales. */
  readonly dealt: number;
  /** Cuántas veces te protegiste (escudo, coraza, espejo…), y cuántas no atajaron nada. */
  readonly guards: number;
  readonly guardsWasted: number;
  /** Cuántas veces entró cada seguidilla tuya (por id). */
  readonly combos: Readonly<Record<string, number>>;
}

/** Lo que una partida guardada antes de que el maestro mirara esto no trae. */
export const READ_EXTRAS: Pick<MatchRead, 'dealt' | 'guards' | 'guardsWasted' | 'combos'> = {
  dealt: 0,
  guards: 0,
  guardsWasted: 0,
  combos: {},
};

/** Lo que el lector necesita de afuera, sin tocar el DOM ni el almacenamiento. */
export interface ReadingContext {
  readonly playerId: EntityId;
  readonly rules: GameRules;
  /** La tríada que llevas. */
  readonly triad: Plan;
  /** El hechizo que más probablemente causó un golpe (lo sabe `LastBlow`). */
  readonly blame: (
    sourceId: EntityId,
    form: SpellForm | 'zone' | 'beast',
    tick: number,
  ) => SpellId | null;
  /** Qué trabajo hace un hechizo en el campo (proyectil, invocación, zona…). */
  readonly jobOf: (spell: SpellId) => string | null;
  /** Hasta dónde llega un hechizo, si apunta (null si no). */
  readonly reachOf: (spell: SpellId) => number | null;
}

/** Lo de un paso que no viene en los avisos. */
export interface ReadingStep {
  readonly events: readonly GameEvent[];
  readonly state: MatchState;
  /** Si se está jugando (no en la pausa entre rondas ni en la cuenta atrás). */
  readonly playing: boolean;
  /** La ronda en curso: al cambiar, vuelve a contar el comienzo. */
  readonly round: number;
}

const dist = (a: Vec2, b: Vec2): number => Math.hypot(a.x - b.x, a.z - b.z);

/**
 * Junta, paso a paso, lo que el maestro necesita para aconsejarte: de dónde vino el daño (qué
 * clase de hechizo, desde dónde, si veías a quien te pegó, si estaba escondido), cuánto te
 * rodearon invocaciones, si te cubrías tras algo sólido en los primeros segundos, si tu tríada
 * se quedaba cansada, si lanzabas fuera de alcance, si tenías con qué esquivar y no lo usaste,
 * cuánto daño hiciste, cuántos escudos pusiste y cuántos se gastaron al aire, y
 * quién se quedó con los campamentos. Solo lee: no cambia la partida.
 */
export class MatchReading {
  private taken = 0;
  private readonly byJob = new Map<string, number>();
  private unseen = 0;
  private fromHiding = 0;
  private outranged = 0;
  private earlyProjectiles = 0;
  private dodgeable = 0;
  private saves = 0;
  private crowdTicks = 0;
  private fightTicks = 0;
  private coverTicks = 0;
  private tiredTicks = 0;
  private outOfReach = 0;
  private campsMine = 0;
  private campsRival = 0;
  private dealt = 0;
  private guards = 0;
  private guardsWasted = 0;
  /** El escudo puesto que todavía puede atajar algo: desde cuándo, y si ya atajó. */
  private guard: { readonly tick: number; useful: boolean } | null = null;
  private lastTick = -1;
  private round = -1;
  private roundStart = 0;
  /** El último paso en que cada rival estaba escondido. */
  private readonly hiddenAt = new Map<EntityId, number>();
  private readonly reach: number | null;
  private readonly moves: readonly Weave[];
  private readonly triadWeaves: readonly Weave[];

  constructor(private readonly ctx: ReadingContext) {
    const weaves = PLAN_MOMENTS.flatMap((moment) => {
      const slot = ctx.triad[moment];
      if (!slot) return [];
      if (slot.kind === 'spell') return [slot.weave];
      const first = slot.combo.steps[0];
      return first && 'spell' in first ? [SPELL_WEAVES[first.spell]] : [];
    });
    this.triadWeaves = weaves;
    const reaches = weaves.flatMap((w) => {
      const id = spellOf(w);
      const job = id ? ctx.jobOf(id) : null;
      const reach = id && job && AIMED_JOBS.has(job) ? ctx.reachOf(id) : null;
      return reach ? [reach] : [];
    });
    this.reach = reaches.length > 0 ? Math.max(...reaches) : null;
    this.moves = [
      ...weaves.filter((w) => {
        const id = spellOf(w);
        return id !== null && SPELL_INTENTS[id] === 'movement';
      }),
      SPELL_WEAVES.step,
    ];
  }

  /** Lo que pasó en un paso. */
  onStep(step: ReadingStep): void {
    const { state, events } = step;
    const me = state.wizards.find((w) => w.id === this.ctx.playerId);
    if (!me) return;
    if (step.round !== this.round) {
      this.round = step.round;
      this.roundStart = state.tick;
    }
    const tick = state.tick;
    if (this.guard && tick - this.guard.tick > GUARD_SECONDS * TICK_RATE) this.closeGuard();
    const span = this.lastTick < 0 ? 1 : Math.min(10, Math.max(0, tick - this.lastTick));
    this.lastTick = tick;
    const rivals = state.wizards.filter((w) => w.team !== me.team);
    for (const rival of rivals) {
      const st = rival.statuses;
      if (st.veiled || st.shrouded || st.shadowed) this.hiddenAt.set(rival.id, tick);
    }
    let seen: Set<number> | null = null;
    const sees = (id: EntityId): boolean => {
      seen ??= visibleEnemies(state, me.team, this.ctx.rules);
      return seen.has(id);
    };
    if (step.playing && span > 0 && me.hp > 0) this.countTime(state, me, rivals, span, sees);
    for (const event of events) this.onEvent(event, state, me, sees);
  }

  /** Lo que se cuenta por tiempo: rodeado, en pelea, cubierto y cansado. */
  private countTime(
    state: MatchState,
    me: Wizard,
    rivals: readonly Wizard[],
    span: number,
    sees: (id: EntityId) => boolean,
  ): void {
    const around = state.spells.filter(
      (s) =>
        s.kind === 'summon' &&
        s.team !== me.team &&
        s.hp > 0 &&
        dist(s.pos, me.pos) <= CROWD_RADIUS,
    ).length;
    if (around >= CROWD_SUMMONS) this.crowdTicks += span;
    const near = rivals.some((r) => r.hp > 0 && sees(r.id) && dist(r.pos, me.pos) <= FIGHT_RANGE);
    if (!near) return;
    this.fightTicks += span;
    const obstacles = liveRules(state, this.ctx.rules).map.obstacles;
    if (obstacles.some((o) => dist(o, me.pos) <= o.radius + COVER_MARGIN)) this.coverTicks += span;
    const tired = (w: Weave): boolean => w.some((e) => me.fatigue[e] > 0);
    if (this.triadWeaves.length > 0 && this.triadWeaves.every(tired)) this.tiredTicks += span;
  }

  private onEvent(
    event: GameEvent,
    state: MatchState,
    me: Wizard,
    sees: (id: EntityId) => boolean,
  ): void {
    const rival = (id: EntityId | null): Wizard | null => {
      const w = id === null ? null : state.wizards.find((x) => x.id === id);
      return w && w.team !== me.team ? w : null;
    };
    if (event.type === 'hit' && event.sourceId === me.id && rival(event.targetId)) {
      this.dealt += event.amount;
    } else if (event.type === 'hit' && event.targetId === me.id) {
      const source = rival(event.sourceId);
      if (!source || event.form === 'zone' || event.form === 'beast') return;
      if (this.guard) this.guard.useful = true;
      const amount = event.amount;
      this.taken += amount;
      const spell = this.ctx.blame(event.sourceId, event.form, state.tick);
      const job = (spell && this.ctx.jobOf(spell)) ?? 'other';
      this.byJob.set(job, (this.byJob.get(job) ?? 0) + amount);
      if (!sees(source.id)) this.unseen += amount;
      const hidden = this.hiddenAt.get(source.id);
      if (hidden !== undefined && state.tick - hidden <= HIDDEN_GRACE_SECONDS * TICK_RATE) {
        this.fromHiding += amount;
      }
      if (this.reach !== null && dist(source.pos, me.pos) > this.reach) this.outranged += amount;
      if (job === 'projectile') {
        if (state.tick - this.roundStart <= EARLY_SECONDS * TICK_RATE) {
          this.earlyProjectiles += amount;
        }
        if (this.moves.some((w) => w.every((e) => me.fatigue[e] <= 0))) this.dodgeable += amount;
      }
    } else if (event.type === 'attacked' && event.targetId === me.id && rival(event.sourceId)) {
      this.saves++;
      if (this.guard) this.guard.useful = true;
    } else if (event.type === 'cast' && event.wizardId === me.id) {
      const id = spellOf(event.weave);
      if (id && GUARD_SPELLS.has(id)) {
        this.closeGuard();
        this.guards++;
        this.guard = { tick: state.tick, useful: false };
      }
      const job = id ? this.ctx.jobOf(id) : null;
      const reach = id && job && AIMED_JOBS.has(job) ? this.ctx.reachOf(id) : null;
      if (reach === null) return;
      const nearest = Math.min(
        ...state.wizards
          .filter((w) => w.team !== me.team && w.hp > 0 && sees(w.id))
          .map((w) => dist(w.pos, me.pos)),
      );
      if (Number.isFinite(nearest) && nearest > reach * RANGE_SLACK) this.outOfReach++;
    } else if (event.type === 'beastSlain' && !event.guardian && event.killerId !== null) {
      const killer = state.wizards.find((w) => w.id === event.killerId);
      if (!killer) return;
      if (killer.team === me.team) this.campsMine++;
      else this.campsRival++;
    }
  }

  /** Termina de mirar el escudo puesto: si no atajó nada, se gastó al aire. */
  private closeGuard(): void {
    if (this.guard && !this.guard.useful) this.guardsWasted++;
    this.guard = null;
  }

  /** Lo leído hasta ahora (el daño, redondeado: se guarda tal cual). */
  get read(): MatchRead {
    const r = Math.round;
    return {
      taken: r(this.taken),
      byJob: Object.fromEntries([...this.byJob].map(([job, amount]) => [job, r(amount)])),
      unseen: r(this.unseen),
      fromHiding: r(this.fromHiding),
      outranged: r(this.outranged),
      reach: this.reach,
      earlyProjectiles: r(this.earlyProjectiles),
      dodgeable: r(this.dodgeable),
      saves: this.saves,
      crowdTicks: this.crowdTicks,
      fightTicks: this.fightTicks,
      coverTicks: this.coverTicks,
      tiredTicks: this.tiredTicks,
      outOfReach: this.outOfReach,
      campsMine: this.campsMine,
      campsRival: this.campsRival,
      dealt: r(this.dealt),
      guards: this.guards,
      guardsWasted: this.guardsWasted,
      combos: {},
    };
  }
}
