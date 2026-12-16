import {
  ACHIEVEMENTS,
  type Achievement,
  type AchievementCounter,
  EASY_WINS_TIER,
  TIERS,
  type TierData,
} from '@crisol/content';
import { ELEMENT_IDS } from '@crisol/core';
import type { PlayerRecord } from './PlayerStats';

/**
 * Los logros con niveles (ver `packages/content/src/achievements.ts`): no se guardan aparte, se
 * calculan siempre con tu historial y tu Grimorio. Así lo que ya jugaste cuenta desde el primer
 * día y un respaldo restaurado trae los niveles solos.
 */

export type AchievementCounts = Readonly<Record<AchievementCounter, number>>;

/** Lo que no está en el historial: sale del Grimorio, del libro de combos y del Vestidor. */
export interface BookCounts {
  readonly spells: number;
  readonly greatSpells: number;
  readonly combos: number;
  /** Victorias contra el Maestro que anotó el Vestidor antes de los logros. */
  readonly masterWins: number;
}

const WINS = ACHIEVEMENTS.find((a) => a.counter === 'wins');
const EASY_CAP = WINS?.steps[TIERS.findIndex((t) => t.id === EASY_WINS_TIER)] ?? 0;

/** Junta todo lo que cuentan los logros. */
export function achievementCounts(record: PlayerRecord, book: BookCounts): AchievementCounts {
  const masterWins = Math.max(record.masterWins, book.masterWins);
  // El Maestro ya vencido antes de los logros cuenta como el quinto escalón.
  let ladder = Math.max(record.ladder, masterWins > 0 ? 5 : 0);
  if (ladder >= 5 && masterWins >= 10) ladder = 6;
  if (ladder >= 6 && record.bestMasterStreak >= 3) ladder = 7;
  const mastery = Object.fromEntries(
    ELEMENT_IDS.map((id) => [`mastery.${id}`, record.elementWins[id] ?? 0]),
  ) as Record<`mastery.${(typeof ELEMENT_IDS)[number]}`, number>;
  const easy = Math.min(record.easyWins, record.wins);
  return {
    spells: book.spells,
    greatSpells: book.greatSpells,
    combos: book.combos,
    reactions: record.reactions,
    chains: record.chains,
    reads: record.reads,
    controlMinutes: Math.floor(record.control / 60),
    wonVariety: record.wonSpells.length,
    ...mastery,
    wins: record.wins - easy + Math.min(easy, EASY_CAP),
    streak: record.bestStreak,
    ladder,
    online: record.online.played,
    revives: record.revives,
    beasts: record.beasts,
  };
}

/** Cómo vas en un logro. */
export interface AchievementState {
  readonly achievement: Achievement;
  readonly value: number;
  /** El nivel alcanzado (índice en `TIERS`), o -1 si aún no llegas a Madera. */
  readonly tier: number;
  /** El nivel que sigue y lo que pide; null si ya estás en Diamante. */
  readonly next: { readonly tier: TierData; readonly need: number } | null;
}

export function tierOf(achievement: Achievement, value: number): number {
  let tier = -1;
  achievement.steps.forEach((need, i) => {
    if (value >= need) tier = i;
  });
  return tier;
}

export function achievementState(achievement: Achievement, value: number): AchievementState {
  const tier = tierOf(achievement, value);
  const nextTier = TIERS[tier + 1];
  const need = achievement.steps[tier + 1];
  return {
    achievement,
    value,
    tier,
    next: nextTier && need !== undefined ? { tier: nextTier, need } : null,
  };
}

export function achievementStates(counts: AchievementCounts): AchievementState[] {
  return ACHIEVEMENTS.map((a) => achievementState(a, counts[a.counter]));
}

/** Lo que pide el nivel que sigue, en palabras: "42 de 80 para Plata". */
export function nextLine(state: AchievementState): string {
  const next = state.next;
  if (!next) return 'Completo';
  const label = state.achievement.labels?.[state.tier + 1];
  if (label) return `${next.tier.name}: ${label}`;
  return `${state.value.toLocaleString('es-CL')} de ${next.need.toLocaleString('es-CL')} para ${next.tier.name}`;
}

/** Un logro que avanzó en la partida. */
export interface AchievementStep {
  readonly state: AchievementState;
  /** Subió de nivel. */
  readonly rose: boolean;
}

/** Cuántos avances se muestran en el resultado. */
export const PROGRESS_SHOWN = 3;

/**
 * Lo que avanzó en una partida: primero los que subieron de nivel (del más alto al más bajo) y
 * después los que más se acercaron al siguiente. Los que no cambiaron no salen.
 */
export function progressMade(
  before: AchievementCounts,
  after: AchievementCounts,
  limit = PROGRESS_SHOWN,
): AchievementStep[] {
  const steps: (AchievementStep & { readonly closeness: number })[] = [];
  for (const a of ACHIEVEMENTS) {
    const was = before[a.counter];
    const now = after[a.counter];
    if (now <= was) continue;
    const state = achievementState(a, now);
    const rose = state.tier > tierOf(a, was);
    const floor = a.steps[state.tier] ?? 0;
    const closeness = state.next ? (now - floor) / Math.max(1, state.next.need - floor) : 1;
    steps.push({ state, rose, closeness });
  }
  steps.sort(
    (x, y) =>
      Number(y.rose) - Number(x.rose) ||
      (x.rose ? y.state.tier - x.state.tier : y.closeness - x.closeness),
  );
  return steps.slice(0, limit).map(({ state, rose }) => ({ state, rose }));
}
