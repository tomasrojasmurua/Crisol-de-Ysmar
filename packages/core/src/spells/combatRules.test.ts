import { describe, expect, it } from 'vitest';
import { applyHit, applyStatus, healWizard } from '../combat/hit';
import type { Intent } from '../controllers/intent';
import type { MatchState, Wall } from '../match/state';
import { TEST_RULES } from '../testing/rules.fixture';
import { cast, run, scene, wizard } from '../testing/spellScene';
import { spellPayload } from './payload';

const rules = TEST_RULES;

/** El mago 2 hace lo mismo en cada paso. */
function rival(intents: Intent[]): Map<number, Intent[]> {
  return new Map([[2, intents]]);
}

function walls(state: MatchState): Wall[] {
  return state.spells.filter((s): s is Wall => s.kind === 'wall');
}

describe('regla 1: los opuestos se apagan, en todo', () => {
  it('el Maremoto apaga una Bola ígnea que viene en camino', () => {
    const state = scene([{ x: 0, z: 13 }]);
    const me = wizard(state, 1);
    stepMatch1(
      state,
      cast(['marea', 'marea', 'tormenta']),
      cast(['brasa', 'brasa'], { x: 0, z: -1 }),
    );
    run(state, 80);
    expect(me.hp).toBe(me.maxHp);
    expect(state.spells.some((s) => s.kind === 'projectile')).toBe(false);
  });

  it('una Bola ígnea deshace el Muro de hielo, pero la explosión no cruza el muro', () => {
    const state = scene([{ x: 0, z: 6 }]);
    const foe = wizard(state, 2);
    run(state, 12, [], rules, rival(cast(['marea', 'marea'], { x: 0, z: -1 })));
    expect(walls(state)).toHaveLength(1);
    run(state, 60, cast(['brasa', 'brasa']));
    expect(walls(state)).toHaveLength(0);
    expect(foe.hp).toBe(foe.maxHp);
  });

  it('un hechizo con menos elementos solo debilita: le quita la mitad de lo que le queda', () => {
    const state = scene([{ x: 0, z: 6 }]);
    run(state, 12, [], rules, rival(cast(['marea', 'marea'], { x: 0, z: -1 })));
    const wall = walls(state)[0];
    if (!wall) throw new Error('sin muro');
    const before = wall.ticksLeft;
    // Una Chispa (Brasa, un elemento) contra el Muro de hielo (Marea, dos).
    run(state, 20, cast(['brasa']));
    expect(walls(state)).toHaveLength(1);
    expect(wall.ticksLeft).toBeLessThan(before / 2);
    expect(wall.ticksLeft).toBeGreaterThan(before / 2 - 25);
  });
});

describe('regla 2: concentración', () => {
  it('aturdir a quien drena corta el Drenaje; silenciarlo no', () => {
    const state = scene([{ x: 0, z: 5 }]);
    const me = wizard(state, 1);
    run(state, 12, cast(['umbra', 'brasa']));
    expect(state.spells.some((s) => s.kind === 'tether')).toBe(true);
    applyStatus(state, me, 'silenced', 2, rules);
    run(state, 3);
    expect(state.spells.some((s) => s.kind === 'tether')).toBe(true);
    applyStatus(state, me, 'stunned', 2, rules);
    run(state, 2);
    expect(state.spells.some((s) => s.kind === 'tether')).toBe(false);
  });
});

describe('regla 3: Marea empuja', () => {
  it('el Chorro empuja, moja y pega poco', () => {
    const state = scene([{ x: 0, z: 2.5 }]);
    const foe = wizard(state, 2);
    run(state, 6, cast(['marea']));
    expect(state.spells.some((s) => s.kind === 'stream')).toBe(true);
    expect(wizard(state, 1).statuses.streaming).toBeDefined();
    run(state, 30);
    expect(foe.pos.z).toBeGreaterThan(3.5);
    expect(foe.statuses.soaked).toBeDefined();
    expect(foe.hp).toBeGreaterThan(foe.maxHp - 20);
    expect(state.spells.some((s) => s.kind === 'stream')).toBe(false);
    expect(wizard(state, 1).statuses.streaming).toBeUndefined();
  });

  it('el Chorro apaga una Chispa que viene', () => {
    const state = scene([{ x: 0, z: 8 }]);
    const me = wizard(state, 1);
    run(state, 6, cast(['marea']));
    run(state, 30, [], rules, rival(cast(['brasa'], { x: 0, z: -1 })));
    expect(me.hp).toBe(me.maxHp);
  });

  it('aturdir a quien sostiene el Chorro lo corta', () => {
    const state = scene([{ x: 0, z: 2.5 }]);
    const me = wizard(state, 1);
    run(state, 6, cast(['marea']));
    applyStatus(state, me, 'stunned', 2, rules);
    run(state, 1);
    expect(state.spells.some((s) => s.kind === 'stream')).toBe(false);
    expect(me.statuses.streaming).toBeUndefined();
  });
});

describe('regla 4: limpiarse se teje', () => {
  it('el Manantial limpia la ceguera y la quemadura, pero no el silencio', () => {
    const state = scene([{ x: 0, z: 10 }]);
    const me = wizard(state, 1);
    applyStatus(state, me, 'blind', 2, rules);
    run(state, 12, cast(['marea', 'raiz']));
    applyStatus(state, me, 'burn', 2, rules);
    applyStatus(state, me, 'silenced', 2, rules, 200);
    run(state, 2);
    expect(me.statuses.blind).toBeUndefined();
    expect(me.statuses.burn).toBeUndefined();
    expect(me.statuses.silenced).toBeDefined();
  });
});

describe('regla 5: después de un control, un respiro', () => {
  it('quien sale de un aturdir no puede ser aturdido otra vez por un rato', () => {
    const state = scene([{ x: 0, z: 10 }]);
    const me = wizard(state, 1);
    applyStatus(state, me, 'stunned', 2, rules, 10);
    run(state, 11);
    expect(me.statuses.stunned).toBeUndefined();
    applyStatus(state, me, 'stunned', 2, rules, 10);
    expect(me.statuses.stunned).toBeUndefined();
    run(state, rules.statuses.steadfast.ticks + 1);
    applyStatus(state, me, 'stunned', 2, rules, 10);
    expect(me.statuses.stunned).toBeDefined();
  });

  it('despertar a golpes también deja el respiro', () => {
    const state = scene([{ x: 0, z: 10 }]);
    const me = wizard(state, 1);
    applyStatus(state, me, 'asleep', 2, rules);
    applyHit(state, me, 2, spellPayload('spark', ['brasa'], 5), rules);
    run(state, 1);
    expect(me.statuses.asleep).toBeUndefined();
    expect(me.statuses.steadfast).toBeDefined();
  });
});

describe('regla 7: los muros son muros', () => {
  it('el Rayo en cadena no pasa a través de un Muro de hielo rival', () => {
    const state = scene([{ x: 0, z: 5 }]);
    const foe = wizard(state, 2);
    run(state, 12, [], rules, rival(cast(['marea', 'marea'], { x: 0, z: -1 })));
    run(state, 12, cast(['tormenta', 'brasa']));
    expect(foe.hp).toBe(foe.maxHp);
  });
});

describe('regla 8: encadenar paga', () => {
  it('quien arde se cura la mitad', () => {
    const state = scene([{ x: 0, z: 10 }]);
    const me = wizard(state, 1);
    me.hp = 50;
    applyStatus(state, me, 'burn', 2, rules);
    healWizard(state, me, 20);
    expect(me.hp).toBe(60);
  });

  it('la Brasa maldita suma lo que le quedaba a la quemadura', () => {
    const state = scene([{ x: 0, z: 10 }]);
    const me = wizard(state, 1);
    applyStatus(state, me, 'burn', 2, rules, 40);
    applyHit(state, me, 2, spellPayload('claw', ['umbra'], 1), rules);
    expect(me.statuses.burn).toBeUndefined();
    expect(me.statuses.curse?.ticks).toBe(90 + 40);
  });
});

describe('regla 9: el mejor bono gana', () => {
  it('un golpe con Velo sobre alguien con Ácido no suma los dos', () => {
    const state = scene([{ x: 0, z: 10 }]);
    const me = wizard(state, 1);
    applyStatus(state, me, 'exposed', 2, rules);
    const exposed = rules.statuses.exposed.damageMultiplier;
    const payload = { ...spellPayload('spark', ['brasa'], 30), boost: 1.5 };
    applyHit(state, me, 2, payload, rules);
    expect(me.maxHp - me.hp).toBeCloseTo((30 * Math.max(1.5, exposed)) / 1.5, 5);
  });
});

describe('regla 10: cada elemento puede cortar con dos elementos', () => {
  /** El mago 2, a `z`, le tira un Drenaje al 1. */
  function drainedFrom(z: number): MatchState {
    const state = scene([{ x: 0, z }]);
    run(state, 12, [], rules, rival(cast(['umbra', 'brasa'], { x: 0, z: -1 })));
    expect(state.spells.some((s) => s.kind === 'tether')).toBe(true);
    return state;
  }

  it('el Estallido corta el Drenaje de quien está cerca', () => {
    const state = drainedFrom(2.5);
    run(state, 12, cast(['brasa', 'umbra']));
    expect(state.spells.some((s) => s.kind === 'tether')).toBe(false);
  });

  it('la Muralla de raíces levanta al rival sobre el que brota y le corta el Drenaje', () => {
    const state = drainedFrom(rules.spells.rootWall.distance);
    run(state, 12, cast(['raiz', 'raiz']));
    expect(wizard(state, 2).statuses.airborne).toBeDefined();
    expect(state.spells.some((s) => s.kind === 'tether')).toBe(false);
  });
});

describe('Señuelo', () => {
  it('quien le pega al doble queda ciego', () => {
    const state = scene([{ x: 0, z: 6 }]);
    run(state, 12, cast(['umbra', 'tormenta']));
    expect(state.spells.some((s) => s.kind === 'summon' && s.summon === 'decoy')).toBe(true);
    run(state, 30, [], rules, rival(cast(['brasa'], { x: 0, z: -1 })));
    expect(wizard(state, 2).statuses.blind).toBeDefined();
  });
});

describe('Muro de hielo', () => {
  it('lanzado sin arrastrar sale más cerca, para frenar lo que ya viene', () => {
    const state = scene([{ x: 0, z: 10 }]);
    run(state, 12, cast(['marea', 'marea']));
    const wall = walls(state)[0];
    expect(wall?.center.z).toBeCloseTo(rules.spells.iceWall.autoDistance, 5);
  });
});

/** El mago 1 y el 2 lanzan en el mismo paso. */
function stepMatch1(state: MatchState, mine: Intent[], theirs: Intent[]): void {
  run(state, 1, mine, rules, rival(theirs));
}
