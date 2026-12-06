import { GAME_RULES } from '@crisol/content';
import { probeSpell, SPELL_WEAVES } from '@crisol/core';
import { describe, expect, it } from 'vitest';
import { answerKind, escapeFrom, spellAnswer, statusesLeftBy } from './grimoireAnswers';

const kindOf = (spell: keyof typeof SPELL_WEAVES) =>
  answerKind(probeSpell(GAME_RULES, SPELL_WEAVES[spell]));

describe('Cómo responderle', () => {
  it('elige la respuesta según lo que deja el hechizo', () => {
    expect(kindOf('spark')).toBe('projectile');
    expect(kindOf('meteor')).toBe('strike');
    expect(kindOf('comet')).toBe('charge');
    expect(kindOf('hurricane')).toBe('sweeper');
    expect(kindOf('blink')).toBe('mobility');
    expect(kindOf('claw')).toBe('close');
  });

  it('nombra los elementos opuestos para desarmar un proyectil', () => {
    expect(spellAnswer(GAME_RULES, SPELL_WEAVES.spark)).toMatch(/Marea|Raíz/);
  });

  it('dice qué estados deja', () => {
    expect(statusesLeftBy('spark')).toContain('burn');
  });
});

describe('Cómo salir', () => {
  const known = [SPELL_WEAVES.step, SPELL_WEAVES.blink, SPELL_WEAVES.spring, SPELL_WEAVES.spark];

  it('enraizado: Paso y Destello te sacan', () => {
    const way = escapeFrom(GAME_RULES, 'root', known);
    expect(way.mode).toBe('rooted');
    expect(way.escapes).toEqual([SPELL_WEAVES.step, SPELL_WEAVES.blink]);
  });

  it('sin saltos: Paso y Destello no salen', () => {
    const way = escapeFrom(GAME_RULES, 'grounded', known);
    expect(way.blocked).toEqual([SPELL_WEAVES.step, SPELL_WEAVES.blink]);
  });

  it('aturdido no hay salida; silenciado se camina', () => {
    expect(escapeFrom(GAME_RULES, 'stunned', known).mode).toBe('stuck');
    expect(escapeFrom(GAME_RULES, 'silenced', known).mode).toBe('silent');
  });
});
