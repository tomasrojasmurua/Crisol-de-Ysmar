import { COMBOS, GAME_RULES, weaveKey } from '@crisol/content';
import { SPELL_WEAVES, TICK_RATE, type Weave } from '@crisol/core';
import { describe, expect, it } from 'vitest';
import type { Plan } from './BattlePlan';
import { type MatchRead, READ_EXTRAS } from './MatchReading';
import { type CounselInput, counsel } from './mentorAdvice';

const W = SPELL_WEAVES;
const TRIAD: Plan = {
  attack: { kind: 'spell', weave: W.spark },
  defense: { kind: 'spell', weave: W.step },
  finish: null,
};

const quiet: MatchRead = {
  taken: 0,
  byJob: {},
  unseen: 0,
  fromHiding: 0,
  outranged: 0,
  reach: 14,
  earlyProjectiles: 0,
  dodgeable: 0,
  saves: 0,
  crowdTicks: 0,
  fightTicks: 0,
  coverTicks: 0,
  tiredTicks: 0,
  outOfReach: 0,
  campsMine: 0,
  campsRival: 0,
  ...READ_EXTRAS,
};

const input = (over: Partial<CounselInput> = {}, read: Partial<MatchRead> = {}): CounselInput => ({
  master: 'brasa',
  outcome: 'loss',
  read: { ...quiet, ...read },
  triad: TRIAD,
  known: [W.spark, W.step],
  discovered: () => true,
  takenOut: () => false,
  casts: new Map(),
  previous: null,
  rules: GAME_RULES,
  ...over,
});

describe('counsel', () => {
  it('sin nada que decir, calla', () => {
    expect(counsel(input())).toBeNull();
  });

  it('si perdiste comiéndote proyectiles con Paso listo, te dice que lo uses (con su receta)', () => {
    const c = counsel(input({}, { taken: 200, byJob: { projectile: 150 }, dodgeable: 120 }));
    expect(c?.kind).toBe('use');
    expect(c?.line).toBe('Usa “Paso” cuando veas venir el proyectil');
    expect(c?.saw).toContain('120');
    expect(c?.todo).toContain('“Paso” ([[tormenta]])');
    expect(c?.spell).toBe(weaveKey(W.step));
    expect(c?.opener).toMatch(/aprendiz/);
  });

  it('sin nada que te mueva en la tríada, te dice que tejas Paso sin cambiarla; la receta, solo si la sabes', () => {
    const triad: Plan = { ...TRIAD, defense: { kind: 'spell', weave: W.fireball } };
    const read = { taken: 200, dodgeable: 120 };
    const knows = counsel(input({ triad, known: [W.spark, W.fireball, W.step] }, read));
    expect(knows?.line).toBe('Usa “Paso” cuando veas venir el proyectil');
    expect(knows?.why).toContain('no hay que cambiarla');
    expect(knows?.todo).toContain('[[tormenta]]');
    expect(knows?.trial).toBeUndefined();
    const not = counsel(input({ triad, known: [W.spark, W.fireball] }, read));
    expect(not?.todo).not.toContain('[[');
  });

  it('con los números de una partida real (daño de todos lados), igual ve lo esquivable', () => {
    const c = counsel(
      input(
        { known: [W.spark, W.step, W.fireball] },
        {
          taken: 361,
          byJob: { close: 139, projectile: 85, summon: 54, charge: 46, other: 37 },
          unseen: 75,
          earlyProjectiles: 85,
          dodgeable: 85,
          fightTicks: 1011,
        },
      ),
    );
    expect(c?.key).toBe(`use:dodge:${weaveKey(W.step)}`);
  });

  it('no repite el consejo de la partida anterior si tiene otro', () => {
    const read = {
      taken: 200,
      dodgeable: 120,
      earlyProjectiles: 90,
      fightTicks: 30 * TICK_RATE,
      coverTicks: 0,
    };
    const first = counsel(input({}, read));
    const next = counsel(input({ previous: first?.key ?? null }, read));
    expect(first?.key).not.toBe(next?.key);
    expect(next?.line).toBe('Cúbrete tras los árboles al empezar');
  });

  it('si ganaste, propone una sinergia con lo que llevas, en la casilla libre', () => {
    const c = counsel(input({ outcome: 'win', known: [W.spark, W.step, W.splash] }));
    expect(c?.kind).toBe('synergy');
    expect(c?.line).toBe('“Chispa” y “Salpicón” hacen “Vapor”');
    expect(c?.trial).toEqual({ weave: weaveKey(W.splash), moment: 'finish' });
  });

  it('la sinergia va en lugar de lo que menos usaste, nunca del que forma el par', () => {
    const full: Plan = { ...TRIAD, finish: { kind: 'spell', weave: W.fireball } };
    const casts = new Map([
      [weaveKey(W.spark), 9],
      [weaveKey(W.step), 1],
      [weaveKey(W.fireball), 5],
    ]);
    const c = counsel(
      input({ outcome: 'win', triad: full, known: [W.spark, W.step, W.fireball, W.splash], casts }),
    );
    expect(c?.trial?.moment).toBe('defense');
    expect(c?.todo).toContain('en lugar de “Paso”');
  });

  it('nunca te devuelve lo que acabas de sacar', () => {
    const takenOut = (w: Weave) => weaveKey(w) === weaveKey(W.splash);
    const c = counsel(input({ outcome: 'win', known: [W.spark, W.step, W.splash], takenOut }));
    expect(c?.kind).not.toBe('synergy');
  });

  it('una sinergia sin descubrir se insinúa sin nombrarla', () => {
    const c = counsel(
      input({ outcome: 'win', known: [W.spark, W.step, W.splash], discovered: () => false }),
    );
    expect(c?.line).toBe('“Chispa” esconde algo con “Salpicón”');
    expect(c?.why).not.toContain('Vapor');
    expect(c?.combo).toBeUndefined();
  });

  it('los campamentos: si el rival se llevó varios y tú ninguno', () => {
    const c = counsel(input({}, { campsRival: 3 }));
    expect(c?.line).toBe('Gánale los campamentos');
    expect(c?.why).toContain('%');
  });
  describe('con los datos de la partida', () => {
    const many = (pairs: [Weave, number][]) => new Map(pairs.map(([w, n]) => [w.join('>'), n]));

    it('perdiste el intercambio sin ponerte escudo: te dice cuál y cuándo', () => {
      const c = counsel(
        input(
          { known: [W.spark, W.step, W.obsidian] },
          { taken: 220, dealt: 90, byJob: { strike: 220 } },
        ),
      );
      expect(c?.line).toBe('Ponte “Obsidiana” cuando te apunten');
      expect(c?.saw).toBe('Recibiste 220 de daño e hiciste 90, sin ponerte escudo ni una vez.');
      expect(c?.todo).toContain('[[brasa-marea]]');
      expect(c?.spell).toBe(weaveKey(W.obsidian));
    });

    it('sin conocer ningún escudo, no lo pide', () => {
      const c = counsel(input({}, { taken: 220, dealt: 90 }));
      expect(c?.key ?? '').not.toMatch(/guard/);
    });

    it('te faltó daño: pocos hechizos para pegar y menos daño que el que recibiste', () => {
      const casts = many([
        [W.step, 9],
        [W.spark, 3],
      ]);
      const c = counsel(input({ casts }, { taken: 240, dealt: 80 }));
      expect(c?.line).toBe('Te faltó meter daño');
      expect(c?.saw).toBe(
        'Hiciste 80 de daño y recibiste 240. Solo 3 de tus 12 hechizos fueron para pegar.',
      );
      expect(c?.todo).toContain('“Chispa” ([[brasa]])');
    });

    it('escudos al aire: cuántos puso y cuántos no atajaron nada', () => {
      const c = counsel(
        input({ outcome: 'win' }, { taken: 40, dealt: 200, guards: 6, guardsWasted: 5 }),
      );
      expect(c?.line).toBe('Tu escudo se gasta al aire');
      expect(c?.saw).toBe('Te protegiste 6 veces y 5 no atajaron ningún golpe.');
    });

    it('defiende de más: los escudos son buena parte de lo que lanzó y no ganó el intercambio', () => {
      const casts = many([
        [W.obsidian, 6],
        [W.spark, 6],
      ]);
      const c = counsel(
        input(
          { casts, known: [W.spark, W.step, W.obsidian] },
          { taken: 150, dealt: 140, guards: 6, guardsWasted: 1 },
        ),
      );
      expect(c?.line).toBe('Defiendes mucho y pegas poco');
      expect(c?.saw).toContain('6 de tus 12 hechizos fueron escudos');
    });

    it('siempre el mismo hechizo: te dice cuál, cuántas veces y con qué intercalarlo', () => {
      const casts = many([
        [W.spark, 10],
        [W.step, 2],
        [W.fireball, 2],
      ]);
      const c = counsel(input({ outcome: 'draw', casts }, { taken: 30, dealt: 30 }));
      expect(c?.line).toBe('Siempre “Chispa”: ya te leen');
      expect(c?.saw).toBe('“Chispa” fue 10 de tus 14 hechizos.');
      expect(c?.todo).toContain('“Paso” ([[tormenta]])');
    });

    it('la misma seguidilla una y otra vez: ganando, pide innovar y propone otra', () => {
      const combo = COMBOS.find((x) => !x.team && !x.reaction);
      if (!combo) throw new Error('sin seguidillas');
      const c = counsel(
        input(
          { outcome: 'win', known: [W.spark, W.step, W.splash] },
          { combos: { [combo.id]: 5 } },
        ),
      );
      expect(c?.line).toBe('Innova tus seguidillas');
      expect(c?.saw).toBe(`5 de tus 5 seguidillas fueron “${combo.name}”.`);
      expect(c?.todo).toContain('Para variar');
      expect(c?.trial?.weave).toBe(weaveKey(W.splash));
    });

    it('la seguidilla de siempre también en las partidas anteriores, aunque hoy entrara poco', () => {
      const combo = COMBOS.find((x) => !x.team && !x.reaction);
      if (!combo) throw new Error('sin seguidillas');
      const before = { outcome: 'loss' as const, read: { ...quiet, combos: { [combo.id]: 2 } } };
      const c = counsel(
        input({ outcome: 'win', recent: [before, before] }, { combos: { [combo.id]: 1 } }),
      );
      expect(c?.saw).toContain('y en 2 de las anteriores');
    });
  });
  it('de vez en cuando enseña una seguidilla nueva, antes que lo demás, aunque hayas perdido', () => {
    const known = [W.spark, W.step, W.splash];
    const read = { taken: 200, dodgeable: 120 };
    const lesson = counsel(input({ known, teach: true, discovered: () => false }, read));
    expect(lesson?.kind).toBe('synergy');
    expect(lesson?.line).toBe('“Chispa” esconde algo con “Salpicón”');
    // Si ya la conoces, no es nueva: va lo de siempre.
    const known2 = counsel(input({ known, teach: true, discovered: () => true }, read));
    expect(known2?.kind).toBe('use');
  });
});
