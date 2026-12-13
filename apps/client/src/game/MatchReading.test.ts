import { DUEL_RULES } from '@crisol/content';
import {
  createMatch,
  type GameEvent,
  type GameRules,
  type MatchState,
  SPELL_WEAVES,
  type SpellId,
  TICK_RATE,
  type Wizard,
} from '@crisol/core';
import { describe, expect, it } from 'vitest';
import type { Plan } from './BattlePlan';
import { MatchReading, type ReadingContext } from './MatchReading';

/** Un campo sin árboles ni bestias, para que nada tape la vista salvo lo que ponga la prueba. */
const OPEN: GameRules = { ...DUEL_RULES, map: { ...DUEL_RULES.map, obstacles: [], camps: [] } };

const TRIAD: Plan = {
  attack: { kind: 'spell', weave: SPELL_WEAVES.spark },
  defense: { kind: 'spell', weave: SPELL_WEAVES.step },
  finish: null,
};

/** Tú (1) en el origen y el rival (2) a 8 m. */
function duel(rules: GameRules = OPEN, far = 8): MatchState {
  return createMatch(
    {
      seed: 1,
      deathRule: 'out',
      wizards: [
        { team: 0, spawn: { x: 0, z: 0 } },
        { team: 1, spawn: { x: 0, z: far } },
      ],
    },
    rules,
  );
}

const JOBS: Partial<Record<SpellId, string>> = {
  spark: 'projectile',
  fireball: 'projectile',
  step: 'mobility',
};

function reader(over: Partial<ReadingContext> = {}, rules: GameRules = OPEN): MatchReading {
  return new MatchReading({
    playerId: 1,
    rules,
    triad: TRIAD,
    blame: () => 'fireball',
    jobOf: (spell) => JOBS[spell] ?? null,
    reachOf: (spell) => (spell === 'spark' ? 6 : null),
    ...over,
  });
}

const hit = (amount: number): GameEvent =>
  ({ type: 'hit', targetId: 1, sourceId: 2, amount, form: 'projectile' }) as GameEvent;

function wizard(state: MatchState, id: number): Wizard {
  const w = state.wizards.find((x) => x.id === id);
  if (!w) throw new Error(`sin mago ${id}`);
  return w;
}

function step(r: MatchReading, state: MatchState, events: GameEvent[] = [], ticks = 1): void {
  state.tick += ticks;
  r.onStep({ events, state, playing: true, round: 1 });
}

describe('MatchReading', () => {
  it('cuenta de qué clase de hechizo vino el daño, desde dónde y si tenías con qué esquivar', () => {
    const state = duel();
    const r = reader();
    step(r, state, [hit(20)]);
    const read = r.read;
    expect(read.taken).toBe(20);
    expect(read.byJob).toEqual({ projectile: 20 });
    // Te pegan desde 8 m y lo tuyo llega a 6 m.
    expect(read.reach).toBe(6);
    expect(read.outranged).toBe(20);
    expect(read.earlyProjectiles).toBe(20);
    // Paso estaba listo y no lo usaste.
    expect(read.dodgeable).toBe(20);
    expect(read.unseen).toBe(0);
  });

  it('sin con qué moverte descansado, el proyectil no cuenta como esquivable', () => {
    const state = duel();
    wizard(state, 1).fatigue.tormenta = 30;
    const r = reader();
    step(r, state, [hit(20)]);
    expect(r.read.dodgeable).toBe(0);
  });

  it('pasado el comienzo de la ronda, el proyectil ya no es "de los primeros segundos"', () => {
    const state = duel();
    const r = reader();
    step(r, state);
    step(r, state, [hit(10)], 50 * TICK_RATE);
    expect(r.read.earlyProjectiles).toBe(0);
  });

  it('el daño de un rival escondido o que no veías se anota aparte', () => {
    // Un árbol entre los dos: no lo ves.
    const rules: GameRules = {
      ...OPEN,
      map: { ...OPEN.map, obstacles: [{ x: 0, z: 6, radius: 1.2, kind: 'tree' }] },
    };
    const state = duel(rules, 12);
    const r = reader({}, rules);
    wizard(state, 2).statuses.veiled = { ticks: 60, sourceId: 2 } as never;
    step(r, state);
    delete wizard(state, 2).statuses.veiled;
    step(r, state, [hit(15)]);
    expect(r.read.fromHiding).toBe(15);
    expect(r.read.unseen).toBe(15);
  });

  it('la zona, las bestias y los golpes a otros no cuentan', () => {
    const state = duel();
    const r = reader();
    step(r, state, [
      { type: 'hit', targetId: 1, sourceId: 2, amount: 9, form: 'zone' } as GameEvent,
      { type: 'hit', targetId: 2, sourceId: 1, amount: 9, form: 'projectile' } as GameEvent,
    ]);
    expect(r.read.taken).toBe(0);
  });

  it('cuenta cuando te rodean invocaciones rivales', () => {
    const state = duel();
    const summon = (id: number, x: number) =>
      ({
        kind: 'summon',
        summon: 'wisp',
        id,
        ownerId: 2,
        team: 1,
        hp: 10,
        pos: { x, z: 2 },
      }) as never;
    state.spells.push(summon(50, 1), summon(51, -1));
    const r = reader();
    step(r, state);
    step(r, state, [], 3);
    expect(r.read.crowdTicks).toBe(4);
  });

  it('en pelea, cuenta el tiempo pegado a algo sólido y con la tríada cansada', () => {
    const rules: GameRules = {
      ...OPEN,
      map: { ...OPEN.map, obstacles: [{ x: 1.5, z: -1, radius: 0.8, kind: 'tree' }] },
    };
    const state = duel(rules);
    const me = wizard(state, 1);
    me.fatigue.brasa = 30;
    me.fatigue.tormenta = 30;
    const r = reader({}, rules);
    step(r, state);
    step(r, state, [], 2);
    expect(r.read.fightTicks).toBe(3);
    expect(r.read.coverTicks).toBe(3);
    expect(r.read.tiredTicks).toBe(3);
  });

  it('un hechizo tuyo lanzado con el rival fuera de alcance se anota', () => {
    const state = duel(OPEN, 12);
    const r = reader();
    step(r, state, [{ type: 'cast', wizardId: 1, weave: SPELL_WEAVES.spark } as GameEvent]);
    expect(r.read.outOfReach).toBe(1);
  });

  it('los campamentos se cuentan por equipo, sin el Guardián', () => {
    const state = duel();
    const r = reader();
    const slain = (killerId: number, guardian = false) =>
      ({ type: 'beastSlain', beastId: 9, element: 'brasa', killerId, guardian }) as GameEvent;
    step(r, state, [slain(1), slain(2), slain(2), slain(2, true)]);
    expect(r.read.campsMine).toBe(1);
    expect(r.read.campsRival).toBe(2);
  });
  it('cuenta el daño que les hiciste a los rivales, no a otros', () => {
    const state = duel();
    const r = reader();
    const mine = (targetId: number, amount: number): GameEvent =>
      ({ type: 'hit', targetId, sourceId: 1, amount, form: 'projectile' }) as GameEvent;
    step(r, state, [mine(2, 30), mine(99, 50)]);
    expect(r.read.dealt).toBe(30);
  });

  it('un escudo que ataja un golpe rinde; uno que pasa sus segundos sin atajar nada se gastó', () => {
    const state = duel();
    const r = reader();
    const guard: GameEvent = { type: 'cast', wizardId: 1, weave: SPELL_WEAVES.obsidian };
    const blocked: GameEvent = { type: 'attacked', targetId: 1, sourceId: 2 };
    step(r, state, [guard]);
    step(r, state, [blocked]);
    step(r, state, [guard], 10);
    step(r, state, [], 5 * TICK_RATE);
    step(r, state, [{ type: 'cast', wizardId: 1, weave: SPELL_WEAVES.bubble }]);
    const read = r.read;
    expect(read.guards).toBe(3);
    // El segundo no atajó nada en sus segundos; el tercero todavía puede.
    expect(read.guardsWasted).toBe(1);
  });
});
