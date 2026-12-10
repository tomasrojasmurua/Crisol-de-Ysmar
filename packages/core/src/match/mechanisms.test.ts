import { describe, expect, it } from 'vitest';
import type { Intent } from '../controllers/intent';
import type { ElementId } from '../elements';
import type { GameRules, MechanismSpec } from '../rules';
import { TEST_RULES } from '../testing/rules.fixture';
import type { Knowledge } from '../weaving/knowledge';
import { createMatch } from './createMatch';
import { liveRules } from './liveMap';
import type { MatchState } from './state';
import { stepMatch } from './step';

/** Una enredadera a 5 m al frente del mago 1, que se quema con Brasa. */
const VINE: MechanismSpec = {
  x: 0,
  z: 5,
  radius: 1,
  kind: 'vine',
  turnOn: ['brasa'],
  solid: 'whileOff',
};

function rulesWith(mechanisms: readonly MechanismSpec[]): GameRules {
  return { ...TEST_RULES, map: { ...TEST_RULES.map, mechanisms } };
}

/** El mago 1 al centro y un rival lejos, a un costado, para que nada lo distraiga. */
function scene(rules: GameRules, knows?: Knowledge): MatchState {
  return createMatch(
    {
      seed: 1,
      deathRule: 'out',
      wizards: [
        { team: 0, spawn: { x: 0, z: 0 }, ...(knows ? { knows } : {}) },
        { team: 1, spawn: { x: 12, z: -8 } },
      ],
    },
    rules,
  );
}

function run(state: MatchState, rules: GameRules, ticks: number, first: Intent[] = []): void {
  for (let i = 0; i < ticks; i++) {
    stepMatch(state, new Map([[1, i === 0 ? first : []]]), rules);
  }
}

const cast = (elements: readonly ElementId[], dirX = 0, dirZ = 1): Intent[] => [
  ...elements.map((element): Intent => ({ kind: 'weave', element })),
  { kind: 'cast', dirX, dirZ },
];

describe('mecanismos', () => {
  it('las partidas normales no los tienen ni cambian de forma', () => {
    const state = scene(TEST_RULES);
    expect('mechanisms' in state).toBe(false);
    expect('knows' in (state.wizards[0] ?? {})).toBe(false);
  });

  it('una enredadera corta el paso hasta que la quema una Chispa', () => {
    const rules = rulesWith([VINE]);
    const state = scene(rules);
    expect(liveRules(state, rules).map.obstacles).toHaveLength(1);
    run(state, rules, 20, cast(['brasa']));
    expect(state.mechanisms?.[0]?.on).toBe(true);
    expect(liveRules(state, rules).map.obstacles).toHaveLength(0);
  });

  it('un hechizo sin el elemento no la toca', () => {
    const rules = rulesWith([VINE]);
    const state = scene(rules);
    run(state, rules, 40, cast(['marea', 'marea']));
    expect(state.mechanisms?.[0]?.on).toBe(false);
  });

  it('lanzar junto a una semilla con Raíz la hace crecer, aunque la Savia no vuele', () => {
    const seed: MechanismSpec = {
      x: 1.2,
      z: 0,
      radius: 0.5,
      kind: 'rootBridge',
      turnOn: ['raiz'],
      solid: 'never',
    };
    const rules = rulesWith([seed]);
    const state = scene(rules);
    run(state, rules, 20, cast(['raiz']));
    expect(state.mechanisms?.[0]?.on).toBe(true);
  });

  it('un cristal cargado se apaga solo y una puerta lo sigue', () => {
    const crystal: MechanismSpec = {
      x: 1.2,
      z: 0,
      radius: 0.5,
      kind: 'crystal',
      turnOn: ['tormenta'],
      holdTicks: 30,
      solid: 'always',
    };
    const gate: MechanismSpec = {
      x: 0,
      z: -6,
      radius: 1.5,
      kind: 'gate',
      turnOn: [],
      opensWith: [0],
      solid: 'whileOff',
    };
    const rules = rulesWith([crystal, gate]);
    const state = scene(rules);
    // El Paso hacia el cristal: lo carga al chocar con él.
    run(state, rules, 6, cast(['tormenta'], 1, 0));
    expect(state.mechanisms?.map((m) => m.on)).toEqual([true, true]);
    run(state, rules, 40);
    expect(state.mechanisms?.map((m) => m.on)).toEqual([false, false]);
  });

  it('una puerta con cerrojo queda abierta', () => {
    const brazier: MechanismSpec = {
      x: 0,
      z: 5,
      radius: 0.5,
      kind: 'brazier',
      turnOn: ['brasa'],
      turnOff: ['marea'],
      solid: 'always',
    };
    const gate: MechanismSpec = {
      x: 0,
      z: -6,
      radius: 1.5,
      kind: 'gate',
      turnOn: [],
      opensWith: [0],
      latch: true,
      solid: 'whileOff',
    };
    const rules = rulesWith([brazier, gate]);
    const state = scene(rules);
    run(state, rules, 20, cast(['brasa']));
    expect(state.mechanisms?.map((m) => m.on)).toEqual([true, true]);
    // Apagar el brasero no vuelve a cerrar la puerta.
    if (state.mechanisms?.[0]) state.mechanisms[0].on = false;
    run(state, rules, 2);
    expect(state.mechanisms?.[1]?.on).toBe(true);
  });
});

describe('lo que sabe tejer', () => {
  const rules = TEST_RULES;

  it('no teje un elemento que no conoce', () => {
    const state = scene(rules, { elements: ['marea'], maxWeave: 3 });
    stepMatch(state, new Map([[1, [{ kind: 'weave', element: 'brasa' }]]]), rules);
    expect(state.wizards[0]?.weave).toEqual([]);
    stepMatch(state, new Map([[1, [{ kind: 'weave', element: 'marea' }]]]), rules);
    expect(state.wizards[0]?.weave).toEqual(['marea']);
  });

  it('no teje más largo de lo que sabe', () => {
    const state = scene(rules, { elements: ['brasa', 'raiz'], maxWeave: 2 });
    const intents: Intent[] = [
      { kind: 'weave', element: 'brasa' },
      { kind: 'weave', element: 'raiz' },
      { kind: 'weave', element: 'raiz' },
    ];
    stepMatch(state, new Map([[1, intents]]), rules);
    expect(state.wizards[0]?.weave).toEqual(['brasa', 'raiz']);
  });
});
