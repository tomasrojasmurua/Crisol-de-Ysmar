import { BOT_LEVEL_NAMES, BOT_PROFILES, rulesForMode } from '@crisol/content';
import {
  BOT_LEVELS,
  BotController,
  type BotLevel,
  type BotProfile,
  createMatch,
  duelSetup,
  type MatchState,
  stepMatch,
  TICK_RATE,
} from '@crisol/core';

/**
 * La escalera de dificultades: cuánto le gana cada nivel de la IA al de abajo. La meta es que
 * cada escalón se note sin ser un muro: el de arriba gana cerca de 3 de cada 4 (`TARGET`).
 * Uso: pnpm escalera [duelos por cruce] [semilla inicial]
 */
const perPair = Number(process.argv[2] ?? 200);
const firstSeed = Number(process.argv[3] ?? 1);
const MAX_TICKS = TICK_RATE * 60 * 6;
const RULES = rulesForMode({ kind: 'duel' });
/** Cuánto debería ganarle cada nivel al de abajo. */
const TARGET = 0.75;

/** Cuántas veces de `duels` le gana `strong` a `weak`, la mitad de los duelos en cada lado. */
export function ladderStep(
  strong: BotProfile,
  weak: BotProfile,
  duels: number,
  seed = firstSeed,
): number {
  let wins = 0;
  for (let i = 0; i < duels; i++) {
    const swap = i % 2 === 1;
    const state: MatchState = createMatch(duelSetup(seed + i, RULES), RULES);
    const bots = new Map(
      state.wizards.map((w, k) => [
        w.id,
        new BotController((seed + i) * 31 + w.id, RULES, (k === 0) !== swap ? strong : weak),
      ]),
    );
    while (state.winnerTeam === null && state.tick < MAX_TICKS) {
      const intents = new Map(
        state.wizards.map((w) => [w.id, bots.get(w.id)?.intentsFor(state, w) ?? []]),
      );
      stepMatch(state, intents, RULES);
    }
    if (state.winnerTeam === (swap ? 1 : 0)) wins++;
  }
  return wins / duels;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  // Cada nivel contra el de abajo, y el Maestro contra el Iniciado (los extremos).
  const pairs: [BotLevel, BotLevel][] = BOT_LEVELS.slice(1).map((level, i) => [
    level,
    BOT_LEVELS[i] as BotLevel,
  ]);
  pairs.reverse().push(['master', 'novice']);
  console.log(
    `Escalera de la IA (${perPair} duelos por cruce; meta por escalón: ${TARGET * 100}%)`,
  );
  for (const [strong, weak] of pairs) {
    const share = ladderStep(BOT_PROFILES[strong], BOT_PROFILES[weak], perPair);
    console.log(
      `  ${BOT_LEVEL_NAMES[strong]} le gana a ${BOT_LEVEL_NAMES[weak]}: ${(share * 100).toFixed(0)}%`,
    );
  }
}
