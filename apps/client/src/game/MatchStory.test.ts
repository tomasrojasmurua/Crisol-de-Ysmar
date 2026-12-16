import { DUEL_RULES } from '@crisol/content';
import { createMatch, type GameEvent, type MatchState, TICK_RATE } from '@crisol/core';
import { describe, expect, it } from 'vitest';
import { MatchStory, STORY_SAMPLE_SECONDS } from './MatchStory';

function duel(): MatchState {
  return createMatch(
    {
      seed: 1,
      deathRule: 'out',
      wizards: [
        { team: 0, spawn: { x: 0, z: 0 } },
        { team: 1, spawn: { x: 0, z: 8 } },
      ],
    },
    DUEL_RULES,
  );
}

const hit = (target: number, source: number, amount: number, form = 'projectile'): GameEvent =>
  ({ type: 'hit', targetId: target, sourceId: source, amount, form }) as GameEvent;

describe('MatchStory', () => {
  it('cuenta el daño de cada uno en el tiempo, sumando las rondas', () => {
    const state = duel();
    const story = new MatchStory();
    story.onStep({ events: [hit(2, 1, 30)], state, round: 1 });
    state.tick += STORY_SAMPLE_SECONDS * TICK_RATE;
    story.onStep({ events: [hit(1, 2, 10), hit(1, 2, 50, 'zone')], state, round: 1 });
    // Ronda nueva: el paso vuelve a empezar, el tiempo de la partida sigue.
    const next = duel();
    story.onStep({ events: [], state: next, round: 2 });
    next.tick += 2 * TICK_RATE;
    story.onStep({ events: [hit(2, 1, 20)], state: next, round: 2 });
    const data = story.data;
    expect(data.duration).toBe(STORY_SAMPLE_SECONDS + 2);
    expect(data.rounds).toEqual([STORY_SAMPLE_SECONDS]);
    expect(data.wizards.get(1)?.dealt).toBe(50);
    expect(data.wizards.get(1)?.damage).toEqual([0, 30, 50]);
    // La zona cuenta como recibido, pero no como daño de nadie.
    expect(data.wizards.get(1)?.taken).toBe(60);
    expect(data.wizards.get(2)?.dealt).toBe(10);
  });

  it('la vida que sube es recuperada, salvo al reaparecer', () => {
    const state = duel();
    const me = state.wizards[0];
    if (!me) throw new Error('sin mago');
    const story = new MatchStory();
    me.hp = 50;
    story.onStep({ events: [], state, round: 1 });
    me.hp = 70;
    story.onStep({ events: [], state, round: 1 });
    me.hp = 0;
    story.onStep({ events: [], state, round: 1 });
    me.hp = 100;
    story.onStep({ events: [], state, round: 1 });
    expect(story.data.wizards.get(me.id)?.healed).toBe(20);
  });

  it('una bestia que otro bando venía golpeando y remataste tú, es robada', () => {
    const state = duel();
    const story = new MatchStory();
    story.onStep({
      events: [{ type: 'beastHit', beastId: 9, sourceId: 2, amount: 10 } as GameEvent],
      state,
      round: 1,
    });
    state.tick += TICK_RATE;
    story.onStep({
      events: [
        { type: 'beastSlain', beastId: 9, element: 'marea', killerId: 1, guardian: false },
        { type: 'beastSlain', beastId: 8, element: 'brasa', killerId: 2, guardian: true },
      ],
      state,
      round: 1,
    });
    expect(story.data.wizards.get(1)?.beasts).toEqual([
      { t: 1, element: 'marea', guardian: false, stolen: true },
    ]);
    expect(story.data.wizards.get(2)?.beasts[0]?.stolen).toBe(false);
  });

  it('el derribo es de quien golpeó último', () => {
    const state = duel();
    const story = new MatchStory();
    story.onStep({ events: [hit(2, 1, 10)], state, round: 1 });
    state.tick += 3 * TICK_RATE;
    story.onStep({ events: [{ type: 'defeated', wizardId: 2 }], state, round: 1 });
    expect(story.data.wizards.get(1)?.knockouts).toEqual([3]);
    expect(story.data.wizards.get(2)?.falls).toEqual([3]);
  });

  it('cuenta los tejidos rivales que cortaste y el tiempo que los tuviste atados', () => {
    const state = duel();
    const story = new MatchStory();
    const rival = state.wizards[1];
    if (!rival) throw new Error('sin rival');
    rival.channel = {
      weave: ['brasa', 'umbra', 'brasa'],
      ticksLeft: 10,
      aim: { x: 0, z: -1 },
    } as never;
    story.onStep({ events: [], state, round: 1 });
    rival.channel = null;
    rival.statuses.stunned = { ticks: 30, sourceId: 1 };
    for (let i = 0; i < TICK_RATE; i++) {
      state.tick++;
      story.onStep({ events: [], state, round: 1 });
    }
    const mine = story.data.wizards.get(1);
    expect(mine?.interrupts).toBe(1);
    expect(mine?.control).toBe(1);
    // Lo que te pones tú mismo no cuenta.
    expect(story.data.wizards.get(2)?.control ?? 0).toBe(0);
  });
});
