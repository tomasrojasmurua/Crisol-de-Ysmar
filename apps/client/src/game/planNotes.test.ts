import { COMBOS, GAME_RULES } from '@crisol/content';
import { SPELL_WEAVES, type SpellId } from '@crisol/core';
import { describe, expect, it } from 'vitest';
import type { Plan, PlanSlot } from './BattlePlan';
import { readPlan } from './planNotes';

const spell = (id: SpellId): PlanSlot => ({ kind: 'spell', weave: SPELL_WEAVES[id] });
const combo = (id: string): PlanSlot => {
  const found = COMBOS.find((c) => c.id === id);
  if (!found) throw new Error(`sin ${id}`);
  return { kind: 'combo', combo: found };
};
const plan = (p: Partial<Plan>): Plan => ({ attack: null, defense: null, finish: null, ...p });
const none = () => false;
const all = () => true;

describe('readPlan', () => {
  it('un plan en blanco pide empezar por el Ataque', () => {
    const notes = readPlan(plan({}), GAME_RULES, none);
    expect(notes).toHaveLength(1);
    expect(notes[0]?.moment).toBe('attack');
  });

  it('avisa los huecos y lo que no calza, y lleva al momento a arreglar', () => {
    const notes = readPlan(
      plan({ attack: spell('spark'), defense: spell('fireball') }),
      GAME_RULES,
      none,
    );
    expect(notes.map((n) => n.kind)).toEqual(['empty', 'mismatch', 'tired']);
    expect(notes[1]?.text).toContain('Bola');
    expect(notes[2]?.moment).toBe('defense');
    expect(notes[2]?.text).toContain('3 s');
  });

  it('avisa si el Remate espera al Ataque porque piden el mismo elemento', () => {
    const notes = readPlan(
      plan({ attack: spell('spark'), defense: spell('step'), finish: spell('fireball') }),
      GAME_RULES,
      none,
    );
    expect(notes.map((n) => n.kind)).toEqual(['tired']);
    expect(notes[0]?.moment).toBe('finish');
  });

  it('nombra la sinergia descubierta y solo insinúa la que no', () => {
    const p = plan({ attack: spell('spark'), defense: spell('step'), finish: spell('splash') });
    const known = readPlan(p, GAME_RULES, all);
    expect(known.map((n) => n.kind)).toEqual(['ready', 'synergy']);
    expect(known[1]?.combo?.id).toBe('vapor');
    const hidden = readPlan(p, GAME_RULES, none);
    expect(hidden[1]?.kind).toBe('hidden');
    expect(hidden[1]?.text).not.toContain('Vapor');
  });

  it('ve cuando el Ataque es el primer paso de la seguidilla del Remate', () => {
    const notes = readPlan(
      plan({ attack: spell('fireRain'), defense: spell('sap'), finish: combo('blanco-quieto') }),
      GAME_RULES,
      none,
    );
    expect(notes.map((n) => n.kind)).toEqual(['ready', 'synergy']);
  });

  it('no escribe más de tres notas', () => {
    const notes = readPlan(
      plan({ attack: spell('step'), defense: spell('fireball'), finish: null }),
      GAME_RULES,
      none,
    );
    expect(notes.length).toBe(3);
  });
});
