import { DUEL_RULES } from '@crisol/content';
import { createMatch, type GameEvent, type MatchState, TICK_RATE } from '@crisol/core';
import { describe, expect, it } from 'vitest';
import { PlayReader } from './PlayReader';

/** Duelo: tú (1) contra el rival (2). */
function duel(): MatchState {
  return createMatch(
    {
      seed: 5,
      deathRule: 'out',
      wizards: [
        { team: 0, spawn: { x: 0, z: 0 } },
        { team: 1, spawn: { x: 0, z: 8 } },
      ],
    },
    DUEL_RULES,
  );
}

const me = (state: MatchState) => state.wizards[0] as MatchState['wizards'][number];
const rival = (state: MatchState) => state.wizards[1] as MatchState['wizards'][number];

/** Que soltaste un hechizo (la forma no importa aquí). */
const release = (spell: string): GameEvent =>
  ({ type: 'release', wizardId: 1, form: 'bolt', spell }) as unknown as GameEvent;

/** Un paso más: avanza el reloj y lee los eventos. */
function step(reader: PlayReader, state: MatchState, events: GameEvent[] = []) {
  state.tick++;
  return reader.onStep(events, state, 1);
}

describe('las jugadas que piden leer al rival', () => {
  it('interrumpir: tu aturdido corta el tejido del rival', () => {
    const state = duel();
    const reader = new PlayReader();
    rival(state).channel = {
      weave: ['brasa', 'brasa', 'umbra'],
      ticksLeft: 10,
      aim: { x: 0, z: -1 },
    } as never;
    step(reader, state);
    rival(state).channel = null;
    rival(state).statuses.stunned = { ticks: 20, sourceId: 1 };
    const calls = step(reader, state);
    expect(calls.map((c) => c.kind)).toEqual(['interrupted']);
    expect(calls[0]?.targetId).toBe(2);
  });

  it('si el control es de otro, no es tuyo', () => {
    const state = duel();
    const reader = new PlayReader();
    rival(state).channel = { weave: ['brasa'], ticksLeft: 5, aim: { x: 0, z: -1 } } as never;
    step(reader, state);
    rival(state).channel = null;
    rival(state).statuses.stunned = { ticks: 20, sourceId: 2 };
    expect(step(reader, state)).toEqual([]);
  });

  it('¡Libre!: sales de raíces con un hechizo tuyo antes de que terminen', () => {
    const state = duel();
    const reader = new PlayReader();
    me(state).statuses.root = { ticks: 40, sourceId: 2 };
    step(reader, state);
    delete me(state).statuses.root;
    const calls = step(reader, state, [release('blink')]);
    expect(calls.map((c) => c.kind)).toEqual(['freed']);
  });

  it('que se acaben solas no cuenta', () => {
    const state = duel();
    const reader = new PlayReader();
    me(state).statuses.root = { ticks: 2, sourceId: 2 };
    step(reader, state);
    delete me(state).statuses.root;
    expect(step(reader, state, [release('blink')])).toEqual([]);
  });

  it('desarmado: tu hechizo deshace el proyectil rival en el aire', () => {
    const state = duel();
    const reader = new PlayReader();
    state.spells.push({ kind: 'projectile', id: 50, team: 1, pos: { x: 0, z: 4 } } as never);
    step(reader, state, [release('spray')]);
    state.spells.length = 0;
    const calls = step(reader, state, [
      { type: 'clash', pos: { x: 0, z: 3.5 }, elements: ['marea', 'brasa'], survivorId: null },
    ]);
    expect(calls.map((c) => c.kind)).toEqual(['disarmed']);
  });

  it('un choque entre otros no es tuyo', () => {
    const state = duel();
    const reader = new PlayReader();
    state.spells.push({ kind: 'projectile', id: 50, team: 1, pos: { x: 0, z: 4 } } as never);
    step(reader, state);
    state.spells.length = 0;
    expect(
      step(reader, state, [
        { type: 'clash', pos: { x: 0, z: 3.5 }, elements: ['marea', 'brasa'], survivorId: null },
      ]),
    ).toEqual([]);
  });

  it('atajado: el Cortocircuito anula el golpe', () => {
    const state = duel();
    const reader = new PlayReader();
    me(state).statuses.primed = { ticks: 20, sourceId: 1 };
    step(reader, state);
    delete me(state).statuses.primed;
    const calls = step(reader, state, [{ type: 'attacked', targetId: 1, sourceId: 2 }]);
    expect(calls).toEqual([{ kind: 'parried', text: '¡Atajado!', targetId: 2 }]);
  });

  it('robado: el Sifón se lleva una Esencia y dice cuál', () => {
    const state = duel();
    const reader = new PlayReader();
    step(reader, state, [release('siphon')]);
    me(state).essence.brasa = 1;
    const calls = step(reader, state, [
      { type: 'zap', from: rival(state).pos, to: { ...me(state).pos } },
    ]);
    expect(calls[0]?.text).toBe('Robado · Esencia de Brasa');
  });

  it('no avisa dos jugadas seguidas, pero las cuenta', () => {
    const state = duel();
    const reader = new PlayReader();
    for (let i = 0; i < 2; i++) {
      me(state).statuses.primed = { ticks: 20, sourceId: 1 };
      step(reader, state);
      delete me(state).statuses.primed;
      const calls = step(reader, state, [{ type: 'attacked', targetId: 1, sourceId: 2 }]);
      expect(calls.length).toBe(i === 0 ? 1 : 0);
    }
    expect(reader.counts.get('parried')).toBe(2);
    state.tick += 2 * TICK_RATE;
  });
});
