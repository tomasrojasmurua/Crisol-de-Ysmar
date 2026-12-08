import type { GameEvent } from '@crisol/core';
import { describe, expect, it } from 'vitest';
import { FINALE_SECONDS, FINALE_SLOWEST, finaleTimeScale, RoundFinale } from './RoundFinale';

const ME = 1;
const RIVAL = 2;
const hit = (sourceId: number, targetId: number): GameEvent =>
  ({ type: 'hit', targetId, sourceId, amount: 30, form: 'projectile' }) as GameEvent;
const defeated = (wizardId: number): GameEvent => ({ type: 'defeated', wizardId });

describe('finaleTimeScale', () => {
  it('empieza en un cuarto, vuelve de a poco y termina a velocidad normal', () => {
    expect(finaleTimeScale(0)).toBe(FINALE_SLOWEST);
    expect(finaleTimeScale(0.5)).toBe(FINALE_SLOWEST);
    const middle = finaleTimeScale(1);
    expect(middle).toBeGreaterThan(FINALE_SLOWEST);
    expect(middle).toBeLessThan(1);
    expect(finaleTimeScale(1.5)).toBe(1);
  });
});

describe('RoundFinale', () => {
  it('sin cierre se ve a velocidad normal y la cámara no cambia', () => {
    const finale = new RoundFinale();
    finale.onStep([hit(ME, RIVAL), defeated(RIVAL)]);
    expect(finale.timeScale).toBe(1);
    expect(finale.focusFor(ME)).toBeNull();
    expect(finale.running).toBe(false);
  });

  it('si ganaste, la cámara mira al rival que cayó', () => {
    const finale = new RoundFinale();
    finale.onStep([hit(ME, RIVAL)]);
    finale.onStep([hit(ME, RIVAL), defeated(RIVAL)]);
    finale.start();
    expect(finale.focusFor(ME)).toBe(RIVAL);
    expect(finale.timeScale).toBe(FINALE_SLOWEST);
  });

  it('si caíste tú, mira a quien te derribó; si fue la zona, a nadie', () => {
    const finale = new RoundFinale();
    finale.onStep([hit(RIVAL, ME), defeated(ME)]);
    finale.start();
    expect(finale.focusFor(ME)).toBe(RIVAL);
    finale.reset();
    finale.onStep([hit(ME, ME), defeated(ME)]);
    finale.start();
    expect(finale.focusFor(ME)).toBeNull();
  });

  it('dura lo que dura y no vuelve a empezar solo', () => {
    const finale = new RoundFinale();
    finale.start();
    finale.advance(FINALE_SECONDS / 2);
    finale.start();
    expect(finale.running).toBe(true);
    finale.advance(FINALE_SECONDS / 2);
    expect(finale.running).toBe(false);
    expect(finale.started).toBe(true);
    expect(finale.timeScale).toBe(1);
  });

  it('una ronda nueva lo deja en cero', () => {
    const finale = new RoundFinale();
    finale.onStep([hit(ME, RIVAL), defeated(RIVAL)]);
    finale.start();
    finale.reset();
    expect(finale.started).toBe(false);
    finale.start();
    expect(finale.focusFor(ME)).toBeNull();
  });
});
