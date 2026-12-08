import {
  ALL_WEAVES,
  COMBOS,
  type Combo,
  type School,
  SPELL_INTENTS,
  type SpellIntent,
  weaveKey,
} from '@crisol/content';
import { SPELL_WEAVES, spellOf, type Weave } from '@crisol/core';

const STORAGE_KEY = 'crisol.planes';
/** El bolsillo de antes: al estrenar el plan, sus hechizos pasan a los momentos que calzan. */
const POCKET_KEY = 'crisol.bolsillo';

/** Cuántas tríadas se guardan. */
export const PLAN_COUNT = 3;

/** Cuántos hechizos que sacaste de tu tríada recuerda el libro (para no proponértelos de vuelta). */
const TAKEN_OUT_MEMORY = 6;

/**
 * Las tres casillas de una tríada, en el orden en que se leen. Son iguales: ninguna tiene un rol
 * (los nombres vienen de cuando eran Ataque, Defensa y Remate, y así siguen guardadas).
 */
export const PLAN_MOMENTS = ['attack', 'defense', 'finish'] as const;
export type PlanMoment = (typeof PLAN_MOMENTS)[number];

/** Lo que va en una casilla: un hechizo o una seguidilla. */
export type PlanSlot =
  | { readonly kind: 'spell'; readonly weave: Weave }
  | { readonly kind: 'combo'; readonly combo: Combo };

export type Plan = Readonly<Record<PlanMoment, PlanSlot | null>>;

const EMPTY: Plan = { attack: null, defense: null, finish: null };

/**
 * Un hechizo a prueba: lo puso una propuesta del libro ("Probar") y, tras la próxima partida, el
 * libro pregunta si te lo quedas o vuelve lo de antes.
 */
export interface PlanTrial {
  /** En qué tríada y casilla. */
  readonly plan: number;
  readonly moment: PlanMoment;
  readonly weave: Weave;
  /** Lo que había antes, para devolverlo. */
  readonly before: PlanSlot | null;
  /** Cuántas partidas llevabas al ponerlo: con una más, toca preguntar. */
  readonly played: number;
}

/** Cómo se guarda un hueco: la clave del tejido o el id de la seguidilla. */
type SavedSlot = { readonly s: string } | { readonly c: string } | null;

/**
 * Tus tríadas: tres casillas sin rol, cada una con un hechizo o una seguidilla. Reemplazan al
 * bolsillo: la tríada que llevas se ve en partida bajo tu vida. Se guardan tres y se elige cuál
 * llevar. Recuerda también lo último que sacaste, para que el libro no te lo proponga de vuelta.
 * Todo vive en este celular (`crisol.planes`, que viaja en el respaldo como toda clave
 * `crisol.*`).
 */
export class BattlePlans {
  private list: Plan[];
  private current: number;
  /** Si nunca se guardó nada: el primer plan se arma con lo del linaje. */
  private fresh: boolean;
  private testing: PlanTrial | null;
  /** Las claves de lo que sacaste hace poco, de lo más viejo a lo más nuevo. */
  private takenOut: string[];

  constructor() {
    const saved = load();
    this.list = saved?.plans ?? [fromPocket(), EMPTY, EMPTY];
    this.current = saved?.active ?? 0;
    this.testing = saved?.trial ?? null;
    this.takenOut = saved?.takenOut ?? [];
    this.fresh = saved === null && isEmpty(this.list[0] ?? EMPTY);
  }

  get plans(): readonly Plan[] {
    return this.list;
  }

  get activeIndex(): number {
    return this.current;
  }

  /** La tríada que llevas a la partida. */
  get active(): Plan {
    return this.list[this.current] ?? EMPTY;
  }

  /** Lo que se ve en partida, en el orden de las casillas (sin las vacías). */
  get filled(): readonly { readonly moment: PlanMoment; readonly slot: PlanSlot }[] {
    const plan = this.active;
    return PLAN_MOMENTS.flatMap((moment) => {
      const slot = plan[moment];
      return slot ? [{ moment, slot }] : [];
    });
  }

  choose(index: number): void {
    if (index < 0 || index >= PLAN_COUNT || index === this.current) return;
    this.current = index;
    this.save();
  }

  /** Pone (o saca, con null) lo de una casilla de la tríada que llevas. */
  set(moment: PlanMoment, slot: PlanSlot | null): void {
    // Cambiarlo a mano cierra la prueba de esa casilla: ya elegiste.
    const t = this.testing;
    if (t && t.plan === this.current && t.moment === moment) this.testing = null;
    this.put(this.current, moment, slot);
  }

  /** El hechizo a prueba, si hay uno. */
  get trial(): PlanTrial | null {
    return this.testing;
  }

  /**
   * "Probar": pone el hechizo en la casilla (sacándolo de otra si estaba) y recuerda lo de antes,
   * para preguntar después de la próxima partida.
   */
  startTrial(moment: PlanMoment, weave: Weave, played: number): void {
    const before = this.active[moment];
    const elsewhere = this.momentOf(weave);
    if (elsewhere && elsewhere !== moment) this.put(this.current, elsewhere, null);
    this.testing = { plan: this.current, moment, weave, before, played };
    this.put(this.current, moment, { kind: 'spell', weave });
  }

  /** Te quedas con lo que probaste. */
  keepTrial(): void {
    this.testing = null;
    this.save();
  }

  /** Vuelve lo de antes a la casilla que probaste. */
  undoTrial(): void {
    const t = this.testing;
    if (!t) return;
    this.testing = null;
    this.put(t.plan, t.moment, t.before);
  }

  /** Si sacaste este hechizo de tu tríada hace poco (y no lo volviste a poner). */
  wasTakenOut(weave: Weave): boolean {
    return this.takenOut.includes(weaveKey(weave));
  }

  private put(index: number, moment: PlanMoment, slot: PlanSlot | null): void {
    const old = this.list[index]?.[moment];
    // Lo que sale se recuerda; lo que entra se olvida de esa lista.
    if (old?.kind === 'spell' && !(slot?.kind === 'spell' && sameKey(slot.weave, old.weave))) {
      const key = weaveKey(old.weave);
      this.takenOut = [...this.takenOut.filter((k) => k !== key), key].slice(-TAKEN_OUT_MEMORY);
    }
    if (slot?.kind === 'spell') {
      const key = weaveKey(slot.weave);
      this.takenOut = this.takenOut.filter((k) => k !== key);
    }
    this.list = this.list.map((plan, i) => (i === index ? { ...plan, [moment]: slot } : plan));
    this.save();
  }

  /** En qué casilla de la tríada que llevas está un hechizo, si está. */
  momentOf(weave: Weave): PlanMoment | null {
    const key = weaveKey(weave);
    const plan = this.active;
    for (const moment of PLAN_MOMENTS) {
      const slot = plan[moment];
      if (slot?.kind === 'spell' && weaveKey(slot.weave) === key) return moment;
    }
    return null;
  }

  /**
   * La primera vez, la tríada 1 se arma con lo que enseña el tutorial de tu linaje: un golpe,
   * Paso (o lo que te mueva) y el combo del linaje. Así nadie empieza en blanco.
   */
  seed(school: School, hasCombo: (combo: Combo) => boolean): void {
    if (!this.fresh) return;
    this.fresh = false;
    const spells = school.spells.map((spell) => ({ spell, intent: SPELL_INTENTS[spell] }));
    const pick = (intents: readonly SpellIntent[]): PlanSlot | null => {
      const found = spells.find((s) => intents.includes(s.intent));
      return found ? { kind: 'spell', weave: SPELL_WEAVES[found.spell] } : null;
    };
    const combo = COMBOS.find((c) => c.id === school.combo);
    const attack = pick(['damage']) ?? pick(['control']);
    const defense = pick(['movement']) ?? { kind: 'spell', weave: SPELL_WEAVES.step };
    const finish: PlanSlot | null =
      combo && hasCombo(combo) ? { kind: 'combo', combo } : pick(['control']);
    this.list = [{ attack, defense, finish }, ...this.list.slice(1)];
    this.save();
  }

  /**
   * El tutorial te regala el combo de tu linaje: si tu primera tríada todavía no lleva ninguna
   * seguidilla, va en su última casilla (la que el linaje deja para él). Devuelve si lo puso.
   */
  placeGift(combo: Combo): boolean {
    const first = this.list[0] ?? EMPTY;
    if (PLAN_MOMENTS.some((m) => first[m]?.kind === 'combo')) return false;
    this.list = [{ ...first, finish: { kind: 'combo', combo } }, ...this.list.slice(1)];
    this.fresh = false;
    this.save();
    return true;
  }

  private save(): void {
    const plans = this.list.map((plan) => {
      const out: Record<string, SavedSlot> = {};
      for (const moment of PLAN_MOMENTS) out[moment] = toSaved(plan[moment]);
      return out;
    });
    try {
      const t = this.testing;
      const trial = t && {
        i: t.plan,
        m: t.moment,
        s: weaveKey(t.weave),
        b: toSaved(t.before),
        p: t.played,
      };
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ active: this.current, plans, trial, out: this.takenOut }),
      );
    } catch {
      // Sin almacenamiento: la tríada dura solo esta visita.
    }
  }
}

function sameKey(a: Weave, b: Weave): boolean {
  return weaveKey(a) === weaveKey(b);
}

function isEmpty(plan: Plan): boolean {
  return PLAN_MOMENTS.every((m) => plan[m] === null);
}

function toSaved(slot: PlanSlot | null): SavedSlot {
  if (!slot) return null;
  return slot.kind === 'spell' ? { s: weaveKey(slot.weave) } : { c: slot.combo.id };
}

function fromSaved(raw: unknown): PlanSlot | null {
  if (!raw || typeof raw !== 'object') return null;
  if ('s' in raw && typeof raw.s === 'string') {
    const weave = ALL_WEAVES.find((w) => weaveKey(w) === raw.s);
    return weave ? { kind: 'spell', weave } : null;
  }
  if ('c' in raw && typeof raw.c === 'string') {
    // Una seguidilla que ya no existe (cambió el catálogo) deja el hueco vacío.
    const combo = COMBOS.find((c) => c.id === raw.c && !c.reaction);
    return combo ? { kind: 'combo', combo } : null;
  }
  return null;
}

function load(): {
  plans: Plan[];
  active: number;
  trial: PlanTrial | null;
  takenOut: string[];
} | null {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
    if (!raw || typeof raw !== 'object' || !('plans' in raw) || !Array.isArray(raw.plans)) {
      return null;
    }
    const plans = Array.from({ length: PLAN_COUNT }, (_, i): Plan => {
      const saved: unknown = (raw.plans as unknown[])[i];
      if (!saved || typeof saved !== 'object') return EMPTY;
      const rec = saved as Record<string, unknown>;
      return {
        attack: fromSaved(rec.attack),
        defense: fromSaved(rec.defense),
        finish: fromSaved(rec.finish),
      };
    });
    const active =
      'active' in raw && typeof raw.active === 'number' && raw.active >= 0
        ? Math.min(PLAN_COUNT - 1, Math.floor(raw.active))
        : 0;
    const trial = 'trial' in raw ? loadTrial(raw.trial) : null;
    const out = 'out' in raw && Array.isArray(raw.out) ? raw.out : [];
    const takenOut = out.filter((k): k is string => typeof k === 'string').slice(-TAKEN_OUT_MEMORY);
    return { plans, active, trial, takenOut };
  } catch {
    return null;
  }
}

function loadTrial(raw: unknown): PlanTrial | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  const moment = PLAN_MOMENTS.find((m) => m === rec.m);
  const weave = ALL_WEAVES.find((w) => weaveKey(w) === rec.s);
  const plan = typeof rec.i === 'number' ? Math.floor(rec.i) : -1;
  const played = typeof rec.p === 'number' ? rec.p : null;
  if (!moment || !weave || plan < 0 || plan >= PLAN_COUNT || played === null) return null;
  return { plan, moment, weave, before: fromSaved(rec.b), played };
}

/** El bolsillo de antes pasa a la tríada 1, en orden. */
function fromPocket(): Plan {
  let keys: unknown;
  try {
    keys = JSON.parse(localStorage.getItem(POCKET_KEY) ?? '[]');
  } catch {
    return EMPTY;
  }
  if (!Array.isArray(keys)) return EMPTY;
  const plan: Record<PlanMoment, PlanSlot | null> = { ...EMPTY };
  for (const key of keys) {
    const weave = ALL_WEAVES.find((w) => weaveKey(w) === key);
    const id = weave ? spellOf(weave) : null;
    if (!weave || !id) continue;
    const free = PLAN_MOMENTS.find((m) => !plan[m]);
    if (free) plan[free] = { kind: 'spell', weave };
  }
  return plan;
}
