import { describe, expect, it } from 'vitest';
import { applyStatus } from '../combat/hit';
import { createMatch, duelSetup, type MatchSetup } from '../match/createMatch';
import { stateHash } from '../match/hash';
import { modeSetup } from '../match/modes';
import type { MatchState, Strike } from '../match/state';
import { stepMatch } from '../match/step';
import { spellOf } from '../spells/catalog';
import { TEST_RULES } from '../testing/rules.fixture';
import { BotController, type BotProfile, DEFAULT_BOT } from './bot';

const MAX_TICKS = 30 * 60 * 3;

function botDuel(seed: number, setup: MatchSetup = duelSetup(seed, TEST_RULES)): MatchState {
  const state = createMatch(setup, TEST_RULES);
  const bots = new Map(
    state.wizards.map((w) => [w.id, new BotController(seed * 31 + w.id, TEST_RULES)]),
  );
  while (state.winnerTeam === null && state.tick < MAX_TICKS * 2) {
    const intents = new Map(
      state.wizards.map((w) => [w.id, bots.get(w.id)?.intentsFor(state, w) ?? []]),
    );
    stepMatch(state, intents, TEST_RULES);
  }
  return state;
}

describe('bots y repetición', () => {
  it('la misma semilla produce exactamente la misma partida', () => {
    expect(stateHash(botDuel(7))).toBe(stateHash(botDuel(7)));
  });

  it('semillas distintas producen partidas distintas', () => {
    expect(stateHash(botDuel(7))).not.toBe(stateHash(botDuel(8)));
  });

  it('dos bots terminan un duelo en menos de tres minutos', () => {
    const state = botDuel(3);
    expect(state.winnerTeam).not.toBeNull();
  });

  it('los bots terminan una ronda de 3 contra 3 con Vidas', () => {
    const state = botDuel(5, modeSetup({ kind: 'teams', size: 3 }, 5, 'lives', TEST_RULES));
    expect(state.winnerTeam).not.toBeNull();
  });

  it('los bots terminan un todos contra todos de 6 sin Vidas', () => {
    const state = botDuel(9, modeSetup({ kind: 'ffa', players: 6 }, 9, 'out', TEST_RULES));
    expect(state.winnerTeam).not.toBeNull();
    expect(state.tick).toBeLessThanOrEqual(TEST_RULES.round.durationTicks);
  });
});

describe('IA con una cuenta pendiente', () => {
  it('en un todos contra todos de 3 fija primero al mago de su cuenta pendiente', () => {
    const state = createMatch(
      modeSetup({ kind: 'ffa', players: 3 }, 4, 'out', TEST_RULES),
      TEST_RULES,
    );
    // El 2 y el 3 tienen una cuenta pendiente; el 1 (el jugador) queda al medio.
    const bots = new Map([
      [2, new BotController(11, TEST_RULES, { ...DEFAULT_BOT, focus: 3 })],
      [3, new BotController(12, TEST_RULES, { ...DEFAULT_BOT, focus: 2 })],
    ]);
    const locks = new Map<number, number | null>();
    for (let tick = 0; tick < 30 * 5; tick++) {
      const intents = new Map(
        state.wizards.map((w) => [w.id, bots.get(w.id)?.intentsFor(state, w) ?? []]),
      );
      for (const [id, list] of intents) {
        for (const intent of list) if (intent.kind === 'lockTarget') locks.set(id, intent.targetId);
      }
      stepMatch(state, intents, TEST_RULES);
    }
    expect(locks.get(2)).toBe(3);
    expect(locks.get(3)).toBe(2);
  });
});

describe('IA: no se congela, esquiva y tiene dificultades', () => {
  const MASTER: BotProfile = {
    ...DEFAULT_BOT,
    dodgeProjectiles: 1,
    dodgeStrikes: 1,
    readWeave: 1,
    // Reacciona al instante: estas pruebas miden si esquiva, no cuánto tarda.
    dodgeDelayTicks: 0,
  };

  function duel(): MatchState {
    const state = createMatch(
      {
        seed: 1,
        deathRule: 'out',
        wizards: [
          { team: 0, spawn: { x: 0, z: 0 } },
          { team: 1, spawn: { x: 0, z: 8 } },
        ],
      },
      TEST_RULES,
    );
    return state;
  }

  it('ciego sigue moviéndose y peleando contra donde vio al rival', () => {
    const state = duel();
    const bot = new BotController(5, TEST_RULES, MASTER);
    const self = state.wizards[0];
    if (!self) throw new Error('falta el bot');
    // Lo ve una vez y después lo ciegan.
    bot.intentsFor(state, self);
    applyStatus(state, self, 'blind', 2, TEST_RULES, 300);
    let moved = 0;
    let acted = 0;
    for (let i = 0; i < 120; i++) {
      const intents = bot.intentsFor(state, self);
      for (const intent of intents) {
        if (intent.kind === 'move' && Math.hypot(intent.x, intent.z) > 0.5) moved++;
        if (intent.kind === 'weave' || intent.kind === 'cast') acted++;
      }
      stepMatch(state, new Map([[self.id, intents]]), TEST_RULES);
    }
    expect(moved).toBeGreaterThan(100);
    expect(acted).toBeGreaterThan(0);
  });

  it('ciego y sin recuerdo del rival tampoco se queda quieto', () => {
    const state = duel();
    const bot = new BotController(5, TEST_RULES, MASTER);
    const self = state.wizards[0];
    if (!self) throw new Error('falta el bot');
    applyStatus(state, self, 'blind', 2, TEST_RULES, 300);
    const [move] = bot.intentsFor(state, self);
    expect(move?.kind).toBe('move');
    if (move?.kind === 'move') expect(Math.hypot(move.x, move.z)).toBeGreaterThan(0.5);
  });

  /** Cuántos pasos de 30 pasa dentro del aviso de un meteoro que cae junto a él. */
  function stepsInsideStrike(profile: BotProfile, seed: number): number {
    const state = duel();
    const bot = new BotController(seed, TEST_RULES, profile);
    const self = state.wizards[0];
    if (!self) throw new Error('falta el bot');
    // El aviso queda corrido hacia un lado: hay una salida corta y una larga.
    const center = { x: self.pos.x - 1.5, z: self.pos.z };
    const radius = 3;
    state.spells.push({
      kind: 'strike',
      id: 999,
      ownerId: 2,
      team: 1,
      pos: center,
      radius,
      line: null,
      delayTicks: 600,
      ticksLeft: 600,
      effect: 'scorch',
      payload: {
        form: 'projectile',
        weave: ['brasa', 'brasa', 'brasa'],
        damage: 0,
        statuses: [],
        spell: 'meteor',
        blastRadius: 0,
        pierce: false,
      },
    } as Strike);
    let inside = 0;
    for (let i = 0; i < 30; i++) {
      stepMatch(state, new Map([[self.id, bot.intentsFor(state, self)]]), TEST_RULES);
      if (Math.hypot(self.pos.x - center.x, self.pos.z - center.z) < radius) inside++;
    }
    return inside;
  }

  it('sale del aviso de un meteoro que le va a caer encima', () => {
    const careless: BotProfile = { ...MASTER, dodgeStrikes: 0 };
    let dodging = 0;
    let staying = 0;
    for (let seed = 1; seed <= 8; seed++) {
      dodging += stepsInsideStrike(MASTER, seed);
      staying += stepsInsideStrike(careless, seed);
    }
    expect(dodging).toBeLessThan(staying * 0.6);
  });
});

describe('bot con libro de hechizos', () => {
  it('solo teje los hechizos de su libro', () => {
    const book = ['claw', 'drain', 'blinding', 'spores', 'step'] as const;
    const state = createMatch(duelSetup(3, TEST_RULES), TEST_RULES);
    const bots = new Map(
      state.wizards.map((w) => [
        w.id,
        new BotController(90 + w.id, TEST_RULES, { ...DEFAULT_BOT, spellbook: book }),
      ]),
    );
    const cast = new Set<string>();
    while (state.winnerTeam === null && state.tick < MAX_TICKS) {
      const intents = new Map(
        state.wizards.map((w) => [w.id, bots.get(w.id)?.intentsFor(state, w) ?? []]),
      );
      stepMatch(state, intents, TEST_RULES);
      for (const e of state.events) if (e.type === 'cast') cast.add(spellOf(e.weave) ?? '?');
    }
    expect(cast.size).toBeGreaterThan(2);
    for (const spell of cast) expect(book as readonly string[]).toContain(spell);
  });
});

describe('bots de la Historia', () => {
  it('un aprendiz que solo sabe Marea y Raíz, de a dos, teje solo eso y sigue peleando', () => {
    const knows = { elements: ['marea', 'raiz'] as const, maxWeave: 2 };
    const base = duelSetup(5, TEST_RULES);
    const setup: MatchSetup = {
      ...base,
      wizards: base.wizards.map((w, i) => (i === 0 ? { ...w, knows } : w)),
    };
    const state = createMatch(setup, TEST_RULES);
    const bots = new Map(
      state.wizards.map((w) => [w.id, new BotController(40 + w.id, TEST_RULES)]),
    );
    const woven: string[][] = [];
    for (let t = 0; t < 30 * 40 && state.winnerTeam === null; t++) {
      const intents = new Map(
        state.wizards.map((w) => [w.id, bots.get(w.id)?.intentsFor(state, w) ?? []]),
      );
      stepMatch(state, intents, TEST_RULES);
      for (const e of state.events) {
        if (e.type === 'cast' && e.wizardId === 1) woven.push([...e.weave]);
      }
    }
    expect(woven.length).toBeGreaterThan(3);
    for (const weave of woven) {
      expect(weave.length).toBeLessThanOrEqual(2);
      expect(weave.every((e) => e === 'marea' || e === 'raiz')).toBe(true);
    }
  });
  describe('estilos y variedad', () => {
    it('con curiosidad, el que prueba antes de elegir lanza más hechizos distintos', () => {
      const thinker: BotProfile = { ...DEFAULT_BOT, lookahead: 3, explore: 1, improvise: 0 };
      const distinct = (profile: BotProfile): number => {
        const spells = new Set<string>();
        for (const seed of [11, 12, 13]) {
          const state = createMatch(duelSetup(seed, TEST_RULES), TEST_RULES);
          const bots = new Map(
            state.wizards.map((w) => [
              w.id,
              new BotController(seed * 31 + w.id, TEST_RULES, profile),
            ]),
          );
          while (state.winnerTeam === null && state.tick < MAX_TICKS) {
            const intents = new Map(
              state.wizards.map((w) => [w.id, bots.get(w.id)?.intentsFor(state, w) ?? []]),
            );
            stepMatch(state, intents, TEST_RULES);
            for (const e of state.events) if (e.type === 'release') spells.add(e.spell);
          }
        }
        return spells.size;
      };
      expect(distinct({ ...thinker, curiosity: 40 })).toBeGreaterThan(distinct(thinker));
    });

    it('con varias pruebas por opción juega igual de determinista y termina el duelo', () => {
      const thinker: BotProfile = { ...DEFAULT_BOT, lookahead: 3, samples: 2 };
      const play = (): string => {
        const state = createMatch(duelSetup(21, TEST_RULES), TEST_RULES);
        const bots = new Map(
          state.wizards.map((w) => [w.id, new BotController(21 * 31 + w.id, TEST_RULES, thinker)]),
        );
        while (state.winnerTeam === null && state.tick < MAX_TICKS) {
          const intents = new Map(
            state.wizards.map((w) => [w.id, bots.get(w.id)?.intentsFor(state, w) ?? []]),
          );
          stepMatch(state, intents, TEST_RULES);
        }
        expect(state.winnerTeam).not.toBeNull();
        return stateHash(state);
      };
      expect(play()).toBe(play());
    });

    const FIRE = { name: 'Fuego', likes: { fireball: 50, spark: 50 } };
    const DARK = { name: 'Sombra', likes: { veil: 50 } };
    const styled: BotProfile = { ...DEFAULT_BOT, styles: [FIRE, DARK] };

    it('elige un estilo por partida según su semilla, siempre el mismo con la misma', () => {
      const names = Array.from({ length: 12 }, (_, i) => new BotController(i, TEST_RULES, styled));
      expect(new Set(names.map((b) => b.style?.name)).size).toBe(2);
      expect(new BotController(5, TEST_RULES, styled).style).toEqual(
        new BotController(5, TEST_RULES, styled).style,
      );
    });

    it('sin estilos, o con un set cerrado, juega sin estilo', () => {
      expect(new BotController(1, TEST_RULES).style).toBeNull();
      const book: BotProfile = { ...styled, spellbook: ['spark'] };
      expect(new BotController(1, TEST_RULES, book).style).toBeNull();
    });

    it('el estilo inclina lo que lanza', () => {
      // Suma varios duelos: en uno solo, el azar de la partida pesa más que el estilo.
      const casts = (profile: BotProfile): number => {
        let fire = 0;
        for (const seed of [4, 5, 6]) {
          const state = createMatch(duelSetup(seed, TEST_RULES), TEST_RULES);
          const bots = new Map(
            state.wizards.map((w) => [
              w.id,
              new BotController(seed * 31 + w.id, TEST_RULES, profile),
            ]),
          );
          while (state.winnerTeam === null && state.tick < MAX_TICKS) {
            const intents = new Map(
              state.wizards.map((w) => [w.id, bots.get(w.id)?.intentsFor(state, w) ?? []]),
            );
            stepMatch(state, intents, TEST_RULES);
            for (const e of state.events) {
              if (e.type === 'release' && (e.spell === 'fireball' || e.spell === 'spark')) fire++;
            }
          }
        }
        return fire;
      };
      const plain = casts({ ...DEFAULT_BOT, improvise: 0 });
      const fiery = casts({ ...DEFAULT_BOT, improvise: 0, styles: [FIRE] });
      expect(fiery).toBeGreaterThan(plain);
    });
  });
});
