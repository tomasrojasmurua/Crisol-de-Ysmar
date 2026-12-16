import type { WizardMatchStats } from '@crisol/core';
import { describe, expect, it } from 'vitest';
import {
  addMatch,
  EMPTY_RECORD,
  type FinishedMatch,
  newRecords,
  parseRecord,
  topElement,
  topSpells,
} from './PlayerStats';

function own(patch: Partial<WizardMatchStats> = {}): WizardMatchStats {
  return {
    id: 1,
    damage: 120.4,
    taken: 80,
    knockouts: 2,
    falls: 1,
    casts: 10,
    reactions: 1,
    beasts: 0,
    spells: { spark: 6, step: 4 },
    ...patch,
  };
}

function match(id: string, outcome: FinishedMatch['outcome'], online = false): FinishedMatch {
  return { id, outcome, mode: 'duel', online, own: own() };
}

describe('historial del jugador', () => {
  it('suma partidas, rachas, modos y récords', () => {
    let record = addMatch(EMPTY_RECORD, match('a', 'win'));
    record = addMatch(record, match('b', 'win', true));
    record = addMatch(record, match('c', 'loss'));
    expect(record).toMatchObject({
      played: 3,
      wins: 2,
      streak: 0,
      bestStreak: 2,
      damage: 360,
      knockouts: 6,
      bestDamage: 120,
      online: { played: 1, wins: 1 },
      byMode: { duel: { played: 3, wins: 2 } },
    });
    expect(topSpells(record, 1)).toEqual([{ spell: 'spark', count: 18 }]);
  });

  it('no suma dos veces la misma partida', () => {
    const once = addMatch(EMPTY_RECORD, match('a', 'win'));
    expect(addMatch(once, match('a', 'win'))).toBe(once);
  });

  it('lo guardado sobrevive a un viaje por texto y un respaldo roto da un historial vacío', () => {
    const record = addMatch(EMPTY_RECORD, match('a', 'draw'));
    expect(parseRecord(JSON.stringify(record))).toEqual(record);
    expect(parseRecord('no es json')).toEqual(EMPTY_RECORD);
    expect(parseRecord('{"played":-3,"wins":9,"spells":{"inventado":4}}')).toEqual(EMPTY_RECORD);
  });

  it('dice qué marcas de la partida superan tus mejores', () => {
    const before = {
      ...EMPTY_RECORD,
      played: 3,
      bestDamage: 100,
      bestKnockouts: 3,
      bestVariety: 1,
    };
    expect(newRecords(before, own())).toEqual(['Daño', 'Variedad']);
    // En la primera partida no hay con qué comparar.
    expect(newRecords(EMPTY_RECORD, own())).toEqual([]);
  });

  it('guarda lo que cuentan los logros y las últimas partidas', () => {
    const plays = { chains: 3, reads: 2, control: 41.6, revives: 1 };
    let record = addMatch(EMPTY_RECORD, {
      ...match('a', 'win'),
      plays,
      bot: 'novice',
      seal: 'reader',
    });
    record = addMatch(record, { ...match('b', 'win'), bot: 'master' });
    record = addMatch(record, { ...match('c', 'loss'), bot: 'master' });
    expect(record).toMatchObject({
      chains: 3,
      reads: 2,
      control: 42,
      revives: 1,
      easyWins: 1,
      ladder: 5,
      masterWins: 1,
      masterStreak: 0,
      bestMasterStreak: 1,
      elementWins: { brasa: 2 },
    });
    expect([...record.wonSpells].sort()).toEqual(['spark', 'step']);
    expect(record.history.map((h) => [h.outcome, h.spell, h.seal])).toEqual([
      ['win', 'spark', 'reader'],
      ['win', 'spark', null],
      ['loss', 'spark', null],
    ]);
    expect(parseRecord(JSON.stringify(record))).toEqual(record);
  });

  it('el elemento más tejido cuenta cada elemento del hechizo', () => {
    expect(topElement({})).toBeNull();
    expect(topElement({ spark: 1, splash: 3 })).toBe('marea');
  });
});
