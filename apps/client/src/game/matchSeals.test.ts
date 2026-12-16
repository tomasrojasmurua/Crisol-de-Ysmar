import { describe, expect, it } from 'vitest';
import { matchSeals, type SealStats } from './matchSeals';

const none: SealStats = { interrupts: 0, reactions: 0, variety: 0, control: 0, beasts: 0 };

describe('los sellos de partida', () => {
  it('van a quien más se lució, si llegó al mínimo', () => {
    const seals = matchSeals([
      { ...none, reactions: 3, variety: 8 },
      { ...none, reactions: 1, variety: 4, interrupts: 2 },
    ]);
    expect(seals[0]?.map((s) => s.name)).toEqual(['Alquimista', 'Tejedor']);
    expect(seals[1]?.map((s) => s.name)).toEqual(['Lector']);
  });

  it('los empatados lo comparten', () => {
    const seals = matchSeals([
      { ...none, beasts: 4 },
      { ...none, beasts: 4 },
    ]);
    expect(seals.map((s) => s.map((x) => x.name))).toEqual([['Cazador'], ['Cazador']]);
  });

  it('bajo el mínimo no hay sello', () => {
    expect(matchSeals([{ ...none, reactions: 1 }, none]).flat()).toEqual([]);
  });

  it('solo, no hay sellos', () => {
    expect(matchSeals([{ ...none, reactions: 9 }]).flat()).toEqual([]);
  });
});
