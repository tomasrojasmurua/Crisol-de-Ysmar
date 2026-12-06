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

  it('guarda un hechizo o una seguidilla por momento, y el plan que llevas', () => {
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

  it('el bolsillo de antes pasa al plan 1, cada hechizo a su momento', () => {
    localStorage.setItem('crisol.bolsillo', JSON.stringify(['tormenta', 'brasa']));
    const plans = new BattlePlans();
    expect(plans.active.attack).toEqual({ kind: 'spell', weave: SPELL_WEAVES.spark });
    expect(plans.active.defense).toEqual({ kind: 'spell', weave: SPELL_WEAVES.step });
  });

  it('la primera vez arma el plan con lo del linaje, y no lo pisa después', () => {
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
});
