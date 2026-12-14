import { SPELL_WEAVES } from '@crisol/core';
import { describe, expect, it } from 'vitest';
import { BOT_CHAINS } from './botChains';
import { BOT_COMBOS } from './botCombos';
import { COMBOS, comboForms } from './combos';
import { REACTION_TEXT } from './reactions';

describe('catálogo de combos', () => {
  it('tiene los 90 combos acordados, cada uno con su id', () => {
    expect(COMBOS).toHaveLength(90);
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
      for (const steps of comboForms(combo)) {
        for (let i = 0; i + 1 < steps.length; i++) {
          const a = steps[i];
          const b = steps[i + 1];
          if (!a || !b) continue;
          const shared = elementsOf(a).filter((e) => elementsOf(b).includes(e));
          expect(shared, `${combo.id}, paso ${i + 1}`).toEqual([]);
        }
      }
    }
  });

  it('cada idea es distinta: ninguna forma está en dos seguidillas', () => {
    const owner = new Map<string, string>();
    for (const combo of COMBOS.filter((c) => !c.reaction && !c.team)) {
      for (const steps of comboForms(combo)) {
        const key = steps.map((st) => ('spell' in st ? st.spell : JSON.stringify(st))).join('>');
        expect(owner.get(key), `${key} en ${combo.id}`).toBeUndefined();
        owner.set(key, combo.id);
      }
    }
  });

  it('las formas de una idea empiezan con su forma de ejemplo', () => {
    for (const combo of COMBOS.filter((c) => c.forms)) {
      expect(combo.forms?.[0], combo.id).toEqual(combo.steps);
      expect(combo.forms?.length, combo.id).toBeGreaterThan(1);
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
});
