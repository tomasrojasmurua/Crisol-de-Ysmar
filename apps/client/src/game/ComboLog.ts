import { COMBOS, type Combo, comboForms } from '@crisol/content';
import { type ComboId, SPELL_IDS, type SpellId } from '@crisol/core';

const HITS_KEY = 'crisol.combos';
/** Las formas de cada idea que ya hiciste: id → hechizos de cada forma, unidos por `>`. */
const FORMS_KEY = 'crisol.formas';
const OWN_KEY = 'crisol.misCombos';
/** Quien terminó el tutorial de antes (el de los 3 combos) los conserva. */
const TUTORIAL_KEY = 'crisol.tutorial';
/** Los combos que entregó el tutorial del linaje. */
const GIFTS_KEY = 'crisol.regalos';

/** Hasta cuántos hechizos lleva un combo propio. */
export const OWN_COMBO_MAX_STEPS = 4;
const OWN_NAME_MAX = 32;
const OWN_NOTE_MAX = 160;

/** Un combo que anotó el jugador en su hoja en blanco. */
export interface OwnCombo {
  readonly id: string;
  readonly name: string;
  readonly steps: readonly SpellId[];
  readonly note: string;
}

/**
 * Los combos del catálogo que el jugador acertó en partidas y los que anotó él mismo, guardados
 * en este celular. Desde el primer acierto el Grimorio muestra su huella: los pasos
 * que hiciste, sin nombre, para repetirlos. Con el segundo aparece entero, con su nombre, y se
 * puede llevar en el plan. El tutorial entrega el combo de tu linaje (y
 * quien hizo el tutorial de antes conserva sus 3).
 */
export class ComboLog {
  private readonly hits: Map<string, number>;
  private readonly forms: Map<string, Set<string>>;
  private own: OwnCombo[];
  private readonly legacyTutorial: boolean;
  private readonly gifts: Set<string>;

  constructor() {
    this.hits = loadHits();
    this.forms = loadForms();
    this.own = loadOwn();
    this.legacyTutorial = load(TUTORIAL_KEY) === true;
    const gifts = load(GIFTS_KEY);
    this.gifts = new Set(
      Array.isArray(gifts) ? gifts.filter((g): g is string => typeof g === 'string') : [],
    );
  }

  /** Si ya recibió algún combo del tutorial (el de su linaje, o los 3 del de antes). */
  get tutorialDone(): boolean {
    return this.legacyTutorial || this.gifts.size > 0;
  }

  /** El tutorial entrega un combo: queda en el Grimorio sin tener que acertarlo. */
  gift(comboId: string): void {
    if (this.gifts.has(comboId)) return;
    this.gifts.add(comboId);
    save(GIFTS_KEY, [...this.gifts]);
  }

  /** Si ya lo entregó el tutorial. */
  isGifted(comboId: string): boolean {
    return this.gifts.has(comboId);
  }

  get total(): number {
    return COMBOS.length;
  }

  get unlockedCount(): number {
    return COMBOS.filter((c) => this.isUnlocked(c)).length;
  }

  isUnlocked(combo: Combo): boolean {
    if (combo.tutorial && this.legacyTutorial) return true;
    if (this.gifts.has(combo.id)) return true;
    return (this.hits.get(combo.id) ?? 0) >= combo.needed;
  }

  /**
   * Suma un acierto de una partida (no de entrenamiento). Devuelve el combo si con este acierto
   * aparece en el Grimorio.
   */
  record(id: string, form?: readonly SpellId[]): Combo | null {
    const combo = COMBOS.find((c) => c.id === id);
    if (!combo) return null;
    if (form && form.length > 0) this.addForm(combo, form);
    if (this.isUnlocked(combo)) return null;
    this.hits.set(id, (this.hits.get(id) ?? 0) + 1);
    save(HITS_KEY, Object.fromEntries(this.hits));
    return this.isUnlocked(combo) ? combo : null;
  }

  /** Si esa forma de la idea todavía no la habías hecho. */
  isNewForm(combo: Combo, form: readonly SpellId[]): boolean {
    return !this.forms.get(combo.id)?.has(form.join('>'));
  }

  /** Las formas de la idea que ya hiciste, en el orden del catálogo. */
  foundForms(combo: Combo): readonly (readonly SpellId[])[] {
    const found = this.forms.get(combo.id);
    if (!found) return [];
    return comboForms(combo)
      .map((steps) => steps.flatMap((step) => ('spell' in step ? [step.spell] : [])))
      .filter((spells) => found.has(spells.join('>')));
  }

  private addForm(combo: Combo, form: readonly SpellId[]): void {
    const key = form.join('>');
    const found = this.forms.get(combo.id) ?? new Set<string>();
    if (found.has(key)) return;
    found.add(key);
    this.forms.set(combo.id, found);
    save(FORMS_KEY, Object.fromEntries([...this.forms].map(([id, set]) => [id, [...set]])));
  }

  /** Cuántas veces lo acertaste en partidas. */
  hitsOf(combo: Combo): number {
    return this.hits.get(combo.id) ?? 0;
  }

  /** Las seguidillas que ya acertaste alguna vez, pero todavía no aparecen: sus huellas. */
  get traces(): readonly Combo[] {
    return COMBOS.filter((c) => !c.reaction && this.hitsOf(c) > 0 && !this.isUnlocked(c));
  }

  /** El combo del catálogo que corresponde a una reacción del juego. */
  static forReaction(reaction: ComboId): Combo | undefined {
    return COMBOS.find((c) => c.reaction === reaction);
  }

  get ownCombos(): readonly OwnCombo[] {
    return this.own;
  }

  /** Guarda un combo propio nuevo o cambia uno existente (mismo id). */
  saveOwn(combo: Omit<OwnCombo, 'id'> & { readonly id?: string }): OwnCombo {
    const clean: OwnCombo = {
      id: combo.id ?? `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`,
      name: combo.name.trim().slice(0, OWN_NAME_MAX) || 'Sin nombre',
      steps: combo.steps.slice(0, OWN_COMBO_MAX_STEPS),
      note: combo.note.trim().slice(0, OWN_NOTE_MAX),
    };
    const index = this.own.findIndex((c) => c.id === clean.id);
    if (index >= 0) this.own[index] = clean;
    else this.own.push(clean);
    save(OWN_KEY, this.own);
    return clean;
  }

  removeOwn(id: string): void {
    this.own = this.own.filter((c) => c.id !== id);
    save(OWN_KEY, this.own);
  }
}

function save(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Sin almacenamiento: dura solo esta visita.
  }
}

function load(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

function loadHits(): Map<string, number> {
  const hits = new Map<string, number>();
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(HITS_KEY) ?? '{}');
    if (!saved || typeof saved !== 'object') return hits;
    // Las seguidillas que pasaron a ser una forma de otra idea suman sus aciertos a esa idea.
    for (const combo of COMBOS) {
      let total = 0;
      for (const id of [combo.id, ...(combo.formerIds ?? [])]) {
        const count = (saved as Record<string, unknown>)[id];
        if (typeof count === 'number' && Number.isFinite(count) && count > 0) {
          total += Math.floor(count);
        }
      }
      if (total > 0) hits.set(combo.id, total);
    }
  } catch {
    // Guardado roto: se parte de cero.
  }
  return hits;
}

function loadForms(): Map<string, Set<string>> {
  const forms = new Map<string, Set<string>>();
  const saved = load(FORMS_KEY);
  if (!saved || typeof saved !== 'object') return forms;
  for (const combo of COMBOS) {
    const list = (saved as Record<string, unknown>)[combo.id];
    if (!Array.isArray(list)) continue;
    forms.set(combo.id, new Set(list.filter((f): f is string => typeof f === 'string')));
  }
  return forms;
}

function loadOwn(): OwnCombo[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(OWN_KEY) ?? '[]');
    if (!Array.isArray(saved)) return [];
    const spells = new Set<string>(SPELL_IDS);
    return saved.flatMap((item): OwnCombo[] => {
      if (!item || typeof item !== 'object') return [];
      const { id, name, steps, note } = item as Record<string, unknown>;
      if (typeof id !== 'string' || typeof name !== 'string' || !Array.isArray(steps)) return [];
      const valid = steps.filter((s): s is SpellId => typeof s === 'string' && spells.has(s));
      return [
        {
          id,
          name: name.slice(0, OWN_NAME_MAX),
          steps: valid.slice(0, OWN_COMBO_MAX_STEPS),
          note: typeof note === 'string' ? note.slice(0, OWN_NOTE_MAX) : '',
        },
      ];
    });
  } catch {
    return [];
  }
}
