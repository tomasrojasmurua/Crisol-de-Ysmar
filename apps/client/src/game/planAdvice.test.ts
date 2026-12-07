import { GAME_RULES, weaveKey } from '@crisol/content';
import { SPELL_WEAVES, type Weave } from '@crisol/core';
import { describe, expect, it } from 'vitest';
import type { Plan } from './BattlePlan';
import { type AdviceInput, adviseOne, spellDifference } from './planAdvice';

const W = SPELL_WEAVES;
const plan: Plan = {
  attack: { kind: 'spell', weave: W.spark },
  defense: { kind: 'spell', weave: W.step },
  finish: null,
};
const projectiles = new Set([weaveKey(W.spark), weaveKey(W.fireball)]);
const input = (over: Partial<AdviceInput> = {}): AdviceInput => ({
  plan,
  known: [W.spark, W.step, W.fireball, W.splash],
  jobOf: (w: Weave) => (projectiles.has(weaveKey(w)) ? 'projectile' : 'close'),
  casts: { spark: 30, step: 12 },
  dismissed: () => false,
  takenOut: () => false,
  rules: GAME_RULES,
  ...over,
});

describe('adviseOne', () => {
  it('propone lo que hace el mismo trabajo, con la diferencia y el costo', () => {
    const advice = adviseOne(input());
    expect(advice?.weave).toEqual(W.fireball);
    expect(advice?.moment).toBe('attack');
    expect(advice?.text).toContain('también pega, como Chispa');
    expect(advice?.text).toContain('daño');
    expect(advice?.text).toContain('pero sale en');
    expect(advice?.text).not.toMatch(/mejor/i);
  });

  it('con "No, gracias" no vuelve; si repites mucho, invita a lo que nunca lanzaste', () => {
    const key = `${weaveKey(W.spark)}>${weaveKey(W.fireball)}`;
    const advice = adviseOne(input({ dismissed: (k) => k === key }));
    expect(advice?.weave).toEqual(W.splash);
    expect(advice?.text).toMatch(/^Llevas 30 Chispa y nunca lanzaste Salpicón/);
  });

  it('sin repetir ni nada nuevo, no propone', () => {
    const advice = adviseOne(input({ dismissed: () => true }));
    expect(advice).toBeNull();
    expect(adviseOne(input({ known: [W.spark, W.step], casts: {} }))).toBeNull();
  });

  it('no propone de vuelta lo que acabas de sacar (sin ida y vuelta)', () => {
    const swapped: Plan = { ...plan, attack: { kind: 'spell', weave: W.fireball } };
    const back = adviseOne(input({ plan: swapped, casts: {} }));
    expect(back?.weave).toEqual(W.spark);
    const out = adviseOne(
      input({ plan: swapped, casts: {}, takenOut: (w) => weaveKey(w) === weaveKey(W.spark) }),
    );
    expect(out?.weave).not.toEqual(W.spark);
  });

  it('dice qué elemento nuevo cansa', () => {
    expect(spellDifference(W.spark, W.splash, GAME_RULES).at(-1)).toBe('y cansa Marea');
  });
});
