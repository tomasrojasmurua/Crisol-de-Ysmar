import { describe, expect, it } from 'vitest';
import type { SpellPayload } from '../match/state';
import type { GameRules } from '../rules';
import { SPELL_WEAVES, type SpellId } from '../spells/catalog';
import { TEST_RULES } from '../testing/rules.fixture';
import { cast, run, scene, wizard } from '../testing/spellScene';
import { applyHit } from './hit';

/** Reglas con una seguidilla de prueba: Chispa y luego cualquier hechizo de Umbra (★★). */
const rules: GameRules = {
  ...TEST_RULES,
  chains: {
    ...TEST_RULES.chains,
    links: { spark: [{ to: 'umbra', level: 2, combo: 'prueba' }] },
  },
};

function claw(damage = 10): SpellPayload {
  return {
    form: 'projectile',
    weave: ['umbra'],
    damage,
    statuses: ['slow'],
    spell: 'claw',
    blastRadius: 0,
    pierce: false,
  };
}

function armed(tick = 0) {
  const state = scene([{ x: 0, z: 4 }], rules);
  const me = wizard(state, 1);
  me.chain = { spell: 'claw', level: 2, combo: 'prueba', tick, struck: [] };
  return { state, me, rival: wizard(state, 2) };
}

describe('seguidillas del Grimorio', () => {
  it('el remate armado pega más, deja su estado más tiempo y lo avisa una vez', () => {
    const { state, rival } = armed();
    // El primero suma al menos 6 (★★); los siguientes, 30% más.
    applyHit(state, rival, 1, claw(), rules);
    expect(rival.hp).toBeCloseTo(rival.maxHp - 16);
    expect(rival.statuses.slow?.ticks).toBe(Math.round(rules.statuses.slow.ticks * 1.35));
    applyHit(state, rival, 1, claw(), rules);
    expect(rival.hp).toBeCloseTo(rival.maxHp - 29);
    const told = state.events.filter((e) => e.type === 'finisher');
    expect(told).toEqual([
      { type: 'finisher', combo: 'prueba', level: 2, targetId: 2, sourceId: 1 },
    ]);
  });

  it('un remate sin daño no suma daño: solo alarga su estado', () => {
    const { state, rival } = armed();
    applyHit(state, rival, 1, claw(0), rules);
    expect(rival.hp).toBe(rival.maxHp);
    expect(rival.statuses.slow?.ticks).toBe(Math.round(rules.statuses.slow.ticks * 1.35));
  });

  it('otro hechizo, o el remate fuera de tiempo, pega lo normal', () => {
    const other = armed();
    applyHit(other.state, other.rival, 1, { ...claw(), spell: 'drain' }, rules);
    expect(other.rival.hp).toBeCloseTo(other.rival.maxHp - 10);
    const late = armed(-rules.chains.hitTicks - 1);
    applyHit(late.state, late.rival, 1, claw(), rules);
    expect(late.rival.hp).toBeCloseTo(late.rival.maxHp - 10);
  });

  it('lanzar el remate a tiempo lo arma; tarde o sin abrir, no', () => {
    const state = scene([{ x: 0, z: 30 }], rules);
    const me = wizard(state, 1);
    run(state, 20, cast(['brasa']), rules);
    expect(me.lastRelease?.spell).toBe('spark');
    run(state, 20, cast(['umbra']), rules);
    expect(me.chain).toMatchObject({ spell: 'claw', level: 2, combo: 'prueba' });

    const slow = scene([{ x: 0, z: 30 }], rules);
    run(slow, 20, cast(['brasa']), rules);
    run(slow, rules.chains.windowTicks + 10, [], rules);
    run(slow, 20, cast(['umbra']), rules);
    expect(wizard(slow, 1).chain).toBeNull();

    // Si el remate repite elemento, tiene además lo que le faltaba descansar.
    const again: GameRules = {
      ...rules,
      chains: { ...rules.chains, links: { spark: [{ to: 'fireball', level: 1, combo: 'otra' }] } },
    };
    const patient = scene([{ x: 0, z: 30 }], again);
    const caster = wizard(patient, 1);
    run(patient, 20, cast(['brasa']), again);
    const released = caster.lastRelease?.tick ?? 0;
    while (patient.tick < released + again.chains.windowTicks + 10) run(patient, 1, [], again);
    run(patient, 30, cast([...SPELL_WEAVES.fireball]), again);
    expect(caster.chain).toMatchObject({ spell: 'fireball', combo: 'otra' });

    const alone = scene([{ x: 0, z: 30 }], rules);
    run(alone, 20, cast(['umbra']), rules);
    expect(wizard(alone, 1).chain).toBeNull();
  });
});

describe('remates sin golpe', () => {
  /** Chispa y luego Destello (moverse, ★); Savia y luego Pesadilla (dormir, ★★★). */
  const quiet: GameRules = {
    ...TEST_RULES,
    chains: {
      ...TEST_RULES.chains,
      links: {
        spark: [{ to: 'blink', level: 1, combo: 'fuga' }],
        sap: [{ to: 'nightmare', level: 3, combo: 'sueno' }],
      },
    },
  };

  /** Lanza `then` (después de `opener`, si hay) y devuelve el mago al soltarlo. */
  function castAfter(then: SpellId, opener: SpellId | null, rival: { x: number; z: number }) {
    const state = scene([rival], quiet);
    const me = wizard(state, 1);
    if (opener) run(state, 20, cast([...SPELL_WEAVES[opener]], { x: 1, z: 0 }), quiet);
    run(state, 1, cast([...SPELL_WEAVES[then]]), quiet);
    for (let i = 0; i < 60 && me.lastRelease?.spell !== then; i++) run(state, 1, [], quiet);
    return { state, me, rival: wizard(state, 2) };
  }

  it('el que no ataca deja sus elementos descansando menos', () => {
    const plain = castAfter('blink', null, { x: 0, z: 30 });
    const chained = castAfter('blink', 'spark', { x: 0, z: 30 });
    const before = plain.me.fatigue.tormenta;
    expect(chained.me.fatigue.tormenta).toBe(Math.round(before * 0.7));
    expect(chained.state.events).toContainEqual({
      type: 'finisher',
      combo: 'fuga',
      level: 1,
      targetId: 1,
      sourceId: 1,
    });
  });

  it('el que pone su estado al salir lo deja más tiempo (la Pesadilla)', () => {
    const plain = castAfter('nightmare', null, { x: 0, z: 3 });
    const chained = castAfter('nightmare', 'sap', { x: 0, z: 3 });
    const base = plain.rival.statuses.asleep?.ticks ?? 0;
    expect(base).toBeGreaterThan(0);
    expect(chained.rival.statuses.asleep?.ticks).toBe(Math.round(base * 1.5));
  });
});
