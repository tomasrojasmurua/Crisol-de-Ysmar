import { GAME_RULES, weaveKey } from '@crisol/content';
import { SPELL_WEAVES, TICK_RATE, type Weave } from '@crisol/core';
import { describe, expect, it } from 'vitest';
import type { Plan } from './BattlePlan';
import type { MatchRead } from './MatchReading';
import { type CounselInput, counsel } from './mentorAdvice';

const W = SPELL_WEAVES;
const TRIAD: Plan = {
  attack: { kind: 'spell', weave: W.spark },
  defense: { kind: 'spell', weave: W.step },
  finish: null,
};

const quiet: MatchRead = {
  taken: 0,
  byJob: {},
  unseen: 0,
  fromHiding: 0,
  outranged: 0,
  reach: 14,
  earlyProjectiles: 0,
  dodgeable: 0,
  saves: 0,
  crowdTicks: 0,
  fightTicks: 0,
  coverTicks: 0,
  tiredTicks: 0,
  outOfReach: 0,
  campsMine: 0,
  campsRival: 0,
};

const input = (over: Partial<CounselInput> = {}, read: Partial<MatchRead> = {}): CounselInput => ({
  master: 'brasa',
  outcome: 'loss',
  read: { ...quiet, ...read },
  triad: TRIAD,
  known: [W.spark, W.step],
  discovered: () => true,
  takenOut: () => false,
  casts: new Map(),
  previous: null,
  rules: GAME_RULES,
  ...over,
});

describe('counsel', () => {
  it('sin nada que decir, calla', () => {
    expect(counsel(input())).toBeNull();
  });

  it('si perdiste comiéndote proyectiles con Paso listo, te dice que lo uses (con su receta)', () => {
    const c = counsel(input({}, { taken: 200, byJob: { projectile: 150 }, dodgeable: 120 }));
    expect(c?.kind).toBe('use');
    expect(c?.line).toBe('Usa “Paso” cuando veas venir el proyectil');
    expect(c?.saw).toContain('120');
    expect(c?.todo).toContain('“Paso” ([[tormenta]])');
    expect(c?.spell).toBe(weaveKey(W.step));
    expect(c?.opener).toMatch(/aprendiz/);
  });

  it('sin nada que te mueva en la tríada, te dice que tejas Paso sin cambiarla; la receta, solo si la sabes', () => {
    const triad: Plan = { ...TRIAD, defense: { kind: 'spell', weave: W.fireball } };
    const read = { taken: 200, dodgeable: 120 };
    const knows = counsel(input({ triad, known: [W.spark, W.fireball, W.step] }, read));
    expect(knows?.line).toBe('Usa “Paso” cuando veas venir el proyectil');
    expect(knows?.why).toContain('no hay que cambiarla');
    expect(knows?.todo).toContain('[[tormenta]]');
    expect(knows?.trial).toBeUndefined();
    const not = counsel(input({ triad, known: [W.spark, W.fireball] }, read));
    expect(not?.todo).not.toContain('[[');
  });

  it('con los números de una partida real (daño de todos lados), igual ve lo esquivable', () => {
    const c = counsel(
      input(
        { known: [W.spark, W.step, W.fireball] },
        {
          taken: 361,
          byJob: { close: 139, projectile: 85, summon: 54, charge: 46, other: 37 },
          unseen: 75,
          earlyProjectiles: 85,
          dodgeable: 85,
          fightTicks: 1011,
        },
      ),
    );
    expect(c?.key).toBe(`use:dodge:${weaveKey(W.step)}`);
  });

  it('no repite el consejo de la partida anterior si tiene otro', () => {
    const read = {
      taken: 200,
      dodgeable: 120,
      earlyProjectiles: 90,
      fightTicks: 30 * TICK_RATE,
      coverTicks: 0,
    };
    const first = counsel(input({}, read));
    const next = counsel(input({ previous: first?.key ?? null }, read));
    expect(first?.key).not.toBe(next?.key);
    expect(next?.line).toBe('Cúbrete tras los árboles al empezar');
  });

  it('si ganaste, propone una sinergia con lo que llevas, en la casilla libre', () => {
    const c = counsel(input({ outcome: 'win', known: [W.spark, W.step, W.splash] }));
    expect(c?.kind).toBe('synergy');
    expect(c?.line).toBe('“Chispa” y “Salpicón” hacen “Vapor”');
    expect(c?.trial).toEqual({ weave: weaveKey(W.splash), moment: 'finish' });
  });

  it('la sinergia va en lugar de lo que menos usaste, nunca del que forma el par', () => {
    const full: Plan = { ...TRIAD, finish: { kind: 'spell', weave: W.fireball } };
    const casts = new Map([
      [weaveKey(W.spark), 9],
      [weaveKey(W.step), 1],
      [weaveKey(W.fireball), 5],
    ]);
    const c = counsel(
      input({ outcome: 'win', triad: full, known: [W.spark, W.step, W.fireball, W.splash], casts }),
    );
    expect(c?.trial?.moment).toBe('defense');
    expect(c?.todo).toContain('en lugar de “Paso”');
  });

  it('nunca te devuelve lo que acabas de sacar', () => {
    const takenOut = (w: Weave) => weaveKey(w) === weaveKey(W.splash);
    const c = counsel(input({ outcome: 'win', known: [W.spark, W.step, W.splash], takenOut }));
    expect(c?.kind).not.toBe('synergy');
  });

  it('una sinergia sin descubrir se insinúa sin nombrarla', () => {
    const c = counsel(
      input({ outcome: 'win', known: [W.spark, W.step, W.splash], discovered: () => false }),
    );
    expect(c?.line).toBe('“Chispa” esconde algo con “Salpicón”');
    expect(c?.why).not.toContain('Vapor');
    expect(c?.combo).toBeUndefined();
  });

  it('los campamentos: si el rival se llevó varios y tú ninguno', () => {
    const c = counsel(input({}, { campsRival: 3 }));
    expect(c?.line).toBe('Gánale los campamentos');
    expect(c?.why).toContain('%');
  });
});
