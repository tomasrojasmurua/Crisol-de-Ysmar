import { COMBOS, SCHOOLS } from '@crisol/content';
import { SPELL_WEAVES } from '@crisol/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BattlePlans } from './BattlePlan';

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key) => data.get(key) ?? null,
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (key) => void data.delete(key),
    setItem: (key, value) => void data.set(key, value),
  };
}

describe('BattlePlans', () => {
  beforeEach(() => vi.stubGlobal('localStorage', memoryStorage()));
  afterEach(() => vi.unstubAllGlobals());

  it('guarda un hechizo o una seguidilla por casilla, y la tríada que llevas', () => {
    const plans = new BattlePlans();
    const combo = COMBOS.find((c) => !c.reaction);
    if (!combo) throw new Error('sin seguidillas');
    plans.set('attack', { kind: 'spell', weave: SPELL_WEAVES.spark });
    plans.set('finish', { kind: 'combo', combo });
    plans.choose(1);
    plans.set('defense', { kind: 'spell', weave: SPELL_WEAVES.step });

    const again = new BattlePlans();
    expect(again.activeIndex).toBe(1);
    expect(again.active.defense).toEqual({ kind: 'spell', weave: SPELL_WEAVES.step });
    again.choose(0);
    expect(again.momentOf(SPELL_WEAVES.spark)).toBe('attack');
    expect(again.filled.map((f) => f.moment)).toEqual(['attack', 'finish']);
  });

  it('el bolsillo de antes pasa a la tríada 1, en orden', () => {
    localStorage.setItem('crisol.bolsillo', JSON.stringify(['tormenta', 'brasa']));
    const plans = new BattlePlans();
    expect(plans.active.attack).toEqual({ kind: 'spell', weave: SPELL_WEAVES.step });
    expect(plans.active.defense).toEqual({ kind: 'spell', weave: SPELL_WEAVES.spark });
  });

  it('recuerda lo que sacaste (y lo olvida si lo vuelves a poner)', () => {
    const plans = new BattlePlans();
    plans.set('attack', { kind: 'spell', weave: SPELL_WEAVES.spark });
    plans.set('attack', { kind: 'spell', weave: SPELL_WEAVES.fireball });
    expect(plans.wasTakenOut(SPELL_WEAVES.spark)).toBe(true);
    expect(new BattlePlans().wasTakenOut(SPELL_WEAVES.spark)).toBe(true);
    plans.set('defense', { kind: 'spell', weave: SPELL_WEAVES.spark });
    expect(plans.wasTakenOut(SPELL_WEAVES.spark)).toBe(false);
  });

  it('lo que probaste y te quedaste deja fuera lo de antes', () => {
    const plans = new BattlePlans();
    plans.set('attack', { kind: 'spell', weave: SPELL_WEAVES.spark });
    plans.startTrial('attack', SPELL_WEAVES.fireball, 1);
    plans.keepTrial();
    expect(plans.wasTakenOut(SPELL_WEAVES.spark)).toBe(true);
    expect(plans.wasTakenOut(SPELL_WEAVES.fireball)).toBe(false);
  });

  it('la primera vez arma la tríada con lo del linaje, y no la pisa después', () => {
    const school = SCHOOLS[0];
    if (!school) throw new Error('sin linajes');
    const plans = new BattlePlans();
    plans.seed(school, () => true);
    expect(plans.filled.length).toBeGreaterThanOrEqual(2);
    expect(plans.active.finish?.kind).toBe('combo');
    plans.set('attack', null);
    plans.seed(school, () => true);
    expect(new BattlePlans().active.attack).toBeNull();
  });

  it('ignora lo guardado que ya no existe', () => {
    localStorage.setItem(
      'crisol.planes',
      JSON.stringify({ active: 7, plans: [{ attack: { s: 'nada' }, finish: { c: 'nada' } }] }),
    );
    const plans = new BattlePlans();
    expect(plans.activeIndex).toBe(2);
    expect(plans.plans[0]?.attack).toBeNull();
  });

  it('a prueba: tras la próxima partida, te lo quedas o vuelve lo de antes', () => {
    const plans = new BattlePlans();
    plans.set('defense', { kind: 'spell', weave: SPELL_WEAVES.step });
    plans.startTrial('defense', SPELL_WEAVES.comet, 4);
    const again = new BattlePlans();
    expect(again.trial?.played).toBe(4);
    expect(again.active.defense).toEqual({ kind: 'spell', weave: SPELL_WEAVES.comet });
    again.undoTrial();
    expect(again.trial).toBeNull();
    expect(new BattlePlans().active.defense).toEqual({ kind: 'spell', weave: SPELL_WEAVES.step });

    again.startTrial('defense', SPELL_WEAVES.comet, 5);
    again.keepTrial();
    expect(new BattlePlans().active.defense).toEqual({ kind: 'spell', weave: SPELL_WEAVES.comet });
    again.startTrial('attack', SPELL_WEAVES.spark, 5);
    again.set('attack', null);
    expect(again.trial).toBeNull();
  });
});
