import { describe, expect, it } from 'vitest';
import { freezeFor, IMPACT_FREEZE_SECONDS, impactWeight } from './impact';

describe('impacto al pegar', () => {
  it('solo congela los golpes grandes, entre 50 y 80 ms', () => {
    expect(freezeFor(24)).toBe(0);
    expect(freezeFor(32)).toBeGreaterThanOrEqual(IMPACT_FREEZE_SECONDS);
    expect(freezeFor(500)).toBeCloseTo(0.08);
  });

  it('el peso va de 0 (mediano) a 1 (enorme)', () => {
    expect(impactWeight(5)).toBe(0);
    expect(impactWeight(36)).toBeCloseTo(0.5);
    expect(impactWeight(100)).toBe(1);
  });
});
