import { DUEL_RULES, schoolSpellbook } from '@crisol/content';
import {
  type Controller,
  type ElementId,
  type Intent,
  type MatchState,
  SPELL_IDS,
  SPELL_WEAVES,
  type SpellId,
  type Vec2,
  weaveKey,
} from '@crisol/core';
import { describe, expect, it } from 'vitest';
import { nextLockTarget } from '../input/lockTargets';
import { ComboDetector } from './ComboDetector';
import { DUMMY_ID, SECOND_DUMMY_ID, TrainingMatch } from './TrainingMatch';
import {
  type HudPart,
  STUCK_TICKS,
  Tutorial,
  type TutorialChapter,
  tutorialChapters,
} from './Tutorial';

/** Un dedo de mentira: en cada paso hace lo que diga el guion para ese momento. */
class Script implements Controller {
  tick = 0;
  constructor(private readonly plan: (tick: number, state: MatchState) => Intent[]) {}
  intentsFor(state: Readonly<MatchState>): readonly Intent[] {
    return this.plan(this.tick++, state as MatchState);
  }
}

/** El linaje de casi todas las pruebas: Marea (Salpicón, Géiser, Rayo en cadena, Era de hielo). */
const MAREA = tutorialChapters('marea');

const chapterIndex = (id: string, chapters: readonly TutorialChapter[] = MAREA): number =>
  chapters.findIndex((c) => c.id === id);

function me(state: MatchState) {
  const found = state.wizards.find((w) => w.id === 1);
  if (!found) throw new Error('falta tu mago');
  return found;
}

function dummy(state: MatchState) {
  const found = state.wizards.find((w) => w.id === DUMMY_ID);
  if (!found) throw new Error('falta el muñeco');
  return found;
}

function toward(from: Vec2, to: Vec2): Vec2 {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const length = Math.hypot(dx, dz) || 1;
  return { x: dx / length, z: dz / length };
}

function castAt(state: MatchState, spell: SpellId, at: Vec2 = dummy(state).pos): Intent[] {
  const dir = toward(me(state).pos, at);
  return [
    ...SPELL_WEAVES[spell].map((element: ElementId): Intent => ({ kind: 'weave', element })),
    { kind: 'cast', dirX: dir.x, dirZ: dir.z },
  ];
}

/** Camina hacia el muñeco hasta quedar a unos metros (5 si no se dice). */
function approach(state: MatchState, meters = 5): Intent[] {
  const dir = toward(me(state).pos, dummy(state).pos);
  const d = Math.hypot(dummy(state).pos.x - me(state).pos.x, dummy(state).pos.z - me(state).pos.z);
  return d > meters ? [{ kind: 'move', x: dir.x, z: dir.z }] : [];
}

/**
 * Juega el tutorial con un guion hasta `maxTicks`; en los pasos de leer, aprieta Siguiente.
 * Devuelve los títulos de los pasos que se completaron, en orden.
 */
function play(
  plan: (tick: number, state: MatchState) => Intent[],
  chapter: string,
  maxTicks: number,
  startStep = 0,
  chapters: readonly TutorialChapter[] = MAREA,
  /** Tu Afinidad: la de tu linaje, como al crear el hechicero. */
  affinity: ElementId | null = null,
): { tutorial: Tutorial; reached: string[]; match: TrainingMatch; withSecond: Set<string> } {
  const match = new TrainingMatch(DUEL_RULES, new Script(plan), affinity);
  match.restless = false;
  const tutorial = new Tutorial(
    match.playerId,
    DUMMY_ID,
    chapters,
    chapterIndex(chapter, chapters),
    true,
    startStep,
  );
  const follow = (): void => {
    match.setDummy(tutorial.dummy);
    match.setSecondDummy(tutorial.secondDummy);
  };
  follow();
  const reached: string[] = [];
  /** Los pasos en que el segundo muñeco estuvo en la arena. */
  const withSecond = new Set<string>();
  for (let i = 0; i < maxTicks && !tutorial.done; i++) {
    if (match.secondDummy) withSecond.add(tutorial.step?.title ?? '');
    if (tutorial.step?.goal.kind === 'read') {
      reached.push(tutorial.step.title);
      tutorial.next();
      follow();
      continue;
    }
    const title = tutorial.step?.title ?? '';
    const events = match.step();
    if (tutorial.onStep(events, match.state, match.lastIntents)) {
      reached.push(title);
      follow();
    }
  }
  return { tutorial, reached, match, withSecond };
}

/** Un guion que lanza estos hechizos al muñeco en esos pasos y, entre medio, se le acerca. */
const castsAt =
  (casts: ReadonlyMap<number, SpellId>) =>
  (tick: number, state: MatchState): Intent[] => {
    const spell = casts.get(tick);
    return spell ? castAt(state, spell) : approach(state);
  };

describe('Tutorial por linaje', () => {
  it('recorre lo básico y el linaje, del objetivo al examen; Más técnicas va aparte', () => {
    expect(MAREA.map((c) => c.id)).toEqual([
      'bienvenida',
      'moverse',
      'camara',
      'elemento',
      'tejer',
      'triada',
      'esquivar',
      'apuntar',
      'combos',
      'examen',
      'rivales',
      'defensa',
      'reacciones',
    ]);
    expect(MAREA.filter((c) => c.extra).map((c) => c.id)).toEqual([
      'rivales',
      'defensa',
      'reacciones',
    ]);
  });

  it('cada linaje enseña sus 4 hechizos y Paso, y ningún otro', () => {
    for (const element of ['brasa', 'tormenta', 'marea', 'raiz', 'umbra'] as const) {
      const chapters = tutorialChapters(element);
      const taught = new Set(
        chapters
          .filter((c) => !c.extra)
          .flatMap((c) => c.steps)
          .flatMap((s) => (s.spell ? [s.spell] : [])),
      );
      // Su set y Paso, más el básico de su elemento, que abre el capítulo «Tu elemento».
      const school = schoolSpellbook(element);
      const basic = SPELL_IDS.find((id) => weaveKey(SPELL_WEAVES[id]) === element);
      for (const spell of taught) expect([...school, basic]).toContain(spell);
      for (const spell of school) expect(taught.has(spell)).toBe(true);
    }
  });

  it('la barra de botones se abre de a poco y al final se ve entera', () => {
    const tutorial = new Tutorial(1, DUMMY_ID, MAREA);
    const at = (id: string): ReadonlySet<HudPart> | null => {
      while (tutorial.chapter && tutorial.chapter.id !== id) tutorial.skipChapter();
      return tutorial.hud;
    };
    expect([...(at('moverse') ?? [])]).toEqual([]);
    expect([...(at('elemento') ?? [])].sort()).toEqual(['cast', 'marea'].sort());
    // Géiser trae Brasa y Pararrayos trae Tormenta y Raíz: al terminar Tejer ya están. El
    // botón de duelo es de Más técnicas (varios rivales): en el recorrido no aparece.
    expect([...(at('triada') ?? [])].sort()).toEqual(
      // Ahogo, el Gran hechizo de Marea, trae Umbra.
      ['brasa', 'cast', 'marea', 'raiz', 'tormenta', 'umbra', 'undo'].sort(),
    );
    expect(at('examen')?.has('raiz')).toBe(true);
    expect(at('examen')?.has('umbra')).toBe(true);
    while (!tutorial.done) tutorial.skipChapter();
    expect(tutorial.hud).toBeNull();
  });

  it('el elemento nuevo brilla en el paso que lo trae', () => {
    const tejer = MAREA[chapterIndex('tejer')];
    const rod = tejer?.steps.find((s) => s.spell === 'lightningRod');
    expect(rod?.reveal).toEqual(['tormenta', 'raiz']);
    expect(rod?.glow).toBe('tormenta');
    expect(rod?.text).toContain('{tormenta}');
  });

  it('la cámara: mirar llega del celular y el duelo se ve en la partida', () => {
    const { tutorial, reached } = play(
      (tick) => (tick === 3 ? [{ kind: 'lockTarget', targetId: DUMMY_ID }] : []),
      'camara',
      1,
    );
    expect(tutorial.step?.title).toBe('Mirar');
    expect(tutorial.signal('look')).toBe(true);
    expect(reached).toEqual([]);
    expect(tutorial.step?.title).toBe('Fijar');
  });

  it('varios rivales: fijar, saltar al segundo muñeco (que después se va) y soltar', () => {
    const { tutorial, reached, match, withSecond } = play(
      (tick, state) => {
        // El botón de duelo, como en el celular: solo fija lo que está a tiro. El muñeco se
        // acerca solo; el segundo aparece a su lado.
        const duelButton = (): Intent[] => {
          const next = nextLockTarget(
            state,
            me(state),
            DUEL_RULES,
            { x: 0, z: 1 },
            me(state).lockTarget,
          );
          return next === null ? [] : [{ kind: 'lockTarget', targetId: next }];
        };
        if (tick === 150 || tick === 160) return duelButton();
        // Girar la cámara a mano manda soltar el duelo.
        if (tick === 170) return [{ kind: 'lockTarget', targetId: null }];
        return [];
      },
      'rivales',
      200,
    );
    expect(reached).toEqual(['Fijar', 'Saltar entre rivales', 'Soltar']);
    expect([...withSecond]).toEqual(['Saltar entre rivales', 'Soltar']);
    expect(tutorial.done).toBe(true);
    // Terminada la sección, el segundo muñeco se va.
    expect(match.secondDummy).toBe(false);
  });

  it('el segundo muñeco no está fuera de esa sección: no se ve ni se puede fijar', () => {
    const match = new TrainingMatch(DUEL_RULES, new Script(() => []), null);
    expect(match.secondDummy).toBe(false);
    expect(match.isHidden(SECOND_DUMMY_ID)).toBe(true);
    match.setSecondDummy(true);
    expect(match.isHidden(SECOND_DUMMY_ID)).toBe(false);
    const second = match.state.wizards.find((w) => w.id === SECOND_DUMMY_ID);
    const near = Math.hypot(
      (second?.pos.x ?? 99) - dummy(match.state).pos.x,
      (second?.pos.z ?? 99) - dummy(match.state).pos.z,
    );
    expect(near).toBeLessThan(6);
    match.setSecondDummy(false);
    match.step();
    expect(second?.hp).toBe(0);
    expect(match.isHidden(SECOND_DUMMY_ID)).toBe(true);
  });

  it('tu elemento: el básico, deshacer y el descanso', () => {
    // El Salpicón llega a 3,2 m: hay que acercarse antes de lanzarlo.
    const { tutorial, reached } = play(
      (tick, state) => {
        if (tick === 170) return castAt(state, 'splash');
        if (tick === 290) return [{ kind: 'weave', element: 'marea' }];
        if (tick === 295) return [{ kind: 'cancelWeave' }];
        return tick < 170 ? approach(state, 2.5) : [];
      },
      'elemento',
      400,
    );
    expect(reached).toEqual(['{marea}', 'Deshacer', 'El descanso']);
    expect(tutorial.finished).toEqual(['elemento']);
  });

  it('un hechizo que no alcanza al muñeco no cuenta y avisa que no le diste', () => {
    // Desde donde empiezas, el Salpicón no llega al muñeco.
    const { tutorial, reached } = play(
      (tick, state) => (tick === 5 ? castAt(state, 'splash') : []),
      'elemento',
      150,
    );
    expect(reached).toEqual([]);
    expect(tutorial.step?.title).toBe('{marea}');
    expect(tutorial.progress).toBe('Fallaste, acércate');
  });

  it('quien se traba recibe una pista y ve brillar el botón que toca', () => {
    const { tutorial } = play(() => [], 'elemento', STUCK_TICKS - 1);
    expect(tutorial.stuck).toBe(false);
    expect(tutorial.hint).toBe('');
    const later = play(() => [], 'elemento', STUCK_TICKS + 1);
    expect(later.tutorial.stuck).toBe(true);
    expect(later.tutorial.hint).toContain('termina con ✦');
    expect(later.tutorial.glow).toBe('marea');
  });

  it('un paso que no nombra botón hace brillar el primero de la receta al trabarse', () => {
    // Era de hielo no estrena botón: sin trabarse no brilla nada; trabado, Marea.
    const ice = MAREA[chapterIndex('tejer')]?.steps.findIndex((s) => s.spell === 'iceAge') ?? -1;
    const fresh = play(() => [], 'tejer', 10, ice);
    expect(fresh.tutorial.step?.title).toBe('Gran hechizo: Era de hielo');
    expect(fresh.tutorial.glow).toBeNull();
    const { tutorial } = play(() => [], 'tejer', STUCK_TICKS + 1, ice);
    expect(tutorial.glow).toBe('marea');
  });

  it('lanzar otro hechizo avisa cuál salió', () => {
    const { tutorial } = play(
      (tick, state) => (tick === 5 ? castAt(state, 'obsidian') : []),
      'tejer',
      40,
      1,
    );
    expect(tutorial.step?.title).toBe('Géiser');
    expect(tutorial.progress).toBe('Ese fue Obsidiana');
  });

  it('la Zarpa de Umbra cuenta solo si alcanza al muñeco', () => {
    const umbra = tutorialChapters('umbra');
    const far = play(
      (tick, state) => (tick === 5 ? castAt(state, 'claw') : []),
      'elemento',
      150,
      0,
      umbra,
    );
    expect(far.reached).toEqual([]);
    const near = play(
      (tick, state) =>
        tick === 170 ? castAt(state, 'claw') : tick < 170 ? approach(state, 3) : [],
      'elemento',
      200,
      0,
      umbra,
    );
    expect(near.reached).toEqual(['{umbra}']);
  });

  it('tejer pide los hechizos justos del linaje: el orden importa', () => {
    // Brasa → Marea (Obsidiana) es otro tejido: no cuenta. Entre uno y otro, los elementos
    // descansan (3 s).
    const casts = new Map<number, SpellId>([
      [5, 'obsidian'],
      [170, 'geyser'],
      [275, 'lightningRod'],
    ]);
    const plan = (tick: number, state: MatchState): Intent[] => {
      const spell = casts.get(tick);
      return spell ? castAt(state, spell) : approach(state, 3);
    };
    expect(play(plan, 'tejer', 60).tutorial.step?.title).toBe('Géiser');
    const { tutorial, reached } = play(plan, 'tejer', 400);
    expect(reached).toEqual(['Combinar elementos', 'Géiser', 'Pararrayos']);
    // El Gran hechizo cierra el mismo capítulo.
    expect(tutorial.step?.title).toBe('Gran hechizo: Era de hielo');
  });

  it('apuntar: arrastrar ✦ y dejar el hechizo de suelo de tu linaje', () => {
    const { tutorial, reached } = play(
      (tick, state) => {
        if (tick === 5) return castAt(state, 'splash');
        if (tick === 10) return [{ kind: 'cast', dirX: 1, dirZ: 0 }];
        // Después de que Marea descansa del Salpicón.
        if (tick === 110) {
          return [
            { kind: 'weave', element: 'tormenta' },
            { kind: 'weave', element: 'marea' },
          ];
        }
        if (tick > 110 && me(state).weave.length === 2) {
          return [{ kind: 'cast', dirX: 0, dirZ: 1, reach: 0.5 }];
        }
        return [];
      },
      'apuntar',
      300,
    );
    expect(reached).toEqual(['Elegir la dirección', 'Hechizos de suelo']);
    expect(tutorial.done).toBe(true);
  });

  it('esquivar: el muñeco ataca y las Chispas esquivadas se cuentan', () => {
    const { reached } = play(
      (_tick, state) => {
        // Esquiva de verdad: con una Chispa en el aire, corre de lado respecto de su vuelo.
        const spark = state.spells.find((s) => s.kind === 'projectile' && s.ownerId === DUMMY_ID);
        if (spark?.kind !== 'projectile') return [{ kind: 'move', x: 0, z: 0 }];
        const v = Math.hypot(spark.velocity.x, spark.velocity.z) || 1;
        return [{ kind: 'move', x: -spark.velocity.z / v, z: spark.velocity.x / v }];
      },
      'esquivar',
      1500,
    );
    expect(reached).toEqual(['Leer al rival', 'Paso']);
  });

  it('esquivar caminando: con reflejos de persona alcanza al ver la Brasa', () => {
    // Una persona reacciona medio segundo después de ver la Brasa sobre el muñeco y
    // camina de lado un rato; no mira la Chispa en vuelo.
    const REACTION = 15;
    let seenAt = -1;
    let side = 1;
    const { reached } = play(
      (tick, state) => {
        const weaving = dummy(state).weave.length > 0;
        if (weaving && seenAt < 0) {
          seenAt = tick;
          side = -side;
        }
        if (seenAt < 0 || tick < seenAt + REACTION) return [{ kind: 'move', x: 0, z: 0 }];
        if (tick > seenAt + REACTION + 30) {
          seenAt = -1;
          return [{ kind: 'move', x: 0, z: 0 }];
        }
        const dir = toward(me(state).pos, dummy(state).pos);
        return [{ kind: 'move', x: -dir.z * side, z: dir.x * side }];
      },
      'esquivar',
      1500,
    );
    expect(reached).toEqual(['Leer al rival', 'Paso']);
  });

  it('Más técnicas: un Salpicón hacia la Chispa que viene cuenta como choque de tejidos', () => {
    const finger = new Script((_tick, state) => {
      // Espera la Chispa del muñeco y le suelta un Salpicón hacia donde va a estar.
      const spark = state.spells.find((s) => s.kind === 'projectile' && s.ownerId === DUMMY_ID);
      if (spark?.kind !== 'projectile' || me(state).weave.length > 0 || me(state).channel)
        return [];
      const d = Math.hypot(spark.pos.x - me(state).pos.x, spark.pos.z - me(state).pos.z);
      if (d > 7) return [];
      const ahead = {
        x: spark.pos.x + spark.velocity.x * 0.15,
        z: spark.pos.z + spark.velocity.z * 0.15,
      };
      return castAt(state, 'splash', ahead);
    });
    const match = new TrainingMatch(DUEL_RULES, finger, null);
    match.restless = false;
    const tutorial = new Tutorial(match.playerId, DUMMY_ID, MAREA, chapterIndex('defensa'), true);
    expect(tutorial.step?.title).toBe('Choque de tejidos');
    match.setDummy(tutorial.dummy);
    expect(tutorial.dummy).toBe('sparks');
    let clashed = false;
    for (let i = 0; i < 600 && !clashed; i++) {
      clashed = tutorial.onStep(match.step(), match.state, match.lastIntents);
    }
    expect(clashed).toBe(true);
    expect(tutorial.step?.title).toBe('Lo que cae del cielo');
    expect(tutorial.dummy).toBe('meteor');
  });

  it('Más técnicas: las reacciones Brasa maldita y Quiebre', () => {
    const { reached, tutorial } = play(
      castsAt(
        new Map<number, SpellId>([
          [170, 'spark'],
          [195, 'claw'],
          [290, 'iceAge'],
          // El Rayo, recién cuando el hielo ya cayó y lo congeló.
          [325, 'chainLightning'],
        ]),
      ),
      'reacciones',
      600,
    );
    expect(reached).toEqual(['Estados', 'Brasa maldita', 'Quiebre']);
    expect(tutorial.done).toBe(true);
  });

  /**
   * El combo de cada linaje, como lo haría el jugador: primer paso y el segundo apenas
   * descansa el elemento que comparten (3 s, o 2,25 s el de tu Afinidad).
   */
  const SCHOOL_COMBOS: readonly [ElementId, SpellId, SpellId, number][] = [
    ['brasa', 'fireRain', 'fireball', 140],
    ['tormenta', 'lightningRod', 'tempest', 95],
    ['marea', 'lightningRod', 'iceAge', 35],
    ['raiz', 'mossGuardian', 'vine', 95],
    ['umbra', 'blinding', 'drain', 70],
  ];

  it.each(SCHOOL_COMBOS)('el capítulo de combos de %s se completa', (school, a, b, gap) => {
    const chapters = tutorialChapters(school);
    const { reached, tutorial } = play(
      castsAt(
        new Map<number, SpellId>([
          [170, a],
          [170 + gap, b],
        ]),
      ),
      'combos',
      600,
      0,
      chapters,
      school,
    );
    expect(reached).toHaveLength(3);
    expect(tutorial.finished).toEqual(['combos']);
  });

  /**
   * El Drenaje alcanza 7 m y la Ceguera 12: quien lanza el combo de Umbra desde lejos ve que la
   * Ceguera pega y el Drenaje no. El tutorial le avisa que se acerque, y de cerca sale.
   */
  it.each([
    [6, 3, ''],
    [10, 1, 'Muy lejos: acércate al muñeco'],
  ])('el combo de Umbra desde %i m', (meters, steps, notice) => {
    const tap = (state: MatchState, spell: SpellId): Intent[] => [
      ...castAt(state, spell).slice(0, -1),
      { kind: 'cast', dirX: 0, dirZ: 0 },
    ];
    // Camina hasta quedar a esa distancia y se queda quieto, como un jugador.
    const plan = (tick: number, state: MatchState): Intent[] => {
      if (tick === 170) return tap(state, 'blinding');
      if (tick === 240) return tap(state, 'drain');
      const walk = approach(state, meters);
      return walk.length > 0 ? walk : [{ kind: 'move', x: 0, z: 0 }];
    };
    const { reached, tutorial } = play(plan, 'combos', 260, 0, tutorialChapters('umbra'), 'umbra');
    expect(reached).toHaveLength(steps);
    expect(tutorial.progress).toBe(notice);
  });

  it('la guía pulsa, en orden, el botón que toca: en el combo, el hechizo que sigue', () => {
    const chapters = tutorialChapters('umbra');
    const match = new TrainingMatch(DUEL_RULES, new Script(() => []), 'umbra');
    const tutorial = new Tutorial(
      match.playerId,
      DUMMY_ID,
      chapters,
      chapterIndex('combos', chapters),
      true,
      1,
    );
    expect(tutorial.step?.title).toBe('Hilo a ciegas');
    // Ceguera: Umbra, Marea y ✦; si tejiste otra cosa, la flecha para deshacer.
    expect(tutorial.press([])).toBe('umbra');
    expect(tutorial.press(['umbra'])).toBe('marea');
    expect(tutorial.press(['umbra', 'marea'])).toBe('cast');
    expect(tutorial.press(['brasa'])).toBe('undo');
    expect(tutorial.press(['umbra', 'marea'], true)).toBeNull();
    // Salió la Ceguera: ahora el Drenaje, Umbra y después Brasa.
    tutorial.onStep(
      [{ type: 'release', wizardId: match.playerId, form: 'projectile', spell: 'blinding' }],
      match.state,
    );
    expect(tutorial.press([])).toBe('umbra');
    expect(tutorial.press(['umbra'])).toBe('brasa');
    // Umbra todavía descansa: la guía dice que hay que esperarla y lanzar apenas vuelva.
    match.player.fatigue.umbra = 60;
    tutorial.onStep([], match.state);
    expect(tutorial.progress).toBe('Umbra descansa: lanza apenas vuelva');
    match.player.fatigue.umbra = 0;
    // Lanzar otro hechizo corta la cadena: vuelve a pedir la Ceguera.
    tutorial.onStep(
      [{ type: 'release', wizardId: match.playerId, form: 'projectile', spell: 'spark' }],
      match.state,
    );
    expect(tutorial.press(['umbra'])).toBe('marea');
  });

  /**
   * En una partida de verdad (con descanso y sin Afinidad de Umbra): Umbra vuelve a los 3 s y la
   * Ceguera dura 4, así que queda 1 s para tejer el Drenaje. Con 0,8 s de reacción, sale.
   */
  it('Hilo a ciegas sale sin Afinidad, esperando que Umbra descanse', () => {
    let drainSent = false;
    const match = new TrainingMatch(
      DUEL_RULES,
      new Script((tick, state) => {
        if (tick === 150) return castAt(state, 'blinding');
        // Umbra vuelve 3 s después de tejer la Ceguera; 0,8 s más para ver que volvió y tocar
        // Umbra, Brasa y ✦.
        if (!drainSent && me(state).fatigue.umbra <= 0 && tick >= 150 + 90 + 24) {
          drainSent = true;
          return castAt(state, 'drain');
        }
        const walk = approach(state);
        return walk.length > 0 ? walk : [{ kind: 'move', x: 0, z: 0 }];
      }),
      null,
    );
    match.restless = false;
    const detector = new ComboDetector(match.playerId);
    let found = false;
    for (let t = 0; t < 400 && !found; t++) {
      found = detector
        .onStep(match.step(), match.state)
        .some((hit) => hit.combo.id === 'hilo-a-ciegas');
    }
    expect(drainSent).toBe(true);
    expect(found).toBe(true);
  });

  it('el examen lleva a una partida de verdad: su paso cierra el tutorial', () => {
    const tutorial = new Tutorial(1, DUMMY_ID, MAREA, chapterIndex('examen'));
    expect(tutorial.step?.exam).toBe(true);
    expect(tutorial.step?.text).toContain('Aprendiz del Linaje de');
    tutorial.next();
    expect(tutorial.finished).toEqual(['examen']);
    expect(tutorial.done).toBe(true);
  });

  it('el Aprendiz del examen teje solo los hechizos de su linaje', () => {
    const match = new TrainingMatch(DUEL_RULES, new Script(() => []), null);
    match.restless = false;
    match.examSpellbook = schoolSpellbook('raiz');
    match.setDummy('bot');
    const released = new Set<SpellId>();
    for (let i = 0; i < 900; i++) {
      for (const e of match.step()) {
        if (e.type === 'release' && e.wizardId === DUMMY_ID) released.add(e.spell);
      }
    }
    expect(released.size).toBeGreaterThan(0);
    for (const spell of released) expect(schoolSpellbook('raiz')).toContain(spell);
  });

  it('saltar un capítulo no lo cuenta como hecho', () => {
    const tutorial = new Tutorial(1, DUMMY_ID, MAREA, 0);
    tutorial.skipChapter();
    expect(tutorial.chapter?.id).toBe('moverse');
    expect(tutorial.finished).toEqual([]);
  });

  it('el tutorial entero pasa por los capítulos del recorrido y termina en el examen', () => {
    const tutorial = new Tutorial(1, DUMMY_ID, MAREA, 0);
    const seen: string[] = [];
    while (!tutorial.done) {
      const id = tutorial.chapter?.id;
      if (id && !seen.includes(id)) seen.push(id);
      tutorial.skipChapter();
    }
    expect(seen).toEqual(MAREA.filter((c) => !c.extra).map((c) => c.id));
    expect(tutorial.mainCount).toBe(10);
  });

  it('el maestro te recibe, abre cada lección y la cierra con una frase suya', () => {
    const [welcome] = MAREA;
    expect(welcome?.steps.every((s) => s.scene && s.goal.kind === 'read')).toBe(true);
    expect(welcome?.steps.at(-1)?.text).toContain('Gana 2 rondas');
    const moverse = MAREA[chapterIndex('moverse')];
    expect(moverse?.steps[0]?.say).toBeTruthy();
    expect(moverse?.close).toBeTruthy();
    const { tutorial } = play((_, state) => approach(state, 1), 'moverse', 200);
    expect(tutorial.finished).toEqual(['moverse']);
    expect(tutorial.takeSpeech()).toBe(moverse?.close);
    // Se entrega una sola vez.
    expect(tutorial.takeSpeech()).toBeNull();
  });

  it('tu tríada: aparece en su capítulo y pide lanzar leyendo la receta bajo tu vida', () => {
    const chapters = tutorialChapters('marea', 'geyser');
    const triad = chapters[chapterIndex('triada', chapters)];
    const cast = triad?.steps[1];
    expect(cast?.triad).toBe(true);
    // La receta no va en la guía: se lee en la tríada.
    expect(cast?.spell).toBeUndefined();
    expect(cast?.goal).toEqual({ kind: 'release', spell: 'geyser', land: true });
    const tutorial = new Tutorial(1, DUMMY_ID, chapters);
    expect(tutorial.showsTriad).toBe(false);
    while (tutorial.chapter?.id !== 'triada') tutorial.skipChapter();
    expect(tutorial.showsTriad).toBe(true);
    // Sin hechizo en la tríada, solo se presenta.
    const empty = tutorialChapters('marea');
    expect(empty[chapterIndex('triada', empty)]?.steps).toHaveLength(1);
  });

  it('una mano muestra los gestos que no son tocar un botón', () => {
    const tutorial = new Tutorial(1, DUMMY_ID, MAREA, chapterIndex('moverse'));
    expect(tutorial.gesture).toBe('move');
    tutorial.skipChapter();
    expect(tutorial.gesture).toBe('look');
  });
});
