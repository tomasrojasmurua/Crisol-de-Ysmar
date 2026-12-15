import { STATUS_IDS } from '@crisol/core';
import { describe, expect, it } from 'vitest';
import { activeSigns, STATUS_SIGNS } from './statusIcons';

describe('señales de estado', () => {
  it('cada estado enciende a lo más una señal, y todos existen', () => {
    const seen = new Set<string>();
    for (const sign of STATUS_SIGNS) {
      for (const status of sign.statuses) {
        expect(STATUS_IDS).toContain(status);
        expect(seen.has(status)).toBe(false);
        seen.add(status);
      }
    }
  });

  it('ordena de lo más grave a lo que ayuda', () => {
    const signs = activeSigns({ regen: {}, stunned: {}, soaked: {} });
    expect(signs.map((s) => s.id)).toEqual(['stunned', 'soaked', 'regen']);
  });

  it('sin estados no hay señales', () => {
    expect(activeSigns({})).toEqual([]);
  });
});
