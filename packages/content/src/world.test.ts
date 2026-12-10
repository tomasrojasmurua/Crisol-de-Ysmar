import {
  createMatch,
  type GameRules,
  type Intent,
  liveRules,
  type MechanismSpec,
  stepMatch,
} from '@crisol/core';
import { describe, expect, it } from 'vitest';
import { DUEL_RULES } from './rules';
import { gate, MECHANISM_KINDS, mechanism, wall } from './world';

function zone(mechanisms: readonly MechanismSpec[]): GameRules {
  return { ...DUEL_RULES, map: { ...DUEL_RULES.map, obstacles: [], mechanisms } };
}

describe('piezas de la aventura', () => {
  it('un muro no deja huecos por donde pase un mago', () => {
    const pieces = wall({ x: 0, z: 0 }, { x: 10, z: 3 });
    for (let i = 1; i < pieces.length; i++) {
      const a = pieces[i - 1];
      const b = pieces[i];
      if (!a || !b) continue;
      const gap = Math.hypot(b.x - a.x, b.z - a.z) - a.radius - b.radius;
      expect(gap).toBeLessThan(DUEL_RULES.wizard.radius * 2);
    }
  });

  it('cada pieza se activa con algún elemento', () => {
    for (const kind of Object.values(MECHANISM_KINDS)) {
      expect(kind.turnOn.length).toBeGreaterThan(0);
    }
  });

  it('con las reglas reales, una Chispa quema la enredadera y abre la puerta', () => {
    const rules = zone([mechanism('vine', 0, 5), gate(0, -6, [0])]);
    const state = createMatch(
      {
        seed: 3,
        deathRule: 'out',
        wizards: [
          { team: 0, spawn: { x: 0, z: 0 }, knows: { elements: ['brasa'], maxWeave: 1 } },
          { team: 1, spawn: { x: 12, z: -10 } },
        ],
      },
      rules,
    );
    expect(liveRules(state, rules).map.obstacles).toHaveLength(2);
    const first: Intent[] = [
      { kind: 'weave', element: 'brasa' },
      { kind: 'cast', dirX: 0, dirZ: 1 },
    ];
    for (let i = 0; i < 30; i++) stepMatch(state, new Map([[1, i === 0 ? first : []]]), rules);
    expect(state.mechanisms?.map((m) => m.on)).toEqual([true, true]);
    expect(liveRules(state, rules).map.obstacles).toHaveLength(0);
  });
});
