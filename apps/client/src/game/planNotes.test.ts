import { COMBOS, GAME_RULES } from '@crisol/content';
import { SPELL_WEAVES, type SpellId } from '@crisol/core';
import { describe, expect, it } from 'vitest';
import type { Plan, PlanSlot } from './BattlePlan';
import { readPlan, triadStyle } from './planNotes';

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
  it('una tríada en blanco pide elegir, y lleva a la primera casilla', () => {
    const notes = readPlan(plan({}), GAME_RULES, none);
    expect(notes).toHaveLength(1);
    expect(notes[0]?.moment).toBe('attack');
  });

  it('las casillas no tienen rol: nada "no calza" por estar en una u otra', () => {
    const notes = readPlan(
      plan({ attack: spell('step'), defense: spell('spark'), finish: spell('splash') }),
      GAME_RULES,
      none,
    );
    expect(notes.map((n) => n.kind)).not.toContain('mismatch');
    expect(notes[0]?.kind).toBe('ready');
  });

  it('cuenta las casillas libres en una sola nota', () => {
    const notes = readPlan(plan({ attack: spell('spark') }), GAME_RULES, none);
    expect(notes[0]?.text).toBe('Te quedan 2 casillas libres.');
    expect(notes[0]?.moment).toBe('defense');
  });

  it('avisa si a la tríada entera le falta algo que te saque de apuros', () => {
    const notes = readPlan(
      plan({ attack: spell('spark'), defense: spell('splash'), finish: spell('fireball') }),
      GAME_RULES,
      none,
    );
    expect(notes[0]?.kind).toBe('gap');
    expect(notes[0]?.text).toContain('no tienes salida');
  });

  it('avisa si dos de la tríada piden el mismo elemento, con cuánto espera', () => {
    const notes = readPlan(
      plan({ attack: spell('spark'), defense: spell('step'), finish: spell('fireball') }),
      GAME_RULES,
      none,
    );
    expect(notes.map((n) => n.kind)).toEqual(['tired']);
    expect(notes[0]?.text).toContain('Chispa y Bola ígnea piden Brasa');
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

  it('ve cuando un hechizo de la tríada es el primer paso de tu seguidilla', () => {
    const notes = readPlan(
      plan({ attack: combo('blanco-quieto'), defense: spell('sap'), finish: spell('fireRain') }),
      GAME_RULES,
      none,
    );
    expect(notes.at(-1)?.kind).toBe('synergy');
    expect(notes.at(-1)?.text).toContain('abre');
  });

  it('no escribe más de tres notas', () => {
    const notes = readPlan(
      plan({ attack: spell('spark'), defense: spell('fireball') }),
      GAME_RULES,
      none,
    );
    expect(notes.length).toBeLessThanOrEqual(3);
  });
});

describe('triadStyle', () => {
  it('lee el estilo en lo que llevas, sin importar la casilla', () => {
    expect(triadStyle(plan({}))).toBeNull();
    expect(triadStyle(plan({ attack: spell('spark'), finish: spell('fireball') }))).toBe(
      'Pegar primero y fuerte',
    );
    const moving = triadStyle(plan({ attack: spell('spark'), defense: spell('step') }));
    expect(moving).toBe(triadStyle(plan({ finish: spell('spark'), attack: spell('step') })));
  });
});
