import { ELEMENT_IDS } from '@crisol/core';
import { describe, expect, it } from 'vitest';
import { ACHIEVEMENTS, TIERS } from './achievements';
import { COMBOS } from './combos';
import { ALL_WEAVES } from './grimoire';

describe('logros con niveles', () => {
  it('cada logro pide siete cifras que suben, una por nivel', () => {
    for (const a of ACHIEVEMENTS) {
      expect(a.steps, a.id).toHaveLength(TIERS.length);
      for (let i = 1; i < a.steps.length; i++)
        expect(a.steps[i], a.id).toBeGreaterThan(a.steps[i - 1] ?? 0);
      if (a.labels) expect(a.labels, a.id).toHaveLength(TIERS.length);
    }
  });

  it('los ids no se repiten', () => {
    const ids = ACHIEVEMENTS.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('los de explorar terminan al completar el libro', () => {
    const last = (id: string): number => ACHIEVEMENTS.find((a) => a.id === id)?.steps.at(-1) ?? 0;
    expect(last('grimoire')).toBe(ALL_WEAVES.length);
    expect(last('great')).toBe(ALL_WEAVES.filter((w) => w.length === 3).length);
    expect(last('combos')).toBe(COMBOS.length);
  });

  it('cada logro explica cómo se avanza (la ficha del Perfil)', () => {
    for (const a of ACHIEVEMENTS) expect(a.howTo.length, a.id).toBeGreaterThan(40);
  });

  it('hay una maestría por elemento', () => {
    for (const element of ELEMENT_IDS)
      expect(ACHIEVEMENTS.some((a) => a.counter === `mastery.${element}`)).toBe(true);
  });
});
