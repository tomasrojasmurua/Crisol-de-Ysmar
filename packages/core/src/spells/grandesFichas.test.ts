import { describe, expect, it } from 'vitest';
import { applyHit, applyStatus } from '../combat/hit';
import { TEST_RULES } from '../testing/rules.fixture';
import { cast, run, scene, wizard } from '../testing/spellScene';
import { spellPayload } from './payload';

const rules = TEST_RULES;

describe('fichas de los Grandes: Brasa y Tormenta', () => {
  it('la Erupción tira las rocas sobre el rival más cercano', () => {
    const state = scene([{ x: 0, z: 10 }]);
    const foe = wizard(state, 2);
    run(state, 30, cast(['brasa', 'brasa', 'marea']));
    run(state, 90);
    expect(foe.hp).toBeLessThan(foe.maxHp - 2 * rules.spells.eruption.damage);
  });

  it('la Forma de magma quema a quien la toca, y mojarla la termina', () => {
    const state = scene([{ x: 0, z: 1.2 }]);
    const me = wizard(state, 1);
    const foe = wizard(state, 2);
    run(state, 25, cast(['brasa', 'marea', 'marea']));
    expect(me.statuses.magma).toBeDefined();
    expect(foe.statuses.burn).toBeDefined();
    applyHit(state, me, 2, spellPayload('splash', ['marea'], 2, [], 0), rules);
    expect(me.statuses.magma).toBeUndefined();
  });

  it('el Humo de hoguera rival corta el Rayo en cadena', () => {
    const state = scene([{ x: 0, z: 8 }]);
    const foe = wizard(state, 2);
    // El rival pone su humo entre los dos.
    run(state, 25, [], rules, new Map([[2, cast(['brasa', 'raiz', 'marea'], { x: 0, z: -1 })]]));
    run(state, 20, cast(['tormenta', 'brasa']));
    expect(foe.hp).toBe(foe.maxHp);
  });

  it('el Paso de ascuas sin fuego a tiro salta 6 m y deja fuego', () => {
    const state = scene([{ x: 20, z: 20 }]);
    const me = wizard(state, 1);
    run(state, 25, cast(['brasa', 'umbra', 'tormenta']));
    expect(me.pos.z).toBeCloseTo(rules.spells.emberStride.fallbackDistance, 0);
    const fires = state.spells.filter((s) => s.kind === 'zone' && s.effect === 'burn');
    expect(fires).toHaveLength(2);
  });

  it('el Cazador les arranca el Velo a los rivales', () => {
    const state = scene([{ x: 0, z: 12 }]);
    const foe = wizard(state, 2);
    applyStatus(state, foe, 'veiled', foe.id, rules);
    run(state, 25, cast(['tormenta', 'raiz', 'umbra']));
    expect(foe.statuses.veiled).toBeUndefined();
  });
});
