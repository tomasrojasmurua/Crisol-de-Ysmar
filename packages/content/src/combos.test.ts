import { SPELL_WEAVES } from '@crisol/core';
import { describe, expect, it } from 'vitest';
import { BOT_CHAINS } from './botChains';
import { BOT_COMBOS } from './botCombos';
import { chainRewardText } from './chainRules';
import { COMBOS } from './combos';
import { REACTION_TEXT } from './reactions';

describe('catálogo de combos', () => {
  it('tiene los 79 combos acordados, cada uno con su id', () => {
    expect(COMBOS).toHaveLength(79);
    expect(new Set(COMBOS.map((c) => c.id)).size).toBe(COMBOS.length);
    expect(new Set(COMBOS.map((c) => c.name)).size).toBe(COMBOS.length);
  });

  it('incluye cada reacción del juego una vez, con su mismo nombre', () => {
    const reactions = COMBOS.filter((c) => c.reaction);
    expect(reactions.map((c) => c.reaction).sort()).toEqual(Object.keys(REACTION_TEXT).sort());
    for (const combo of reactions) {
      expect(combo.name).toBe(REACTION_TEXT[combo.reaction ?? 'mire'].name);
    }
  });

  it('el tutorial entrega 3 combos que entre todos usan los 5 elementos', () => {
    const tutorial = COMBOS.filter((c) => c.tutorial).map((c) => c.id);
    expect(tutorial.sort()).toEqual(['amarre', 'brasa-maldita', 'quiebre']);
  });

  it('cada combo tiene de 1 a 3 pasos y un texto', () => {
    for (const combo of COMBOS) {
      expect(combo.steps.length).toBeGreaterThanOrEqual(1);
      expect(combo.steps.length).toBeLessThanOrEqual(3);
      expect(combo.detail.length).toBeGreaterThan(10);
    }
  });

  it('en una seguidilla, ningún paso repite un elemento del anterior', () => {
    // La idea de la seguidilla: mientras descansan los elementos del primer hechizo, rematas
    // con los que te quedan. Las reacciones van por estado y las de equipo las tejen dos.
    const elementsOf = (step: (typeof COMBOS)[number]['steps'][number]): readonly string[] =>
      'spell' in step ? SPELL_WEAVES[step.spell] : 'element' in step ? [step.element] : [];
    for (const combo of COMBOS.filter((c) => !c.reaction && !c.team)) {
      for (let i = 0; i + 1 < combo.steps.length; i++) {
        const a = combo.steps[i];
        const b = combo.steps[i + 1];
        if (!a || !b) continue;
        const shared = elementsOf(a).filter((e) => elementsOf(b).includes(e));
        expect(shared, `${combo.id}, paso ${i + 1}`).toEqual([]);
      }
    }
  });

  it('marca los que faltan por confirmar con la simulación', () => {
    expect(COMBOS.filter((c) => c.unverified)).toHaveLength(0);
  });
});

describe('seguidillas de la IA', () => {
  it('salen de los combos del Grimorio: un hechizo justo o cualquiera de un elemento', () => {
    expect(BOT_CHAINS.nightmare).toContain('skySpear');
    expect(BOT_CHAINS.spark).toContain('umbra');
  });

  it('no incluyen los pasos de equipo ni los combos sin confirmar', () => {
    for (const combo of COMBOS.filter((c) => c.team || c.unverified)) {
      const [a, b] = combo.steps;
      if (!a || !b || !('spell' in a) || !('spell' in b)) continue;
      const other = COMBOS.some(
        (c) =>
          c !== combo &&
          !c.team &&
          !c.unverified &&
          c.steps.some((s, i) => {
            const n = c.steps[i + 1];
            return 'spell' in s && s.spell === a.spell && n && 'spell' in n && n.spell === b.spell;
          }),
      );
      if (!other && !BOT_COMBOS[a.spell]?.includes(b.spell)) {
        expect(BOT_CHAINS[a.spell] ?? []).not.toContain(b.spell);
      }
    }
  });

  it('el Grimorio cuenta el premio de cada seguidilla con premio, con sus números', () => {
    const quiebre = COMBOS.find((c) => c.reaction === 'shatter');
    const sleepSpear = COMBOS.find((c) => c.id === 'sueno-y-lanza');
    expect(quiebre && chainRewardText(quiebre)).toBeNull();
    expect(sleepSpear && chainRewardText(sleepSpear)).toBe(
      'Remate a tiempo (2 s): pega 30% más (al menos 6) y sus estados duran 35% más. Si no ataca, sus elementos descansan 40% menos.',
    );
    for (const combo of COMBOS.filter((c) => c.team || c.unverified)) {
      expect(chainRewardText(combo)).toBeNull();
    }
  });
});
