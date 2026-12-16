import type { SealId } from '@crisol/content';
import {
  BOT_LEVELS,
  type BotLevel,
  ELEMENT_IDS,
  type ElementId,
  SPELL_IDS,
  SPELL_WEAVES,
  type SpellId,
  type WizardMatchStats,
} from '@crisol/core';

/**
 * Tu historial de partidas: se suma al terminar cada serie (contra la IA o en red, nunca el
 * entrenamiento) y se guarda en este celular bajo `crisol.estadisticas`. Como toda clave
 * `crisol.*`, viaja sola en el respaldo del servidor (ver docs/respaldo.md), así que no se
 * pierde al cambiar de celular.
 */

const STORAGE_KEY = 'crisol.estadisticas';
/** Las últimas partidas sumadas, para no contar dos veces la misma si vuelves tras un corte. */
const RECENT_MAX = 12;
/** Las últimas partidas que se ven en el perfil. */
export const HISTORY_MAX = 10;

export type ModeGroup = 'duel' | 'teams' | 'ffa';
export const MODE_GROUPS: readonly ModeGroup[] = ['duel', 'teams', 'ffa'];

export interface WinRecord {
  readonly played: number;
  readonly wins: number;
}

/** Una de tus últimas partidas, para ver cómo cambia tu juego. */
export interface HistoryEntry {
  readonly outcome: 'win' | 'loss' | 'draw';
  readonly mode: ModeGroup;
  readonly online: boolean;
  /** Tu hechizo más lanzado. */
  readonly spell: SpellId | null;
  /** Tu primer sello de la partida, si te llevaste uno. */
  readonly seal: SealId | null;
}

export interface PlayerRecord {
  readonly played: number;
  readonly wins: number;
  readonly draws: number;
  /** Victorias seguidas que llevas ahora, y la racha más larga. */
  readonly streak: number;
  readonly bestStreak: number;
  /** Partidas en red (con amigos o Partida rápida). */
  readonly online: WinRecord;
  readonly byMode: Readonly<Record<ModeGroup, WinRecord>>;
  readonly damage: number;
  readonly taken: number;
  readonly knockouts: number;
  readonly falls: number;
  readonly casts: number;
  readonly reactions: number;
  readonly beasts: number;
  /** Récords de una sola partida. */
  readonly bestDamage: number;
  readonly bestKnockouts: number;
  /** Más hechizos distintos y más reacciones en una partida. */
  readonly bestVariety: number;
  readonly bestReactions: number;
  readonly spells: Readonly<Partial<Record<SpellId, number>>>;
  /** Combos acertados en partida (cada vez que uno salió). */
  readonly chains: number;
  /** Choques de tejidos ganados y tejidos rivales cortados. */
  readonly reads: number;
  /** Segundos que tuviste atados a tus rivales. */
  readonly control: number;
  /** Aliados que levantaste. */
  readonly revives: number;
  /** Los hechizos distintos que lanzaste en partidas ganadas. */
  readonly wonSpells: readonly SpellId[];
  /** Victorias por el elemento que más tejiste en cada una. */
  readonly elementWins: Readonly<Partial<Record<ElementId, number>>>;
  /** Victorias contra la IA Iniciado o Aprendiz (suben "Victorias" solo hasta Bronce). */
  readonly easyWins: number;
  /** El nivel de IA más alto al que le ganaste: 1 Iniciado … 5 Maestro (0: ninguno). */
  readonly ladder: number;
  readonly masterWins: number;
  readonly masterStreak: number;
  readonly bestMasterStreak: number;
  /** Tus últimas partidas, la más nueva al final. */
  readonly history: readonly HistoryEntry[];
  readonly recent: readonly string[];
}

const NO_WINS: WinRecord = { played: 0, wins: 0 };

export const EMPTY_RECORD: PlayerRecord = {
  played: 0,
  wins: 0,
  draws: 0,
  streak: 0,
  bestStreak: 0,
  online: NO_WINS,
  byMode: { duel: NO_WINS, teams: NO_WINS, ffa: NO_WINS },
  damage: 0,
  taken: 0,
  knockouts: 0,
  falls: 0,
  casts: 0,
  reactions: 0,
  beasts: 0,
  bestDamage: 0,
  bestKnockouts: 0,
  bestVariety: 0,
  bestReactions: 0,
  spells: {},
  chains: 0,
  reads: 0,
  control: 0,
  revives: 0,
  wonSpells: [],
  elementWins: {},
  easyWins: 0,
  ladder: 0,
  masterWins: 0,
  masterStreak: 0,
  bestMasterStreak: 0,
  history: [],
  recent: [],
};

/** Lo que el juego cuenta de tu partida fuera del resumen (cada celular lo mira solo). */
export interface MatchPlays {
  readonly chains: number;
  readonly reads: number;
  /** Segundos. */
  readonly control: number;
  readonly revives: number;
}

/** Una partida terminada, vista por este jugador. */
export interface FinishedMatch {
  /** Distingue la partida (ver `MatchSummary.id`). */
  readonly id: string;
  readonly outcome: 'win' | 'loss' | 'draw';
  readonly mode: ModeGroup;
  readonly online: boolean;
  /** Tu fila del resumen; sin ella (no estabas en la partida) no se suma nada. */
  readonly own: WizardMatchStats | undefined;
  readonly plays?: MatchPlays | undefined;
  /** El nivel de la IA, si jugaste contra ella fuera de red (sin examen ni Historia). */
  readonly bot?: BotLevel | null | undefined;
  readonly seal?: SealId | null | undefined;
}

const count = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.round(value) : 0;

function winRecord(raw: unknown): WinRecord {
  const r = (raw ?? {}) as Partial<Record<keyof WinRecord, unknown>>;
  const played = count(r.played);
  return { played, wins: Math.min(played, count(r.wins)) };
}

/** Lee lo guardado sin confiar en nada: un respaldo viejo o roto da un historial vacío. */
export function parseRecord(text: string | null): PlayerRecord {
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(text ?? '{}') as Record<string, unknown>;
    if (typeof raw !== 'object' || raw === null) return EMPTY_RECORD;
  } catch {
    return EMPTY_RECORD;
  }
  const byMode = (raw.byMode ?? {}) as Record<string, unknown>;
  const spells: Partial<Record<SpellId, number>> = {};
  const rawSpells = (raw.spells ?? {}) as Record<string, unknown>;
  for (const id of SPELL_IDS) {
    const n = count(rawSpells[id]);
    if (n > 0) spells[id] = n;
  }
  const played = count(raw.played);
  return {
    played,
    wins: Math.min(played, count(raw.wins)),
    draws: count(raw.draws),
    streak: count(raw.streak),
    bestStreak: count(raw.bestStreak),
    online: winRecord(raw.online),
    byMode: {
      duel: winRecord(byMode.duel),
      teams: winRecord(byMode.teams),
      ffa: winRecord(byMode.ffa),
    },
    damage: count(raw.damage),
    taken: count(raw.taken),
    knockouts: count(raw.knockouts),
    falls: count(raw.falls),
    casts: count(raw.casts),
    reactions: count(raw.reactions),
    beasts: count(raw.beasts),
    bestDamage: count(raw.bestDamage),
    bestKnockouts: count(raw.bestKnockouts),
    bestVariety: count(raw.bestVariety),
    bestReactions: count(raw.bestReactions),
    spells,
    chains: count(raw.chains),
    reads: count(raw.reads),
    control: count(raw.control),
    revives: count(raw.revives),
    wonSpells: Array.isArray(raw.wonSpells)
      ? [
          ...new Set(
            raw.wonSpells.filter((id): id is SpellId =>
              (SPELL_IDS as readonly unknown[]).includes(id),
            ),
          ),
        ]
      : [],
    elementWins: (() => {
      const rawWins = (raw.elementWins ?? {}) as Record<string, unknown>;
      const wins: Partial<Record<ElementId, number>> = {};
      for (const id of ELEMENT_IDS) {
        const n = count(rawWins[id]);
        if (n > 0) wins[id] = n;
      }
      return wins;
    })(),
    easyWins: count(raw.easyWins),
    ladder: Math.min(BOT_LEVELS.length, count(raw.ladder)),
    masterWins: count(raw.masterWins),
    masterStreak: count(raw.masterStreak),
    bestMasterStreak: count(raw.bestMasterStreak),
    history: Array.isArray(raw.history)
      ? raw.history.flatMap((e) => historyEntry(e)).slice(-HISTORY_MAX)
      : [],
    recent: Array.isArray(raw.recent)
      ? raw.recent.filter((id): id is string => typeof id === 'string').slice(-RECENT_MAX)
      : [],
  };
}

const OUTCOMES = ['win', 'loss', 'draw'] as const;

function historyEntry(raw: unknown): HistoryEntry[] {
  if (!raw || typeof raw !== 'object') return [];
  const e = raw as Record<string, unknown>;
  const outcome = OUTCOMES.find((o) => o === e.outcome);
  const mode = MODE_GROUPS.find((m) => m === e.mode);
  if (!outcome || !mode) return [];
  const spell = SPELL_IDS.find((id) => id === e.spell) ?? null;
  const seal = typeof e.seal === 'string' ? (e.seal as SealId) : null;
  return [{ outcome, mode, online: e.online === true, spell, seal }];
}

/**
 * El elemento que más tejiste, contando cada elemento de cada hechizo lanzado (null si no
 * lanzaste nada). Empatados, gana el primero en el orden de los elementos.
 */
export function topElement(spells: Readonly<Partial<Record<SpellId, number>>>): ElementId | null {
  const totals = new Map<ElementId, number>();
  for (const [spell, n] of Object.entries(spells) as [SpellId, number][]) {
    for (const element of SPELL_WEAVES[spell] ?? []) {
      totals.set(element, (totals.get(element) ?? 0) + count(n));
    }
  }
  let best: ElementId | null = null;
  let bestCount = 0;
  for (const element of ELEMENT_IDS) {
    const n = totals.get(element) ?? 0;
    if (n > bestCount) {
      best = element;
      bestCount = n;
    }
  }
  return best;
}

/** El hechizo que más lanzaste en la partida. */
function topSpell(own: WizardMatchStats): SpellId | null {
  let best: SpellId | null = null;
  let bestCount = 0;
  for (const [id, n] of Object.entries(own.spells) as [SpellId, number][]) {
    if (count(n) > bestCount) {
      best = id;
      bestCount = count(n);
    }
  }
  return best;
}

/** Cuántos hechizos distintos lanzó en la partida. */
export const variety = (own: WizardMatchStats): number =>
  Object.values(own.spells).filter((n) => count(n) > 0).length;

/**
 * Las marcas de esta partida que superan tus mejores de antes, en palabras cortas ("Daño",
 * "Variedad"). En tu primera partida no hay con qué comparar: ninguna.
 */
export function newRecords(record: PlayerRecord, own: WizardMatchStats): string[] {
  if (record.played === 0) return [];
  const records: string[] = [];
  if (count(own.damage) > record.bestDamage) records.push('Daño');
  if (count(own.knockouts) > record.bestKnockouts && record.bestKnockouts > 0) {
    records.push('Derribos');
  }
  if (variety(own) > record.bestVariety && record.bestVariety > 0) records.push('Variedad');
  if (count(own.reactions) > record.bestReactions && record.bestReactions > 0) {
    records.push('Reacciones');
  }
  return records;
}

const addWin = (record: WinRecord, won: boolean): WinRecord => ({
  played: record.played + 1,
  wins: record.wins + (won ? 1 : 0),
});

/** Suma una partida al historial; si ya estaba sumada (o no jugaste), lo deja igual. */
export function addMatch(record: PlayerRecord, match: FinishedMatch): PlayerRecord {
  const own = match.own;
  if (!own || record.recent.includes(match.id)) return record;
  const won = match.outcome === 'win';
  const spells = { ...record.spells };
  for (const [id, n] of Object.entries(own.spells) as [SpellId, number][]) {
    spells[id] = (spells[id] ?? 0) + count(n);
  }
  const streak = won ? record.streak + 1 : 0;
  const damage = count(own.damage);
  const plays = match.plays;
  const level = match.bot ? BOT_LEVELS.indexOf(match.bot) + 1 : 0;
  const easy = won && (match.bot === 'novice' || match.bot === 'apprentice');
  const master = match.bot === 'master';
  const masterStreak = master ? (won ? record.masterStreak + 1 : 0) : record.masterStreak;
  const used = (Object.entries(own.spells) as [SpellId, number][])
    .filter(([, n]) => count(n) > 0)
    .map(([id]) => id);
  const element = won ? topElement(own.spells) : null;
  const entry: HistoryEntry = {
    outcome: match.outcome,
    mode: match.mode,
    online: match.online,
    spell: topSpell(own),
    seal: match.seal ?? null,
  };
  return {
    played: record.played + 1,
    wins: record.wins + (won ? 1 : 0),
    draws: record.draws + (match.outcome === 'draw' ? 1 : 0),
    streak,
    bestStreak: Math.max(record.bestStreak, streak),
    online: match.online ? addWin(record.online, won) : record.online,
    byMode: { ...record.byMode, [match.mode]: addWin(record.byMode[match.mode], won) },
    damage: record.damage + damage,
    taken: record.taken + count(own.taken),
    knockouts: record.knockouts + count(own.knockouts),
    falls: record.falls + count(own.falls),
    casts: record.casts + count(own.casts),
    reactions: record.reactions + count(own.reactions),
    beasts: record.beasts + count(own.beasts),
    bestDamage: Math.max(record.bestDamage, damage),
    bestKnockouts: Math.max(record.bestKnockouts, count(own.knockouts)),
    bestVariety: Math.max(record.bestVariety, variety(own)),
    bestReactions: Math.max(record.bestReactions, count(own.reactions)),
    spells,
    chains: record.chains + count(plays?.chains),
    reads: record.reads + count(plays?.reads),
    control: record.control + count(plays?.control),
    revives: record.revives + count(plays?.revives),
    wonSpells: won ? [...new Set([...record.wonSpells, ...used])] : record.wonSpells,
    elementWins: element
      ? { ...record.elementWins, [element]: (record.elementWins[element] ?? 0) + 1 }
      : record.elementWins,
    easyWins: record.easyWins + (easy ? 1 : 0),
    ladder: won ? Math.max(record.ladder, level) : record.ladder,
    masterWins: record.masterWins + (master && won ? 1 : 0),
    masterStreak,
    bestMasterStreak: Math.max(record.bestMasterStreak, masterStreak),
    history: [...record.history, entry].slice(-HISTORY_MAX),
    recent: [...record.recent, match.id].slice(-RECENT_MAX),
  };
}

/** Los hechizos que más usas, del más usado al menos. */
export function topSpells(
  record: PlayerRecord,
  limit: number,
): { readonly spell: SpellId; readonly count: number }[] {
  return (Object.entries(record.spells) as [SpellId, number][])
    .map(([spell, n]) => ({ spell, count: n }))
    .sort((a, b) => b.count - a.count)
    .slice(0, limit);
}

/** El historial guardado en este celular. */
export class PlayerStats {
  private current: PlayerRecord;

  constructor() {
    let text: string | null = null;
    try {
      text = localStorage.getItem(STORAGE_KEY);
    } catch {
      // Sin almacenamiento: el historial dura solo esta visita.
    }
    this.current = parseRecord(text);
  }

  get record(): PlayerRecord {
    return this.current;
  }

  /** Suma la partida y la guarda. Devuelve true si era nueva. */
  add(match: FinishedMatch): boolean {
    const next = addMatch(this.current, match);
    if (next === this.current) return false;
    this.current = next;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // No es grave: se pierde solo si se cierra la app.
    }
    return true;
  }
}
