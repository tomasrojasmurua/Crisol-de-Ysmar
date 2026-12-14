import { describe, expect, it } from 'vitest';
import { applyHit, applyStatus, dealDamage, healWizard } from '../combat/hit';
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

describe('fichas de los Grandes: Marea, Raíz y Umbra', () => {
  const lone = () => scene([{ x: 0, z: 6 }]);

  it('el Agua de vida, sin caídos, cura', () => {
    const state = lone();
    const me = wizard(state, 1);
    me.hp = 50;
    run(state, 25, cast(['marea', 'brasa', 'raiz']));
    expect(me.hp).toBeCloseTo(50 + rules.spells.lifeWater.heal);
  });

  it('el Sacrificio sin aliado cobra vida y descansa todos tus elementos', () => {
    const state = lone();
    const me = wizard(state, 1);
    run(state, 25, cast(['marea', 'umbra', 'raiz']));
    expect(me.hp).toBe(me.maxHp - rules.spells.sacrifice.selfCost);
    expect(Object.values(me.fatigue).every((t) => t === 0)).toBe(true);
  });

  it('el Vínculo vital sin aliado te cura la mitad de lo que pegas', () => {
    const state = lone();
    const me = wizard(state, 1);
    run(state, 25, cast(['umbra', 'brasa', 'raiz']));
    me.hp = 50;
    dealDamage(state, wizard(state, 2), me.id, 20, 'projectile');
    expect(me.hp).toBeCloseTo(60);
  });

  it('el Injerto sin aliado se lo pones al rival: lo que él se cura, te cura', () => {
    const state = lone();
    const me = wizard(state, 1);
    const foe = wizard(state, 2);
    run(state, 25, cast(['raiz', 'marea', 'raiz']));
    expect(foe.statuses.tapped).toBeDefined();
    me.hp = 50;
    foe.hp = 50;
    healWizard(state, foe, 20);
    expect(me.hp).toBe(70);
  });

  it('la Pesadilla duerme 3 s y el golpe que despierta pega 50% más', () => {
    const state = lone();
    const foe = wizard(state, 2);
    run(state, 25, cast(['umbra', 'umbra', 'marea']));
    expect(foe.statuses.asleep).toBeDefined();
    const before = foe.hp;
    dealDamage(state, foe, 1, 10, 'projectile');
    expect(before - foe.hp).toBeCloseTo(10 * rules.statuses.asleep.wakeMultiplier);
  });

  it('el Espejo de agua devuelve un golpe instantáneo', () => {
    const state = scene([{ x: 0, z: 4 }]);
    const me = wizard(state, 1);
    const foe = wizard(state, 2);
    run(state, 25, [], rules, new Map([[2, cast(['marea', 'marea', 'umbra'], { x: 0, z: -1 })]]));
    expect(foe.statuses.mirroring).toBeDefined();
    applyHit(state, foe, me.id, spellPayload('claw', ['umbra'], 10, [], 0), rules);
    expect(foe.hp).toBe(foe.maxHp);
    expect(me.hp).toBe(me.maxHp - 10);
  });

  it('la Lluvia que borra corta la Venganza en tu contra y no deja volver a marcarte', () => {
    const state = lone();
    const me = wizard(state, 1);
    const foe = wizard(state, 2);
    foe.statuses.vengeful = { ticks: 300, sourceId: foe.id, targetId: me.id };
    run(state, 25, cast(['marea', 'tormenta', 'raiz']));
    expect(foe.statuses.vengeful).toBeUndefined();
    applyStatus(state, me, 'ashHunger', foe.id, rules);
    expect(me.statuses.ashHunger).toBeUndefined();
  });

  it('el Diluvio apaga el fuego del suelo', () => {
    const state = lone();
    state.spells.push({
      kind: 'zone',
      id: 999,
      ownerId: 2,
      team: 1,
      pos: { x: 0, z: 6 },
      radius: 1,
      effect: 'burn',
      weave: ['brasa'],
      durationTicks: 300,
      ticksLeft: 300,
    });
    run(state, 25, cast(['marea', 'tormenta', 'marea']));
    expect(state.spells.some((s) => s.kind === 'zone' && s.effect === 'burn')).toBe(false);
  });

  it('el Vaho apaga las quemaduras de tu equipo', () => {
    const state = scene([{ x: 15, z: 15 }]);
    const me = wizard(state, 1);
    applyStatus(state, me, 'burn', 2, rules);
    state.spells.push({
      kind: 'zone',
      id: 999,
      ownerId: 1,
      team: 0,
      pos: { x: 0, z: 0 },
      radius: 3,
      effect: 'mist',
      weave: ['marea', 'marea', 'brasa'],
      durationTicks: 150,
      ticksLeft: 150,
    });
    run(state, 2);
    expect(me.statuses.burn).toBeUndefined();
  });

  it('la Marea de almas pega a los rivales que cruza y te cura por cada uno', () => {
    const state = lone();
    const me = wizard(state, 1);
    const foe = wizard(state, 2);
    me.hp = 50;
    run(state, 60, cast(['umbra', 'marea', 'tormenta']));
    expect(foe.hp).toBeLessThanOrEqual(foe.maxHp - rules.spells.soulTide.damage);
    expect(me.hp).toBe(50 + rules.spells.soulTide.heal);
  });

  it('el Paso entre árboles sin árboles avanza 8 m', () => {
    const state = scene([{ x: 15, z: 15 }]);
    run(state, 25, cast(['raiz', 'umbra', 'tormenta']));
    expect(wizard(state, 1).pos.z).toBeCloseTo(rules.spells.treeStride.fallbackDistance);
  });
});
