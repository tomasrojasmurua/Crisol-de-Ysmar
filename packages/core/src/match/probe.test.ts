import { describe, expect, it } from 'vitest';
import { SPELL_WEAVES } from '../spells/catalog';
import { TEST_RULES } from '../testing/rules.fixture';
import { probeSpell } from './probe';

describe('probeSpell', () => {
  it('ve que la Chispa vuela y le pega al rival', () => {
    const result = probeSpell(TEST_RULES, SPELL_WEAVES.spark);
    expect(result.released).toBe(true);
    expect(result.kinds).toContain('projectile');
    expect(result.hit).toBe(true);
  });

  it('mide cuánto te mueve Paso, también enraizado', () => {
    expect(probeSpell(TEST_RULES, SPELL_WEAVES.step).moved).toBeCloseTo(4, 1);
    const rooted = probeSpell(TEST_RULES, SPELL_WEAVES.step, 'root');
    expect(rooted.walk).toBe(0);
    expect(rooted.weave).toBe(true);
    expect(rooted.moved).toBeGreaterThan(3);
  });

  it('silenciado no sale nada; aturdido no se actúa', () => {
    const silenced = probeSpell(TEST_RULES, SPELL_WEAVES.step, 'silenced');
    expect(silenced.weave).toBe(false);
    expect(silenced.released).toBe(false);
    expect(probeSpell(TEST_RULES, SPELL_WEAVES.step, 'stunned').act).toBe(false);
  });

  it('es determinista', () => {
    expect(probeSpell(TEST_RULES, SPELL_WEAVES.fireball)).toEqual(
      probeSpell(TEST_RULES, SPELL_WEAVES.fireball),
    );
  });
});
