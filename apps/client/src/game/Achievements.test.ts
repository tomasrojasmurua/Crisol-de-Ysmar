import { ACHIEVEMENTS } from '@crisol/content';
import { describe, expect, it } from 'vitest';
import {
  achievementCounts,
  achievementState,
  achievementStates,
  nextLine,
  progressMade,
} from './Achievements';
import { EMPTY_RECORD, type PlayerRecord } from './PlayerStats';

const book = { spells: 0, greatSpells: 0, combos: 0, masterWins: 0 };
const byId = (id: string) => {
  const a = ACHIEVEMENTS.find((x) => x.id === id);
  if (!a) throw new Error(id);
  return a;
};
const counts = (patch: Partial<PlayerRecord>, extra = {}) =>
  achievementCounts({ ...EMPTY_RECORD, ...patch }, { ...book, ...extra });

describe('logros con niveles', () => {
  it('sin jugar, nada llega a Madera', () => {
    expect(achievementStates(counts({})).every((s) => s.tier === -1)).toBe(true);
  });

  it('cada nivel pide su cifra y dice cuánto falta', () => {
    const state = achievementState(byId('alchemist'), 42);
    expect(state.tier).toBe(2);
    expect(nextLine(state)).toBe('42 de 80 para Plata');
    expect(nextLine(achievementState(byId('alchemist'), 5000))).toBe('Completo');
    expect(nextLine(achievementState(byId('ladder'), 2))).toBe('Bronce: vence a la IA Adepto');
  });

  it('las victorias contra la IA fácil suben solo hasta Bronce', () => {
    expect(counts({ wins: 60, easyWins: 60 }).wins).toBe(15);
    expect(counts({ wins: 60, easyWins: 50 }).wins).toBe(25);
    expect(counts({ wins: 60, easyWins: 0 }).wins).toBe(60);
  });

  it('la escalera sigue al Maestro: vencido, 10 veces y 3 seguidas', () => {
    expect(counts({ ladder: 3 }).ladder).toBe(3);
    expect(counts({ ladder: 2 }, { masterWins: 1 }).ladder).toBe(5);
    expect(counts({ ladder: 5, masterWins: 10 }).ladder).toBe(6);
    expect(counts({ ladder: 5, masterWins: 10, bestMasterStreak: 3 }).ladder).toBe(7);
    expect(counts({ ladder: 5, masterWins: 2, bestMasterStreak: 3 }).ladder).toBe(5);
  });

  it('el control se cuenta en minutos y la maestría por elemento', () => {
    const c = counts({ control: 179, elementWins: { umbra: 4 } });
    expect(c.controlMinutes).toBe(2);
    expect(c['mastery.umbra']).toBe(4);
    expect(c['mastery.brasa']).toBe(0);
  });

  it('lo que avanzó: primero lo que subió de nivel, después lo más cerca', () => {
    const before = counts({ reactions: 28, beasts: 4, chains: 1 });
    const after = counts({ reactions: 31, beasts: 5, chains: 2 });
    const made = progressMade(before, after);
    expect(made.map((m) => [m.state.achievement.id, m.rose])).toEqual([
      ['alchemist', true],
      ['hunter', true],
      ['chainer', false],
    ]);
    expect(progressMade(before, before)).toEqual([]);
  });
});
