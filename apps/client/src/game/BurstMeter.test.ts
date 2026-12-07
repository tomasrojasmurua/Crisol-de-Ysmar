import { DUEL_RULES } from '@crisol/content';
import { createMatch, type GameEvent, type MatchState } from '@crisol/core';
import { describe, expect, it } from 'vitest';
import { BurstMeter } from './BurstMeter';

/** Duelo: tú (1) contra Pedro (2). */
function duel(): MatchState {
  return createMatch(
    {
      seed: 3,
      deathRule: 'out',
      wizards: [
        { team: 0, spawn: { x: 0, z: 0 } },
        { team: 1, spawn: { x: 0, z: 8 } },
      ],
    },
    DUEL_RULES,
  );
}

const release = (wizardId: number): GameEvent =>
  ({ type: 'release', wizardId, form: 'projectile', spell: 'fireball' }) as GameEvent;
const hit = (sourceId: number, targetId: number, amount: number): GameEvent =>
  ({ type: 'hit', sourceId, targetId, amount, form: 'projectile' }) as GameEvent;

function run(meter: BurstMeter, state: MatchState, tick: number, events: GameEvent[]) {
  state.tick = tick;
  return meter.onStep(events, state, 1, 1);
}

describe('Ráfaga', () => {
  it('cuenta hechizos y daño en vivo, y la entrega al cortarse', () => {
    const meter = new BurstMeter();
    const state = duel();
    run(meter, state, 10, [release(1)]);
    expect(run(meter, state, 20, [hit(1, 2, 32)]).live).toEqual({
      wizardId: 1,
      spells: 1,
      damage: 32,
    });
    run(meter, state, 30, [release(1)]);
    const second = run(meter, state, 40, [hit(1, 2, 32), hit(1, 2, 5)]);
    expect(second.live?.spells).toBe(2);
    expect(second.live?.damage).toBe(69);
    // Más de 2 s sin golpear: se corta.
    const done = run(meter, state, 40 + 61, []);
    expect(done.live).toBeNull();
    expect(done.finished).toEqual([{ wizardId: 1, spells: 2, damage: 69 }]);
  });

  it('las ráfagas del rival también terminan, para avisarlas', () => {
    const meter = new BurstMeter();
    const state = duel();
    run(meter, state, 5, [release(2)]);
    expect(run(meter, state, 10, [hit(2, 1, 40)]).live).toBeNull();
    const done = run(meter, state, 100, []);
    expect(done.finished).toEqual([{ wizardId: 2, spells: 1, damage: 40 }]);
  });
});
