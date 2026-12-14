import { describe, expect, it } from 'vitest';
import { applyHit, applyStatus, dealDamage, healWizard } from '../combat/hit';
import type { Summon } from '../match/state';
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

describe('fichas de los Grandes: los rehechos de Brasa y Tormenta', () => {
  it('la Granada solar estalla al tocar ✦ sin tejer', () => {
    const state = scene([{ x: 0, z: 8 }]);
    const foe = wizard(state, 2);
    run(state, 25, cast(['brasa', 'tormenta', 'brasa']));
    expect(foe.hp).toBe(foe.maxHp);
    run(state, 1, cast([]));
    expect(foe.hp).toBeLessThanOrEqual(foe.maxHp - rules.spells.solarGrenade.damage);
    expect(state.spells.some((s) => s.kind === 'field' && s.mode === 'solarOrb')).toBe(false);
  });

  it('el Incendio forestal levanta un muro de fuego cruzado que quema a quien lo pisa', () => {
    const state = scene([{ x: 3, z: 6 }]);
    run(state, 25, cast(['brasa', 'tormenta', 'raiz']));
    const flames = state.spells.filter((s) => s.kind === 'zone' && s.effect === 'burn');
    expect(flames.length).toBeGreaterThan(2);
    const xs = flames.map((s) => (s.kind === 'zone' ? s.pos.x : 0));
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(rules.spells.forestFire.length, 0);
    expect(wizard(state, 2).statuses.burn).toBeDefined();
  });

  it('con el Hambre de ceniza la quemadura dura el doble y te cura', () => {
    const state = scene([{ x: 0, z: 6 }]);
    const me = wizard(state, 1);
    const foe = wizard(state, 2);
    run(state, 25, cast(['brasa', 'umbra', 'raiz']));
    expect(foe.statuses.ashHunger).toBeDefined();
    applyStatus(state, foe, 'burn', me.id, rules);
    expect(foe.statuses.burn?.ticks).toBe(rules.statuses.burn.ticks * 2);
    me.hp = 50;
    run(state, 30);
    expect(me.hp).toBeGreaterThan(50);
  });

  it('el Rayo cargado suelto enseguida pega poco y no aturde', () => {
    const state = scene([{ x: 0, z: 10 }]);
    const foe = wizard(state, 2);
    run(state, 20, cast(['tormenta', 'brasa', 'brasa']));
    expect(wizard(state, 1).statuses.overcharged).toBeDefined();
    run(state, 1, cast([]));
    const spec = rules.spells.overload;
    expect(foe.hp).toBeLessThan(foe.maxHp - spec.minDamage + 0.01);
    expect(foe.hp).toBeGreaterThan(foe.maxHp - spec.minDamage - 5);
    expect(foe.statuses.stunned).toBeUndefined();
  });

  it('el Rayo cargado a carga llena sale solo, pega el máximo y aturde', () => {
    const state = scene([{ x: 0, z: 10 }]);
    const me = wizard(state, 1);
    const foe = wizard(state, 2);
    run(state, 20, cast(['tormenta', 'brasa', 'brasa']));
    for (let i = 0; i < 80 && me.statuses.overcharged; i++) run(state, 1);
    expect(me.statuses.overcharged).toBeUndefined();
    expect(foe.hp).toBeCloseTo(foe.maxHp - rules.spells.overload.maxDamage, 0);
    expect(foe.statuses.stunned).toBeDefined();
  });

  it('aturdir a quien carga el Rayo lo corta', () => {
    const state = scene([{ x: 0, z: 10 }]);
    const me = wizard(state, 1);
    const foe = wizard(state, 2);
    run(state, 20, cast(['tormenta', 'brasa', 'brasa']));
    applyStatus(state, me, 'stunned', foe.id, rules);
    run(state, 60);
    expect(me.statuses.overcharged).toBeUndefined();
    expect(foe.hp).toBe(foe.maxHp);
  });

  it('la Carga estática aturde al primer rival que te pega', () => {
    const state = scene([{ x: 0, z: 6 }]);
    const me = wizard(state, 1);
    const foe = wizard(state, 2);
    run(state, 25, cast(['tormenta', 'marea', 'brasa']));
    expect(me.statuses.staticCharge).toBeDefined();
    applyHit(state, me, foe.id, spellPayload('spark', ['brasa'], 5, [], 0), rules);
    expect(foe.statuses.stunned?.ticks).toBe(rules.statuses.staticCharge.stunTicks);
    expect(me.statuses.staticCharge).toBeUndefined();
  });
});

describe('fichas de los Grandes: los rehechos de Raíz y Umbra', () => {
  /** Una invocación del rival (mago 2) en `pos`. */
  function rivalSummon(
    state: ReturnType<typeof scene>,
    kind: Summon['summon'],
    pos: { x: number; z: number },
  ): Summon {
    const created: Summon = {
      kind: 'summon',
      summon: kind,
      id: state.nextEntityId++,
      ownerId: 2,
      team: 1,
      pos,
      facing: { x: 0, z: -1 },
      hp: 50,
      maxHp: 50,
      radius: 0.5,
      durationTicks: 900,
      ticksLeft: 900,
      cooldown: 0,
      targetId: null,
      slot: 0,
      payload: spellPayload('lightningRod', ['tormenta'], 5, [], 0),
    };
    state.spells.push(created);
    return created;
  }

  it('Domar te pasa una invocación rival chica por 8 s', () => {
    const state = scene([{ x: 20, z: 20 }]);
    const rod = rivalSummon(state, 'lightningRod', { x: 0, z: 5 });
    run(state, 25, cast(['raiz', 'brasa', 'brasa']));
    expect(rod.team).toBe(0);
    expect(rod.ownerId).toBe(1);
    expect(rod.ticksLeft).toBeLessThanOrEqual(rules.spells.tameBeast.durationTicks);
  });

  it('la Marea negra pone a pelear para ti las invocaciones rivales, también las grandes', () => {
    const state = scene([{ x: 20, z: 20 }]);
    const tree = rivalSummon(state, 'ancientTree', { x: 0, z: 6 });
    const far = rivalSummon(state, 'lightningRod', { x: 0, z: -15 });
    run(state, 25, cast(['marea', 'umbra', 'umbra']));
    expect(tree.team).toBe(0);
    expect(tree.ownerId).toBe(1);
    expect(far.team).toBe(1);
    run(state, rules.spells.oblivionMist.durationTicks);
    expect(tree.team).toBe(1);
    expect(tree.ownerId).toBe(2);
    expect(tree.loan).toBeUndefined();
  });

  it('la Marea negra no se lleva al Muñeco vudú', () => {
    const state = scene([{ x: 20, z: 20 }]);
    const doll = rivalSummon(state, 'voodooDoll', { x: 0, z: 4 });
    run(state, 25, cast(['marea', 'umbra', 'umbra']));
    expect(doll.team).toBe(1);
  });

  it('Domar no puede con una invocación grande', () => {
    const state = scene([{ x: 20, z: 20 }]);
    const golem = rivalSummon(state, 'magmaGolem', { x: 0, z: 5 });
    run(state, 25, cast(['raiz', 'brasa', 'brasa']));
    expect(golem.team).toBe(1);
  });

  it('con la Raíz rastrera, el rival que se teletransporta queda enraizado al llegar', () => {
    const state = scene([{ x: 0, z: 8 }]);
    const foe = wizard(state, 2);
    run(state, 25, cast(['raiz', 'tormenta', 'umbra']));
    expect(foe.statuses.creeping).toBeDefined();
    run(state, 10, [], rules, new Map([[2, cast(['tormenta', 'tormenta'], { x: 1, z: 0 })]]));
    expect(foe.statuses.creeping).toBeUndefined();
    expect(foe.statuses.root).toBeDefined();
  });

  it('la Alfombra de musgo cura a tu equipo y deja a la vista al rival que entra', () => {
    const state = scene([{ x: 0, z: 3 }]);
    const me = wizard(state, 1);
    const foe = wizard(state, 2);
    me.hp = 50;
    foe.statuses.veiled = { ticks: 300, sourceId: foe.id };
    run(state, 50, cast(['raiz', 'umbra', 'marea']));
    expect(me.hp).toBeGreaterThan(50);
    expect(foe.statuses.veiled).toBeUndefined();
  });

  it('el Tejido mudo tapa un solo hechizo', () => {
    const state = scene([{ x: 20, z: 20 }]);
    const me = wizard(state, 1);
    run(state, 25, cast(['umbra', 'tormenta', 'umbra']));
    expect(me.statuses.disguised).toBeDefined();
    run(state, 10, cast(['brasa']));
    expect(me.statuses.disguised).toBeUndefined();
  });

  it('con el Mal de ojo, el próximo estado que le pones dura el doble, y solo ese', () => {
    const state = scene([{ x: 0, z: 6 }]);
    const me = wizard(state, 1);
    const foe = wizard(state, 2);
    run(state, 25, cast(['umbra', 'brasa', 'marea']));
    expect(foe.statuses.hexed).toBeDefined();
    applyStatus(state, foe, 'slow', me.id, rules);
    expect(foe.statuses.slow?.ticks).toBe(rules.statuses.slow.ticks * 2);
    expect(foe.statuses.hexed).toBeUndefined();
    applyStatus(state, foe, 'blind', me.id, rules);
    expect(foe.statuses.blind?.ticks).toBe(rules.statuses.blind.ticks);
  });

  it('el Mal de ojo no alarga lo que desarma', () => {
    const state = scene([{ x: 0, z: 6 }]);
    const me = wizard(state, 1);
    const foe = wizard(state, 2);
    run(state, 25, cast(['umbra', 'brasa', 'marea']));
    applyStatus(state, foe, 'stunned', me.id, rules);
    expect(foe.statuses.stunned?.ticks).toBe(rules.statuses.stunned.ticks);
    expect(foe.statuses.hexed).toBeDefined();
  });

  it('la Transfusión le pasa tus estados al rival', () => {
    // Ciego solo se ve de cerca: el rival tiene que estar encima.
    const state = scene([{ x: 0, z: 2.5 }]);
    const me = wizard(state, 1);
    const foe = wizard(state, 2);
    me.statuses.slow = { ticks: 200, sourceId: foe.id };
    me.statuses.blind = { ticks: 200, sourceId: foe.id };
    run(state, 25, cast(['umbra', 'marea', 'umbra']));
    expect(me.statuses.slow).toBeUndefined();
    expect(me.statuses.blind).toBeUndefined();
    expect(foe.statuses.slow).toBeDefined();
    expect(foe.statuses.blind).toBeDefined();
  });

  it('sin estados encima, la Transfusión no sale', () => {
    const state = scene([{ x: 0, z: 6 }]);
    run(state, 25, cast(['umbra', 'marea', 'umbra']));
    expect(Object.keys(wizard(state, 2).statuses)).toHaveLength(0);
  });
});
