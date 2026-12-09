import { describe, expect, it } from 'vitest';
import { goalLine, parseUnlocks, type UnlockCounts, unlockReached } from './OutfitUnlocks';

const NOTHING: UnlockCounts = {
  tutorial: false,
  wins: 0,
  spells: 0,
  greatSpells: 0,
  combos: 0,
  beasts: 0,
  online: 0,
  storyActs: 0,
  bestStreak: 0,
  reactions: 0,
  masterWins: 0,
};

describe('hechiceros que se ganan', () => {
  it('se parte solo con el Errante', () => {
    const { save, added } = unlockReached({ owned: [], fresh: [], masterWins: 0 }, NOTHING);
    expect(save.owned).toEqual(['errante']);
    expect(added).toEqual([]);
  });

  it('cada meta cumplida abre su hechicero y queda como nuevo', () => {
    const start = { owned: ['errante'], fresh: [], masterWins: 0 };
    const { save, added } = unlockReached(start, { ...NOTHING, tutorial: true, wins: 1 });
    expect(added).toEqual(['chaman-3d', 'brasas']);
    expect(save.fresh).toEqual(['chaman-3d', 'brasas']);
    // Lo que ya tienes no se vuelve a abrir.
    expect(unlockReached(save, { ...NOTHING, tutorial: true, wins: 5 }).added).toEqual([]);
  });

  it('las metas con número muestran cuánto llevas, sin pasarse', () => {
    expect(goalLine({ kind: 'spells', count: 25 }, { ...NOTHING, spells: 18 })).toBe(
      'Descubre 25 hechizos · 18/25',
    );
    expect(goalLine({ kind: 'beasts', count: 20 }, { ...NOTHING, beasts: 40 })).toBe(
      'Derrota 20 bestias · 20/20',
    );
    expect(goalLine({ kind: 'storyAct', act: 1 }, NOTHING)).toBe(
      'Termina el acto 1 de la Historia',
    );
  });

  it('lo guardado se lee sin confiar: ids inventados fuera, nada guardado es null', () => {
    expect(parseUnlocks(null)).toBeNull();
    expect(parseUnlocks('{roto')).toBeNull();
    expect(
      parseUnlocks(JSON.stringify({ owned: ['sapo', 'dragon', 'sapo'], fresh: 3, masterWins: -2 })),
    ).toEqual({ owned: ['sapo'], fresh: [], masterWins: 0 });
  });
});
