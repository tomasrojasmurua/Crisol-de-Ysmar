import { BOT_CHAINS, BOT_PROFILES, rulesForMode } from '@crisol/content';
import {
  BotController,
  type BotProfile,
  createMatch,
  duelSetup,
  type MatchState,
  SPELL_WEAVES,
  type SpellId,
  stepMatch,
  TICK_RATE,
} from '@crisol/core';

/**
 * Cuánto le rinde al Maestro saber preparar seguidillas: duelos del Maestro de siempre contra
 * uno igual que no las conoce (mitad de cada lado), y cuántas remata cada uno por duelo.
 * Uso: pnpm seguidillas [duelos] [semilla inicial]
 */
const matches = Number(process.argv[2] ?? 100);
const firstSeed = Number(process.argv[3] ?? 1);
const MAX_TICKS = TICK_RATE * 60 * 6;
const RULES = rulesForMode({ kind: 'duel' });
/** Cuánto puede pasar entre los dos hechizos de una seguidilla para contarla: 3 s. */
const WINDOW = TICK_RATE * 3;

const MASTER = BOT_PROFILES.master;
const { chains: _, ...withoutChains } = MASTER;
const PLAIN: BotProfile = withoutChains;

/** Si `to` remata a `from` según las seguidillas conocidas. */
function finishes(from: SpellId, to: SpellId): boolean {
  return (BOT_CHAINS[from] ?? []).some((step) => step === to || step === SPELL_WEAVES[to][0]);
}

let wins = 0;
let losses = 0;
let seconds = 0;
const finished = { master: 0, plain: 0 };
const rewarded = { master: 0, plain: 0 };
for (let k = 0; k < matches; k++) {
  const seed = firstSeed + k;
  // En los duelos pares el Maestro con seguidillas juega de un lado; en los impares, del otro.
  const masterIndex = k % 2;
  const state: MatchState = createMatch(duelSetup(seed, RULES), RULES);
  const masterId = state.wizards[masterIndex]?.id;
  const bots = new Map(
    state.wizards.map((w, i) => [
      w.id,
      new BotController(seed * 31 + w.id, RULES, i === masterIndex ? MASTER : PLAIN),
    ]),
  );
  const last = new Map<number, { spell: SpellId; tick: number }>();
  while (state.winnerTeam === null && state.tick < MAX_TICKS) {
    const intents = new Map(
      state.wizards.map((w) => [w.id, bots.get(w.id)?.intentsFor(state, w) ?? []]),
    );
    stepMatch(state, intents, RULES);
    for (const e of state.events) {
      if (e.type === 'finisher') rewarded[e.sourceId === masterId ? 'master' : 'plain']++;
      if (e.type !== 'release') continue;
      const before = last.get(e.wizardId);
      if (before && state.tick - before.tick <= WINDOW && finishes(before.spell, e.spell)) {
        finished[e.wizardId === masterId ? 'master' : 'plain']++;
      }
      last.set(e.wizardId, { spell: e.spell, tick: state.tick });
    }
  }
  seconds += state.tick / TICK_RATE;
  const masterTeam = state.wizards[masterIndex]?.team;
  if (state.winnerTeam === masterTeam) wins++;
  else if (state.winnerTeam !== null && state.winnerTeam >= 0) losses++;
}

const pct = (n: number): string => `${Math.round((100 * n) / matches)}%`;
console.log(`Maestro con seguidillas contra Maestro sin ellas (${matches} duelos):`);
console.log(
  `  Gana: ${pct(wins)}  Pierde: ${pct(losses)}  Duración media: ${(seconds / matches).toFixed(1)} s`,
);
console.log(
  `  Seguidillas rematadas por duelo: con ${(finished.master / matches).toFixed(1)}, sin ${(finished.plain / matches).toFixed(1)}`,
);
console.log(
  `  Remates con premio por duelo: con ${(rewarded.master / matches).toFixed(1)}, sin ${(rewarded.plain / matches).toFixed(1)}`,
);
