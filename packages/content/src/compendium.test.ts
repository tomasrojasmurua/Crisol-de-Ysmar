import { SPELL_WEAVES } from '@crisol/core';
import { describe, expect, it } from 'vitest';
import { ELEMENT_GUIDES, STATUS_GUIDE } from './compendium';
import { GAME_RULES } from './rules';

describe('compendio de los elementos', () => {
  it('cada estado tiene nombre y explicación, y existe en las reglas', () => {
    for (const guide of Object.values(ELEMENT_GUIDES)) {
      for (const { status } of guide.statuses) {
        expect(STATUS_GUIDE[status], status).toBeDefined();
        expect(GAME_RULES.statuses[status], status).toBeDefined();
      }
    }
  });

  it('los hechizos de cada estado empiezan con ese elemento', () => {
    for (const [element, guide] of Object.entries(ELEMENT_GUIDES)) {
      for (const { status, spells } of guide.statuses) {
        expect(spells.length, status).toBeGreaterThan(0);
        for (const spell of spells)
          expect(SPELL_WEAVES[spell][0], `${element} ${spell}`).toBe(element);
      }
    }
  });
});
