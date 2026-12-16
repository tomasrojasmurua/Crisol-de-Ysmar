import { DEFAULT_LOOK, OUTFIT_UNLOCKS, OUTFITS, type UnlockGoal } from '@crisol/content';

/**
 * Los hechiceros que te ganaste. Se parte con el Errante y cada uno de los demás se abre con un
 * logro (ver `packages/content/src/unlocks.ts`). Se guarda en este celular bajo
 * `crisol.hechiceros` y, como toda clave `crisol.*`, viaja en el respaldo.
 */

const STORAGE_KEY = 'crisol.hechiceros';

/** Lo que se cuenta para los logros, armado con lo que ya guarda el juego. */
export interface UnlockCounts {
  readonly tutorial: boolean;
  readonly wins: number;
  readonly spells: number;
  readonly greatSpells: number;
  readonly combos: number;
  readonly beasts: number;
  readonly online: number;
  /** El último acto de la Historia que terminaste (0: ninguno). */
  readonly storyActs: number;
  readonly bestStreak: number;
  readonly reactions: number;
  readonly masterWins: number;
}

/** Cuánto llevas de una meta y cuánto pide. */
export interface GoalProgress {
  readonly have: number;
  readonly need: number;
}

export function goalProgress(goal: UnlockGoal, counts: UnlockCounts): GoalProgress {
  switch (goal.kind) {
    case 'start':
      return { have: 1, need: 1 };
    case 'tutorial':
      return { have: counts.tutorial ? 1 : 0, need: 1 };
    case 'storyAct':
      return { have: counts.storyActs >= goal.act ? 1 : 0, need: 1 };
    case 'wins':
      return { have: counts.wins, need: goal.count };
    case 'spells':
      return { have: counts.spells, need: goal.count };
    case 'greatSpells':
      return { have: counts.greatSpells, need: goal.count };
    case 'combos':
      return { have: counts.combos, need: goal.count };
    case 'beasts':
      return { have: counts.beasts, need: goal.count };
    case 'online':
      return { have: counts.online, need: goal.count };
    case 'streak':
      return { have: counts.bestStreak, need: goal.count };
    case 'reactions':
      return { have: counts.reactions, need: goal.count };
    case 'masterWins':
      return { have: counts.masterWins, need: goal.count };
  }
}

const met = (goal: UnlockGoal, counts: UnlockCounts): boolean => {
  const { have, need } = goalProgress(goal, counts);
  return have >= need;
};

const plural = (n: number, one: string, many: string): string => (n === 1 ? one : many);

/** La meta en palabras, para el Vestidor: "Descubre 25 hechizos". */
export function goalText(goal: UnlockGoal): string {
  switch (goal.kind) {
    case 'start':
      return 'Lo tienes desde el principio';
    case 'tutorial':
      return 'Termina el tutorial con tu maestro';
    case 'storyAct':
      return `Termina el acto ${goal.act} de la Historia`;
    case 'wins':
      return goal.count === 1
        ? 'Gana tu primera partida'
        : `Gana ${goal.count} ${plural(goal.count, 'partida', 'partidas')}`;
    case 'spells':
      return `Descubre ${goal.count} ${plural(goal.count, 'hechizo', 'hechizos')}`;
    case 'greatSpells':
      return `Descubre ${goal.count} ${plural(goal.count, 'Gran hechizo', 'Grandes hechizos')}`;
    case 'combos':
      return `Descubre ${goal.count} ${plural(goal.count, 'combo', 'combos')}`;
    case 'beasts':
      return `Derrota ${goal.count} ${plural(goal.count, 'bestia', 'bestias')}`;
    case 'online':
      return `Juega ${goal.count} ${plural(goal.count, 'partida', 'partidas')} en red`;
    case 'streak':
      return `Gana ${goal.count} partidas seguidas`;
    case 'reactions':
      return `Provoca ${goal.count} ${plural(goal.count, 'reacción', 'reacciones')}`;
    case 'masterWins':
      return goal.count === 1
        ? 'Gánale a la IA Maestro'
        : `Gánale ${goal.count} veces a la IA Maestro`;
  }
}

/** La meta con lo que llevas, si se cuenta: "Descubre 25 hechizos · 18/25". */
export function goalLine(goal: UnlockGoal, counts: UnlockCounts): string {
  const { have, need } = goalProgress(goal, counts);
  const text = goalText(goal);
  return need > 1 ? `${text} · ${Math.min(have, need)}/${need}` : text;
}

/** Lo guardado: qué hechiceros tienes, cuáles no viste aún y las victorias contra el Maestro. */
export interface UnlockSave {
  readonly owned: readonly string[];
  /** Recién ganados: llevan "Nuevo" hasta abrir el Vestidor. */
  readonly fresh: readonly string[];
  readonly masterWins: number;
}

const validOutfit = (id: unknown): id is string =>
  typeof id === 'string' && OUTFITS.some((o) => o.id === id);

/** Lee lo guardado sin confiar en nada; null si no había nada (perfil de antes de los logros). */
export function parseUnlocks(text: string | null): UnlockSave | null {
  if (text === null) return null;
  try {
    const raw = JSON.parse(text) as Partial<Record<keyof UnlockSave, unknown>> | null;
    if (!raw || typeof raw !== 'object') return null;
    const list = (value: unknown): string[] =>
      Array.isArray(value) ? [...new Set(value.filter(validOutfit))] : [];
    const wins = typeof raw.masterWins === 'number' && raw.masterWins > 0 ? raw.masterWins : 0;
    return { owned: list(raw.owned), fresh: list(raw.fresh), masterWins: Math.floor(wins) };
  } catch {
    return null;
  }
}

/**
 * Suma a lo que tienes los hechiceros cuyas metas ya cumples. Devuelve los nuevos, en el orden de
 * la lista de logros. El de partida siempre está.
 */
export function unlockReached(
  save: UnlockSave,
  counts: UnlockCounts,
): { readonly save: UnlockSave; readonly added: readonly string[] } {
  const owned = new Set(save.owned);
  owned.add(DEFAULT_LOOK.outfit);
  const added: string[] = [];
  for (const unlock of OUTFIT_UNLOCKS) {
    if (owned.has(unlock.outfit) || !met(unlock.goal, counts)) continue;
    owned.add(unlock.outfit);
    if (unlock.goal.kind !== 'start') added.push(unlock.outfit);
  }
  return {
    save: { ...save, owned: [...owned], fresh: [...save.fresh, ...added] },
    added,
  };
}

/** Los hechiceros que te ganaste, guardados en este celular. */
export class OutfitUnlocks {
  private current: UnlockSave;

  /**
   * `wearing` es el hechicero que llevas puesto. Quien jugaba antes de los logros se queda con
   * él, ganado o no, y con todo lo que su historial ya cumple (sin avisos de "Nuevo").
   */
  constructor(
    private readonly counts: () => UnlockCounts,
    wearing: string,
  ) {
    let text: string | null = null;
    try {
      text = localStorage.getItem(STORAGE_KEY);
    } catch {
      // Sin almacenamiento: lo ganado dura solo esta visita.
    }
    const saved = parseUnlocks(text);
    if (saved) {
      this.current = saved;
    } else {
      const start: UnlockSave = { owned: [wearing], fresh: [], masterWins: 0 };
      this.current = { ...unlockReached(start, counts()).save, fresh: [] };
      this.save();
    }
  }

  owns(outfit: string): boolean {
    return outfit === DEFAULT_LOOK.outfit || this.current.owned.includes(outfit);
  }

  get owned(): readonly string[] {
    return OUTFITS.map((o) => o.id).filter((id) => this.owns(id));
  }

  /** Las victorias contra la IA Maestro que anotó el Vestidor. */
  get masterWins(): number {
    return this.current.masterWins;
  }

  /** Cuántos ganaste y no viste aún en el Vestidor. */
  get freshCount(): number {
    return this.current.fresh.length;
  }

  isFresh(outfit: string): boolean {
    return this.current.fresh.includes(outfit);
  }

  /** Lo que llevas de la meta de un hechicero, con su texto; null si ya lo tienes. */
  goalOf(outfit: string): string | null {
    if (this.owns(outfit)) return null;
    const unlock = OUTFIT_UNLOCKS.find((u) => u.outfit === outfit);
    return unlock ? goalLine(unlock.goal, this.withMaster()) : null;
  }

  /** Al terminar una partida: anota si le ganaste al Maestro y abre lo que corresponda. */
  afterMatch(match: { readonly beatMaster: boolean }): readonly string[] {
    if (match.beatMaster) {
      this.current = { ...this.current, masterWins: this.current.masterWins + 1 };
      this.save();
    }
    return this.check();
  }

  /** Abre los hechiceros cuyas metas ya cumples. Devuelve los nuevos. */
  check(): readonly string[] {
    const { save, added } = unlockReached(this.current, this.withMaster());
    if (added.length === 0) return added;
    this.current = save;
    this.save();
    return added;
  }

  /** Abriste el Vestidor: lo nuevo deja de ser nuevo. */
  markSeen(): void {
    if (this.current.fresh.length === 0) return;
    this.current = { ...this.current, fresh: [] };
    this.save();
  }

  private withMaster(): UnlockCounts {
    return { ...this.counts(), masterWins: this.current.masterWins };
  }

  private save(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.current));
    } catch {
      // No es grave: se vuelve a calcular con lo que cuente el historial.
    }
  }
}

/** El nombre de un hechicero para mostrar. */
export function outfitName(outfit: string): string {
  return OUTFITS.find((o) => o.id === outfit)?.name ?? outfit;
}
