import { readFileSync } from 'node:fs';
import { BOT_LEVEL_NAMES, BOT_PROFILES, rulesForMode, SPELL_NAMES } from '@crisol/content';
import {
  BotController,
  type BotLevel,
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
 * Qué tan variada juega la IA: duelos de IA contra IA de una dificultad, y cuántos hechizos
 * distintos usa cada mago por partida, cuánto pesa su hechizo favorito (lo predecible), cuántos
 * hechizos del juego aparecen alguna vez y cuánto se parece al uso real de las personas
 * (`data/uso-humano.json`). Sirve para ver que las pruebas de balance prueban algo más que los
 * mismos cinco hechizos.
 * Uso: pnpm --filter @crisol/balance variedad [duelos] [dificultad]
 */
const matches = Number(process.argv[2] ?? 100);
const levels: readonly BotLevel[] = process.argv[3]
  ? [process.argv[3] as BotLevel]
  : ['apprentice', 'duelist', 'master'];
const RULES = rulesForMode({ kind: 'duel' });
const MAX_TICKS = TICK_RATE * 60 * 6;

const human = JSON.parse(
  readFileSync(new URL('../data/uso-humano.json', import.meta.url), 'utf8'),
) as Partial<Record<SpellId, number>>;
const humanTotal = Object.values(human).reduce((s, n) => s + (n ?? 0), 0);
const pct = (n: number): string => `${(n * 100).toFixed(1)}%`;

for (const level of levels) {
  const total = new Map<SpellId, number>();
  let mages = 0;
  let distinct = 0;
  let favorite = 0;
  let casts = 0;
  for (let seed = 1; seed <= matches; seed++) {
    const state: MatchState = createMatch(duelSetup(seed, RULES), RULES);
    const bots = new Map(
      state.wizards.map((w) => [
        w.id,
        new BotController(seed * 31 + w.id, RULES, BOT_PROFILES[level]),
      ]),
    );
    const mine = new Map(state.wizards.map((w) => [w.id, new Map<SpellId, number>()]));
    while (state.winnerTeam === null && state.tick < MAX_TICKS) {
      const intents = new Map(
        state.wizards.map((w) => [w.id, bots.get(w.id)?.intentsFor(state, w) ?? []]),
      );
      stepMatch(state, intents, RULES);
      for (const event of state.events) {
        if (event.type !== 'release') continue;
        total.set(event.spell, (total.get(event.spell) ?? 0) + 1);
        const own = mine.get(event.wizardId);
        own?.set(event.spell, (own.get(event.spell) ?? 0) + 1);
      }
    }
    for (const own of mine.values()) {
      const sum = [...own.values()].reduce((s, n) => s + n, 0);
      if (sum === 0) continue;
      mages++;
      casts += sum;
      distinct += own.size;
      favorite += Math.max(...own.values()) / sum;
    }
  }
  const sum = [...total.values()].reduce((s, n) => s + n, 0);
  const share = (id: SpellId): number => (total.get(id) ?? 0) / Math.max(1, sum);
  const top = [...total].sort((a, b) => b[1] - a[1]);
  const top5 = top.slice(0, 5).reduce((s, [, n]) => s + n, 0) / Math.max(1, sum);
  const great = SPELL_IDS.filter((id) => SPELL_WEAVES[id].length === 3).reduce(
    (s, id) => s + share(id),
    0,
  );
  const likeness = SPELL_IDS.reduce(
    (s, id) => s + Math.min(share(id), (human[id] ?? 0) / Math.max(1, humanTotal)),
    0,
  );
  console.log(`${BOT_LEVEL_NAMES[level]} · ${matches} duelos`);
  console.log(`  Hechizos por mago y partida: ${(casts / Math.max(1, mages)).toFixed(1)}`);
  console.log(`  Distintos por mago y partida: ${(distinct / Math.max(1, mages)).toFixed(1)}`);
  console.log(`  Su favorito pesa: ${pct(favorite / Math.max(1, mages))} de lo que lanza`);
  console.log(`  Hechizos del juego que aparecen: ${total.size} de ${SPELL_IDS.length}`);
  console.log(`  Los 5 más usados: ${pct(top5)} · Grandes: ${pct(great)}`);
  console.log(`  Parecido con las personas: ${pct(likeness)}`);
  const favorites = top.slice(0, 8).map(([id]) => `${SPELL_NAMES[id]} ${pct(share(id))}`);
  console.log(`  Lo que más lanza: ${favorites.join(' · ')}`);
}
