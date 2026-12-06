import { COMBOS } from '@crisol/content';
import { SPELL_WEAVES, type SpellId, type StatusId, TICK_RATE, weaveKey } from '@crisol/core';
import { describe, expect, it } from 'vitest';
import type { Plan } from './BattlePlan';
import { chooseLesson, type LessonInput, statusElement } from './matchLesson';

const plan: Plan = {
  attack: { kind: 'spell', weave: SPELL_WEAVES.spark },
  defense: { kind: 'spell', weave: SPELL_WEAVES.step },
  finish: null,
};
const input = (over: Partial<LessonInput> = {}): LessonInput => ({
  hurt: new Map<SpellId, number>(),
  taken: 0,
  statusTicks: new Map<StatusId, number>(),
  plan,
  casts: new Map([
    [weaveKey(SPELL_WEAVES.spark), 9],
    [weaveKey(SPELL_WEAVES.step), 3],
  ]),
  comboHits: new Map(),
  ...over,
});

describe('chooseLesson', () => {
  it('primero, lo que más te dolió si pasa de un tercio del daño', () => {
    const lesson = chooseLesson(
      input({
        hurt: new Map<SpellId, number>([
          ['fireball', 80],
          ['spark', 40],
        ]),
        taken: 150,
      }),
    );
    expect(lesson?.kicker).toBe('Lo que más te dolió');
    expect(lesson?.text).toBe('Bola ígnea · 53% del daño');
    expect(lesson?.page).toEqual({ kind: 'rival', spell: 'fireball' });
    const spread = chooseLesson(
      input({
        hurt: new Map<SpellId, number>([
          ['fireball', 40],
          ['spark', 40],
        ]),
        taken: 150,
      }),
    );
    expect(spread?.kicker).not.toBe('Lo que más te dolió');
  });

  it('después, un momento del plan que no usaste', () => {
    const lesson = chooseLesson(input({ casts: new Map([[weaveKey(SPELL_WEAVES.spark), 4]]) }));
    expect(lesson?.text).toBe('No usaste tu Defensa: Paso');
    expect(lesson?.page).toEqual({ kind: 'plan' });
  });

  it('después, el estado que más te tuvo, desde 8 s', () => {
    const lesson = chooseLesson(
      input({ statusTicks: new Map<StatusId, number>([['root', 14 * TICK_RATE]]) }),
    );
    expect(lesson?.text).toBe('14 s Enraizado');
    expect(lesson?.page).toEqual({
      kind: 'status',
      status: 'root',
      element: statusElement('root'),
    });
    const short = chooseLesson(
      input({ statusTicks: new Map<StatusId, number>([['root', 7 * TICK_RATE]]) }),
    );
    expect(short?.kicker).toBe('Bien hecho');
  });

  it('si no, lo que te salió bien (también una seguidilla)', () => {
    expect(chooseLesson(input())?.text).toBe('Tu Ataque salió 9 veces');
    const combo = COMBOS.find((c) => !c.reaction);
    if (!combo) throw new Error('sin seguidillas');
    const lesson = chooseLesson(
      input({
        plan: { ...plan, attack: null, finish: { kind: 'combo', combo } },
        casts: new Map([[weaveKey(SPELL_WEAVES.step), 1]]),
        comboHits: new Map([[combo.id, 3]]),
      }),
    );
    expect(lesson?.text).toBe('Tu Remate entró 3 veces');
  });

  it('sin plan ni nada que decir, nada', () => {
    expect(
      chooseLesson(
        input({ plan: { attack: null, defense: null, finish: null }, casts: new Map() }),
      ),
    ).toBeNull();
  });
});
