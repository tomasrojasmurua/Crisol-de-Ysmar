import { BOT_PROFILES, EXPLORER_CURIOSITY, rulesForMode, SPELL_NAMES } from '@crisol/content';
import {
  BotController,
  createMatch,
  duelSetup,
  type MatchState,
  SPELL_IDS,
  SPELL_WEAVES,
  type SpellId,
  stepMatch,
  TICK_RATE,
} from '@crisol/core';

/**
 * El repertorio del Maestro: juega duelos entre Maestros de pruebas (el Maestro con curiosidad,
 * que prueba lo que aún no usó) y cuenta cuántas veces lanza cada hechizo. Los que nunca salen
 * no encuentran su momento en las reglas de la IA.
 * Uso: pnpm repertorio [duelos] [semilla inicial]
 */
const matches = Number(process.argv[2] ?? 100);
const firstSeed = Number(process.argv[3] ?? 1);
const MAX_TICKS = TICK_RATE * 60 * 6;
const RULES = rulesForMode({ kind: 'duel' });
const EXPLORER = { ...BOT_PROFILES.master, curiosity: EXPLORER_CURIOSITY };

const counts = new Map<SpellId, number>(SPELL_IDS.map((id) => [id, 0]));
let casts = 0;
for (let k = 0; k < matches; k++) {
  const seed = firstSeed + k;
  const state: MatchState = createMatch(duelSetup(seed, RULES), RULES);
  const bots = new Map(
    state.wizards.map((w) => [w.id, new BotController(seed * 31 + w.id, RULES, EXPLORER)]),
  );
  while (state.winnerTeam === null && state.tick < MAX_TICKS) {
    const intents = new Map(
      state.wizards.map((w) => [w.id, bots.get(w.id)?.intentsFor(state, w) ?? []]),
    );
    stepMatch(state, intents, RULES);
    for (const e of state.events) {
      if (e.type !== 'release') continue;
      counts.set(e.spell, (counts.get(e.spell) ?? 0) + 1);
      casts++;
    }
  }
}

const name = (id: SpellId): string => SPELL_NAMES[id] ?? id;
const never = SPELL_IDS.filter((id) => (counts.get(id) ?? 0) === 0);
const rare = SPELL_IDS.filter((id) => {
  const n = counts.get(id) ?? 0;
  return n > 0 && n < matches / 10;
});
console.log(`Maestro contra Maestro: ${matches} duelos, ${casts} hechizos lanzados.`);
console.log(`Usados: ${SPELL_IDS.length - never.length} de ${SPELL_IDS.length}.`);
console.log(`Nunca (${never.length}):`);
for (const id of never)
  console.log(`  ${id.padEnd(16)} ${SPELL_WEAVES[id].join('-')}  ${name(id)}`);
console.log(`Casi nunca, menos de 1 cada 10 duelos (${rare.length}):`);
for (const id of rare) console.log(`  ${id.padEnd(16)} ${counts.get(id)}  ${name(id)}`);
