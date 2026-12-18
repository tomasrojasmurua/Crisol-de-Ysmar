import {
  ALL_WEAVES,
  COMBOS,
  type Combo,
  type ComboStep,
  comboForms,
  ELEMENT_GUIDES,
  ELEMENTS,
  ESCAPE_TEXT,
  INTENT_NAMES,
  masterOf,
  RECIPE_RULE,
  type School,
  SECOND_ELEMENT_ROLES,
  SPELL_DESCRIPTIONS,
  SPELL_INTENTS,
  SPELL_LORE,
  type SpellIntent,
  STATUS_GUIDE,
  spellName,
  weaveKey,
} from '@crisol/content';
import {
  type ElementId,
  type GameRules,
  SPELL_WEAVES,
  type SpellId,
  type StatusId,
  spellOf,
  type Weave,
} from '@crisol/core';
import { AdviceMemory } from '../game/AdviceMemory';
import {
  type BattlePlans,
  PLAN_COUNT,
  PLAN_MOMENTS,
  type PlanMoment,
  type PlanSlot,
} from '../game/BattlePlan';
import type { ComboLog, OwnCombo } from '../game/ComboLog';
import type { Grimoire } from '../game/Grimoire';
import { comboPage, type GrimoireSeen, spellPage } from '../game/GrimoireSeen';
import type { MentorMemory } from '../game/MentorMemory';
import type { PlayerRecord } from '../game/PlayerStats';
import { adviseOne, type PlanAdvice } from '../game/planAdvice';
import { readPlan, triadStyle } from '../game/planNotes';
import { spellStepsView } from './comboSteps';
import { el, query } from './dom';
import { escapeFrom, spellAnswer, spellJob, statusesLeftBy } from './grimoireAnswers';
import { missingLine, ribbonUrl, sealHtml } from './grimoireInk';
import { BOOKMARK_ICON, elementIcon } from './icons';
import { intentIcon, intentMark } from './intentTag';
import { MENU_ICONS } from './menuIcons';
import { OwnComboEditor } from './OwnComboEditor';
import type { Practice } from './PocketStrip';
import { spellFacts } from './spellFacts';
import { applyTitleArt } from './titleArt';

const ELEMENT_NAMES: Record<ElementId, string> = {
  brasa: 'Brasa',
  tormenta: 'Tormenta',
  marea: 'Marea',
  raiz: 'Raíz',
  umbra: 'Umbra',
};

/** Los conjuros de cada pestaña, por largo: así se lee de lo simple a lo grande. */
const GROUPS: readonly { readonly length: number; readonly name: string }[] = [
  { length: 1, name: 'Básico' },
  { length: 2, name: 'Dos elementos' },
  { length: 3, name: 'Grandes hechizos' },
];

/** Dos rombos enlazados: la pestaña de combos no es de ningún elemento. */
const COMBO_TAB_ICON =
  '<svg class="icon" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.5" ' +
  'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<path d="M11 6L18 13L11 20L4 13Z"/><path d="M21 12L28 19L21 26L14 19Z"/></svg>';

/**
 * El color de cada elemento como tinta sobre el pergamino: los de la interfaz (el celeste de
 * Tormenta, el verde de Raíz) se pierden en el papel, así que en el libro van más hondos.
 */
export const PAPER_INK: Record<ElementId, string> = {
  brasa: '#b13a14',
  tormenta: '#15507f',
  marea: '#1c3c96',
  raiz: '#1f5216',
  umbra: '#61309f',
};

/** La tinta de la cinta de tu plan: un rojo de cuero, hondo. */
const PLAN_INK = '#6b2418';

/** La tinta de la pestaña de combos: un ocre hondo, que se lea sobre el pergamino. */
const COMBO_INK = '#5a3a06';

export const colorOf = (id: ElementId): string =>
  ELEMENTS.find((e) => e.id === id)?.color ?? '#fff';

export type GrimoireTab = ElementId | 'combos' | 'plan';
type Tab = GrimoireTab;

/** Dónde y cómo se abre el Grimorio. */
export interface GrimoireOpening {
  /** La pestaña con que abre (sin ella: la del linaje, o la última que viste). */
  readonly tab?: Tab | undefined;
  /** Abre directo la página de este hechizo (aunque no lo hayas descubierto). */
  readonly spell?: Weave | undefined;
  /**
   * Un hechizo que te lanzó un rival (desde la lección del final): su nombre y cómo responderle,
   * pero si no lo descubriste, sin su tejido.
   */
  readonly rival?: Weave | undefined;
  /** Abre la página de un estado, con "Cómo salir". */
  readonly status?: { readonly status: StatusId; readonly element: ElementId } | undefined;
  /** Abre el consejo de tu maestro (en Tu tríada). */
  readonly counsel?: boolean | undefined;
  /** Si se ofrece Probar (ir a practicarlo frente al muñeco). */
  readonly canTry?: boolean | undefined;
  /** Vuelve donde quedó: la misma pestaña, la misma página y el mismo marcador de uso. */
  readonly resume?: boolean | undefined;
  /** Encima de otra pantalla (Pausa, resultado): Volver regresa a ella. */
  readonly over?: boolean | undefined;
  /** Qué hacer al tocar Volver (por defecto, lo que se dio al crearlo). */
  readonly onClose?: (() => void) | undefined;
}

/** Lo que está escrito en la hoja derecha. */
type Reading =
  | {
      readonly kind: 'spell';
      readonly weave: Weave;
      readonly anonymous?: boolean;
      /** Lo lanzó un rival: sin descubrir, no muestra el tejido. */
      readonly foreign?: boolean;
    }
  | { readonly kind: 'combo'; readonly combo: Combo }
  /** Una seguidilla que acertaste pero todavía no aparece: su huella, sin nombre. */
  | { readonly kind: 'trace'; readonly combo: Combo }
  | { readonly kind: 'idea'; readonly element: ElementId }
  | { readonly kind: 'status'; readonly element: ElementId; readonly status: StatusId }
  /** La tríada entera, o elegir qué va en una de sus casillas. */
  | { readonly kind: 'plan' }
  /** El consejo de tu maestro tras la última partida. */
  | { readonly kind: 'counsel' }
  | { readonly kind: 'moment'; readonly moment: PlanMoment };

/** Las bolitas de un tejido, en orden: así se lee cómo se teje cada conjuro. */
export function weaveOrbs(weave: Weave): HTMLElement {
  const orbs = el('span', 'weave-orbs');
  for (const element of weave) {
    const orb = el('span', 'weave-orb');
    orb.style.setProperty('--element', colorOf(element));
    orbs.append(orb);
  }
  return orbs;
}

/** Los signos de un tejido, en orden y con su color: se distinguen también sin color. */
export function weaveGlyphs(weave: Weave, className = 'weave-glyphs'): HTMLElement {
  const glyphs = el('span', className);
  for (const element of weave) {
    const glyph = el('span', 'weave-glyph');
    glyph.style.setProperty('--element', colorOf(element));
    glyph.style.setProperty('--pigment', PAPER_INK[element]);
    glyph.innerHTML = elementIcon(element);
    glyphs.append(glyph);
  }
  return glyphs;
}

/**
 * Un párrafo del maestro: cada receta marcada `[[brasa-tormenta]]` se pinta con los signos de los
 * botones de la partida, nunca con el nombre del elemento escrito.
 */
export function withRecipes(text: string, className = 'grimoire-entry-text'): HTMLElement {
  const p = el('p', className);
  text.split(/\[\[([a-z-]+)\]\]/).forEach((part, i) => {
    if (i % 2 === 0) p.append(part);
    else p.append(weaveGlyphs(part.split('-') as ElementId[], 'weave-glyphs inline-recipe'));
  });
  return p;
}

const sameWeave = (a: Weave, b: Weave): boolean =>
  a.length === b.length && a.every((element, i) => element === b[i]);

/**
 * El Grimorio, un libro abierto: en la hoja izquierda la lista de nombres del elemento (o de los
 * combos) y en la derecha, escrita en la misma hoja, la página del que tocaste: su tejido, para
 * qué sirve, qué hace y la nota del maestro. No hay fichas encima ni filtros: se lee como un
 * libro. Lo que falta no se nombra, solo se cuenta: hay que encontrarlo tejiendo.
 */
export class GrimoireBook {
  private readonly root: HTMLElement;
  private readonly tabs: HTMLElement;
  /** La cabecera de la hoja izquierda: el sello, el elemento y cuántos llevas. */
  private readonly leafHead: HTMLElement;
  /** La lista de la hoja izquierda, que se recorre hacia abajo. */
  private readonly list: HTMLElement;
  /** El índice de la hoja: queda fijo arriba mientras la lista corre debajo. */
  private readonly index: HTMLElement;
  /** La hoja derecha: la página que se está leyendo. */
  private readonly page: HTMLElement;
  /** La pestaña abierta: un elemento o los combos. */
  private tab: Tab = 'brasa';
  private grimoire: Grimoire | null = null;
  private comboLog: ComboLog | null = null;
  /** Tu linaje: sus hechizos van primero en la pestaña de su elemento. */
  private school: School | null = null;
  private readonly editor: OwnComboEditor;
  /** Si en esta apertura se ofrece Probar. */
  private canTry = false;
  private closeHandler: () => void;
  /** Lo que se lee en la hoja derecha. */
  private reading: Reading | null = null;
  /** Los marcadores de uso que asoman por el borde izquierdo del libro. */
  private readonly uses: HTMLElement;
  /** El uso elegido (Daño, Control…): lo demás se apaga en la lista. Null: todo encendido. */
  private use: SpellIntent | null = null;
  /** Lo que se ofrece leer en esta pestaña, en orden (para elegir la primera página). */
  private readable: Reading[] = [];
  /** Tocar un paso de un combo escribe ese hechizo en la hoja derecha. */
  private readonly openStep = (spell: SpellId): void =>
    this.read({ kind: 'spell', weave: SPELL_WEAVES[spell], anonymous: true });
  /** Lo nuevo de la pestaña de combos al abrirla: se marca esa vez y queda leído. */
  private freshCombos = new Set<string>();
  /** Ir a practicar un hechizo o un combo (lo conecta quien arma el juego). */
  onTry: ((practice: Practice) => void) | null = null;
  /** Se leyó una página: el menú vuelve a contar las nuevas. */
  onRead: (() => void) | null = null;
  /** Tu historial (partidas jugadas y hechizos lanzados): de ahí salen las propuestas. */
  stats: (() => PlayerRecord) | null = null;
  /** Lo que recuerda tu maestro (su último consejo se lee en Tu tríada). */
  mentor: MentorMemory | null = null;
  private readonly advice = new AdviceMemory();
  /** El filtro de la página de elegir: qué uso se ve (null, todos) en qué momento. */
  private momentFilter: { moment: PlanMoment; use: SpellIntent | 'combo' | null } = {
    moment: 'attack',
    use: null,
  };

  constructor(
    parent: HTMLElement,
    private readonly onCloseDefault: () => void,
    private readonly rules: () => GameRules,
    private readonly plans: BattlePlans,
    private readonly seen: GrimoireSeen,
  ) {
    this.closeHandler = onCloseDefault;
    this.root = el('div', 'grimoire');
    this.root.hidden = true;
    this.root.innerHTML = `
      <section class="grimoire-book">
        <header class="grimoire-head">
          <button type="button" class="secondary grimoire-close" aria-label="Volver">${MENU_ICONS.back}</button>
          <div class="grimoire-title"><h2 data-title-art>Grimorio</h2></div>
          <nav class="grimoire-tabs"></nav>
        </header>
        <div class="grimoire-leaf">
          <header class="grimoire-leaf-head"></header>
          <nav class="grimoire-index" aria-label="Índice"></nav>
          <div class="grimoire-list"></div>
        </div>
        <nav class="grimoire-uses" aria-label="Para qué sirve"></nav>
        <article class="grimoire-page" aria-live="polite"></article>
      </section>`;
    applyTitleArt(this.root);
    parent.append(this.root);
    this.tabs = query(this.root, '.grimoire-tabs');
    this.leafHead = query(this.root, '.grimoire-leaf-head');
    this.list = query(this.root, '.grimoire-list');
    this.index = query(this.root, '.grimoire-index');
    this.list.addEventListener('scroll', () => this.markIndex(), { passive: true });
    this.page = query(this.root, '.grimoire-page');
    this.uses = query(this.root, '.grimoire-uses');
    query(this.root, '.grimoire-close').addEventListener('click', () => this.closeHandler());

    this.tabs.append(this.tabButton('plan', 'Tu Tríada', '#e8c9a0', BOOKMARK_ICON));
    for (const element of ELEMENTS) {
      const id = element.id as ElementId;
      this.tabs.append(this.tabButton(id, ELEMENT_NAMES[id], element.color, sealHtml(id)));
    }
    this.tabs.append(this.tabButton('combos', 'Combos', '#f3dfb0', COMBO_TAB_ICON));
    this.editor = new OwnComboEditor(this.root, () => this.render(true));
  }

  show(
    grimoire: Grimoire,
    comboLog: ComboLog,
    school: School | null = null,
    opening: GrimoireOpening = {},
  ): void {
    this.grimoire = grimoire;
    this.comboLog = comboLog;
    if (school && school !== this.school) this.tab = school.element;
    if (school) this.plans.seed(school, (combo) => comboLog.isUnlocked(combo));
    this.school = school;
    const spell = opening.spell;
    if (opening.tab) this.tab = opening.tab;
    else if (spell?.[0]) this.tab = spell[0];
    this.canTry = opening.canTry ?? false;
    this.closeHandler = opening.onClose ?? this.onCloseDefault;
    this.root.classList.toggle('over', opening.over ?? false);
    if (opening.resume) {
      this.render();
      this.root.hidden = false;
      return;
    }
    this.use = null;
    this.reading = spell ? { kind: 'spell', weave: spell } : null;
    const { rival, status } = opening;
    if (rival?.[0]) {
      this.tab = rival[0];
      this.reading = { kind: 'spell', weave: rival, foreign: true };
    } else if (status) {
      this.tab = status.element;
      this.reading = { kind: 'status', element: status.element, status: status.status };
    } else if (opening.counsel && this.mentor?.counsel) {
      this.tab = 'plan';
      this.reading = { kind: 'counsel' };
    }
    this.render();
    this.root.hidden = false;
  }

  get visible(): boolean {
    return !this.root.hidden;
  }

  hide(): void {
    this.root.hidden = true;
    this.freshCombos.clear();
    this.editor.hide();
  }

  private tabButton(id: Tab, name: string, color: string, icon: string): HTMLButtonElement {
    const tab = el('button', 'grimoire-tab');
    tab.type = 'button';
    tab.dataset.id = id;
    tab.setAttribute('aria-label', name);
    tab.style.setProperty('--element', color);
    tab.style.setProperty('--ribbon', ribbonUrl(id));
    tab.innerHTML = icon;
    tab.addEventListener('click', () => {
      if (this.tab === id) return;
      this.tab = id;
      this.reading = null;
      this.render();
    });
    return tab;
  }

  /** Dibuja la pestaña abierta; con `keep` la lista se queda donde estaba. */
  private render(keep = false): void {
    const grimoire = this.grimoire;
    if (!grimoire) return;
    for (const tab of this.tabs.querySelectorAll<HTMLElement>('.grimoire-tab')) {
      const id = tab.dataset.id as Tab;
      tab.classList.toggle('selected', id === this.tab);
      tab.setAttribute('aria-pressed', String(id === this.tab));
      const log = this.comboLog;
      const fresh =
        id === this.tab
          ? false
          : id === 'plan'
            ? this.planWaiting()
            : id === 'combos'
              ? COMBOS.some(
                  (c) => !c.reaction && log?.isUnlocked(c) && this.seen.isNew(comboPage(c.id)),
                )
              : ALL_WEAVES.some(
                  (w) => w[0] === id && grimoire.has(w) && this.seen.isNew(spellPage(w)),
                ) ||
                this.reactionsOf(id).some(
                  (c) => log?.isUnlocked(c) && this.seen.isNew(comboPage(c.id)),
                );
      tab.classList.toggle('fresh', fresh);
    }

    const scroll = this.list.scrollTop;
    this.list.replaceChildren();
    this.leafHead.replaceChildren();
    this.index.replaceChildren();
    this.readable = [];
    if (this.tab === 'combos') this.renderCombos(grimoire);
    else if (this.tab === 'plan') this.renderPlan(grimoire);
    else this.renderElement(this.tab, grimoire);
    this.list.scrollTop = keep ? scroll : 0;
    this.list.classList.toggle('first-draw', !keep);
    this.renderUses();
    this.applyUse(false);
    this.markIndex();

    // La primera página: la que se pidió, si no lo nuevo, si no la primera de la lista.
    const reading =
      this.reading ?? this.readable.find((r) => this.isFresh(r)) ?? this.readable[0] ?? null;
    this.writePage(reading, !keep);
  }

  /**
   * Los marcadores de uso: cinco cintas que asoman entre las hojas por el borde izquierdo del
   * libro, cada una con su signo (Daño, Control, Cura, Apoyo, Movimiento). La elegida sale un
   * poco más; las que no tienen ningún hechizo descubierto en esta pestaña quedan apagadas. En
   * combos no van.
   */
  private renderUses(): void {
    this.uses.replaceChildren();
    this.uses.hidden = this.tab === 'combos' || this.tab === 'plan';
    if (this.uses.hidden) return;
    const counts = new Map<string, number>();
    for (const line of this.list.querySelectorAll<HTMLElement>('.grimoire-line[data-intent]')) {
      const intent = line.dataset.intent ?? '';
      counts.set(intent, (counts.get(intent) ?? 0) + 1);
    }
    for (const intent of Object.keys(INTENT_NAMES) as SpellIntent[]) {
      const button = el('button', `grimoire-use intent-${intent}`);
      button.type = 'button';
      const selected = this.use === intent;
      button.classList.toggle('selected', selected);
      button.setAttribute('aria-pressed', String(selected));
      button.setAttribute('aria-label', INTENT_NAMES[intent]);
      button.title = INTENT_NAMES[intent];
      button.innerHTML = intentIcon(intent);
      button.disabled = !counts.get(intent) && !selected;
      button.addEventListener('click', () => {
        this.use = selected ? null : intent;
        this.renderUses();
        this.applyUse(true);
      });
      this.uses.append(button);
    }
  }

  /**
   * Filtra la lista por el uso elegido: quedan solo los hechizos que sirven para eso, juntos y
   * en su grupo; lo demás (la idea, los estados, lo que falta) se va hasta soltar el filtro. Al
   * elegir un uso, la lista vuelve arriba y, si lo que se lee no sirve para eso, se escribe el
   * primero que sí.
   */
  private applyUse(chosen: boolean): void {
    const use = this.tab === 'combos' || this.tab === 'plan' ? null : this.use;
    if (use) this.list.dataset.use = use;
    else delete this.list.dataset.use;
    let first: HTMLElement | null = null;
    for (const line of this.list.querySelectorAll<HTMLElement>('.grimoire-line')) {
      const on = use === null || line.dataset.intent === use;
      line.classList.toggle('off', !on);
      if (on && !first && line.dataset.reading) first = line;
    }
    for (const section of this.list.querySelectorAll<HTMLElement>('.grimoire-group')) {
      section.classList.toggle(
        'off',
        use !== null && !section.querySelector('.grimoire-line:not(.off)'),
      );
    }
    for (const item of this.index.querySelectorAll<HTMLElement>('.grimoire-index-item')) {
      const section = this.list.querySelector(`[data-index="${item.dataset.index}"]`);
      item.hidden = section?.classList.contains('off') ?? false;
    }
    if (!chosen) return;
    this.list.scrollTop = 0;
    this.markIndex();
    if (!use || !first) return;
    const current = this.reading;
    const reading = this.readable.find((r) => readingKey(r) === first.dataset.reading);
    const fits =
      current !== null &&
      current.kind === 'spell' &&
      (() => {
        const id = spellOf(current.weave);
        return id !== null && SPELL_INTENTS[id] === use;
      })();
    if (reading && !fits) this.writePage(reading, true);
  }

  private isFresh(reading: Reading): boolean {
    if (reading.kind === 'combo') return this.freshCombos.has(reading.combo.id);
    if (reading.kind !== 'spell') return false;
    return (
      (this.grimoire?.has(reading.weave) ?? false) && this.seen.isNew(spellPage(reading.weave))
    );
  }

  /** Escribe en la hoja derecha lo que se tocó en la izquierda. */
  private read(reading: Reading): void {
    this.writePage(reading, true);
  }

  private writePage(reading: Reading | null, animate: boolean): void {
    this.reading = reading;
    // La lista marca el renglón que se está leyendo.
    for (const line of this.list.querySelectorAll<HTMLElement>('.grimoire-line')) {
      const id = line.dataset.reading ?? '';
      line.classList.toggle('reading', reading !== null && id === readingKey(reading));
    }
    let entry: HTMLElement;
    if (!reading) entry = this.emptyPage();
    else if (reading.kind === 'combo') entry = this.comboEntry(reading.combo);
    else if (reading.kind === 'trace') entry = this.traceEntry(reading.combo);
    else if (reading.kind === 'idea') entry = this.ideaEntry(reading.element);
    else if (reading.kind === 'status') entry = this.statusEntry(reading.element, reading.status);
    else if (reading.kind === 'plan') entry = this.planEntry();
    else if (reading.kind === 'counsel') entry = this.counselEntry();
    else if (reading.kind === 'moment') entry = this.momentEntry(reading.moment);
    else entry = this.spellEntry(reading.weave, reading.anonymous ?? false, reading.foreign);
    if (animate) entry.classList.add('writing');
    this.page.replaceChildren(entry);
    this.page.scrollTop = 0;
  }

  /** La hoja derecha sin nada que leer todavía: qué hacer para que se escriba algo. */
  private emptyPage(): HTMLElement {
    const entry = el('div', 'grimoire-entry empty');
    const tab = this.tab;
    if (tab === 'plan') return entry;
    const text =
      tab === 'combos'
        ? this.comboLog?.tutorialDone
          ? 'Encadena hechizos en partida: cada combo que aciertas queda escrito aquí.'
          : 'El tutorial de Entrenamiento te enseña el combo de tu Linaje. Después, cada combo que aciertes queda escrito aquí.'
        : `Aún no hay nombres de ${ELEMENT_NAMES[tab]}. Teje un hechizo que empiece con ${ELEMENT_NAMES[tab]} y quedará escrito aquí.`;
    entry.append(el('p', 'grimoire-entry-text', text));
    return entry;
  }

  /**
   * La página de un hechizo: su tejido, el nombre, para qué sirve, qué hace, sus datos y la nota
   * del maestro al margen. Si todavía no lo descubres (el que te derribó, abierto desde el
   * resultado), lo dice; tocado desde un paso de combo, ni siquiera dice su nombre.
   */
  private spellEntry(weave: Weave, anonymous: boolean, foreign = false): HTMLElement {
    const entry = el('div', 'grimoire-entry');
    const spell = spellOf(weave);
    const first = weave[0] ?? 'brasa';
    entry.style.setProperty('--element', colorOf(first));
    const known = this.grimoire?.has(weave) ?? false;
    // El de un rival sin descubrir dice su nombre y cómo responderle, no cómo se teje.
    const hidden = foreign && !known;
    if (!hidden) entry.append(weaveGlyphs(weave, 'weave-glyphs grimoire-entry-weave'));
    if (!spell || (anonymous && !known)) {
      entry.append(
        el('h3', 'grimoire-entry-name unknown', 'Por descubrir'),
        el('p', 'grimoire-entry-text', 'Tejido así. Lánzalo para conocer su nombre y qué hace.'),
      );
      return entry;
    }
    if (known && this.seen.markRead([spellPage(weave)])) {
      this.onRead?.();
      // El renglón deja de estar marcado como nuevo; la cinta, cuando se cambie de pestaña.
      for (const line of this.list.querySelectorAll('.grimoire-line.fresh')) {
        if ((line as HTMLElement).dataset.reading === readingKey({ kind: 'spell', weave })) {
          line.classList.remove('fresh');
        }
      }
    }
    const intent = SPELL_INTENTS[spell];
    const role = el('p', `grimoire-entry-intent intent-${intent}`);
    role.innerHTML = intentIcon(intent);
    role.append(el('span', '', INTENT_NAMES[intent]));
    entry.append(
      el('h3', 'grimoire-entry-name', spellName(weave)),
      role,
      el('p', 'grimoire-entry-text', SPELL_DESCRIPTIONS[spell]),
      el('p', 'grimoire-entry-facts', spellFacts(spell, this.rules()).join(' · ')),
    );
    this.answerBlock(entry, weave, spell);
    // La nota que dejó al margen el maestro del primer elemento del tejido.
    const lore = SPELL_LORE[spell];
    if (lore) {
      const note = el('p', 'grimoire-entry-lore');
      const author = masterOf(first).name.split(',')[0] ?? '';
      note.append(el('q', '', lore), el('span', 'grimoire-entry-lore-author', author));
      entry.append(note);
    }
    const actions = el('div', 'grimoire-entry-actions');
    // Lo que va en tu plan se elige en la pestaña del plan: la página solo explica el hechizo.
    if (!known) {
      const note = hidden
        ? 'Te lo lanzó un rival. Su tejido se escribe aquí cuando lo descubras tú.'
        : 'Aún no lo descubres: lánzalo y quedará en tu Grimorio.';
      entry.append(el('p', 'grimoire-entry-foreign', note));
    }
    if (this.canTry) actions.append(this.tryButton({ kind: 'spell', weave }));
    if (actions.childElementCount > 0) entry.append(actions);
    return entry;
  }

  /**
   * La página de un combo: su nombre y nivel, los pasos en tinta con su nombre debajo (los
   * hechizos se tocan y se leen) y qué pasa.
   */
  private comboEntry(combo: Combo): HTMLElement {
    const entry = el('div', 'grimoire-entry combo');
    const kind = el('p', 'grimoire-entry-intent', combo.reaction ? 'Reacción' : 'Seguidilla');
    kind.append(el('span', 'grimoire-entry-level', '★'.repeat(combo.level)));
    const steps = el('div', 'grimoire-combo-steps');
    combo.steps.forEach((step, index) => {
      if (index > 0) steps.append(el('span', 'grimoire-combo-arrow', '→'));
      steps.append(this.comboStep(step));
    });
    entry.append(
      el('h3', 'grimoire-entry-name', combo.name),
      kind,
      steps,
      el('p', 'grimoire-entry-text', combo.detail),
    );
    if (combo.team)
      entry.append(el('p', 'grimoire-entry-facts', 'En equipo: un paso lo pone un aliado'));
    if (!combo.reaction) entry.append(...this.formsBlock(combo));
    // En equipo no se puede probar: frente al muñeco no hay compañero.
    if (this.canTry && !combo.team) {
      const actions = el('div', 'grimoire-entry-actions');
      actions.append(this.tryButton({ kind: 'combo', combo }));
      entry.append(actions);
    }
    return entry;
  }

  /**
   * Las formas de la idea: cuántas encontraste de cuántas hay, y cada una que hiciste con los
   * elementos que te deja libres para lo que sigue (un escudo, curarte, otra seguidilla).
   */
  private formsBlock(combo: Combo): HTMLElement[] {
    const total = comboForms(combo).length;
    const found = this.comboLog?.foundForms(combo) ?? [];
    if (total <= 1 && found.length === 0) return [];
    const label = total > 1 ? `Formas: ${found.length} de ${total}` : 'Tu forma';
    const block = el('div', 'grimoire-entry-links');
    for (const spells of found) {
      const line = el('div', 'grimoire-combo-form');
      line.append(
        spellStepsView(spells, (spell) => this.openStep(spell)),
        el('span', 'grimoire-entry-facts', freeElementsText(spells)),
      );
      block.append(line);
    }
    if (found.length < total) {
      const left = total - found.length;
      block.append(
        el(
          'p',
          'grimoire-entry-facts',
          left === 1
            ? 'Falta una forma: otro par de hechizos que hace lo mismo.'
            : `Faltan ${left} formas: otros pares de hechizos que hacen lo mismo.`,
        ),
      );
    }
    return [el('h4', 'grimoire-entry-label', label), block];
  }

  /**
   * Un paso del combo: los signos en la tinta de su elemento y, debajo, qué es. Un hechizo
   * justo se toca para leerlo; "cualquiera de" va en un círculo punteado.
   */
  private comboStep(step: ComboStep): HTMLElement {
    const ally = step.ally ? ' (aliado)' : '';
    if ('spell' in step) {
      const weave = SPELL_WEAVES[step.spell];
      const known = this.grimoire?.has(weave) ?? false;
      const button = el('button', 'grimoire-combo-step');
      button.type = 'button';
      button.append(
        weaveGlyphs(weave),
        el('span', 'grimoire-combo-caption', (known ? spellName(weave) : 'Por descubrir') + ally),
      );
      button.addEventListener('click', () => this.openStep(step.spell));
      return button;
    }
    const box = el('span', 'grimoire-combo-step free');
    const ring = el('span', 'grimoire-combo-any');
    if ('element' in step) {
      ring.style.setProperty('--pigment', PAPER_INK[step.element]);
      ring.innerHTML = elementIcon(step.element);
    }
    box.append(
      ring,
      el(
        'span',
        'grimoire-combo-caption',
        ('element' in step ? `Cualquiera de ${ELEMENT_NAMES[step.element]}` : 'Cualquiera') + ally,
      ),
    );
    return box;
  }

  /**
   * La huella de una seguidilla que acertaste una vez: los pasos que hiciste, sin su nombre, para
   * repetirlos. Con el segundo acierto en partida aparece entera y se puede llevar en el plan.
   */
  private traceEntry(combo: Combo): HTMLElement {
    const log = this.comboLog;
    const entry = el('div', 'grimoire-entry combo trace');
    if (!log) return entry;
    const hits = log.hitsOf(combo);
    const left = combo.needed - hits;
    const kind = el('p', 'grimoire-entry-intent', `Seguidilla · ${hits} de ${combo.needed}`);
    kind.append(el('span', 'grimoire-entry-level', '★'.repeat(combo.level)));
    const steps = el('div', 'grimoire-combo-steps');
    combo.steps.forEach((step, index) => {
      if (index > 0) steps.append(el('span', 'grimoire-combo-arrow', '→'));
      steps.append(this.comboStep(step));
    });
    const again = left === 1 ? 'Hazla una vez más' : `Hazla ${left} veces más`;
    entry.append(
      el('h3', 'grimoire-entry-name', 'Huella'),
      kind,
      steps,
      el(
        'p',
        'grimoire-entry-text',
        `Esto hiciste en partida. ${again} y el libro le pone nombre: ahí la puedes llevar en tu Tríada.`,
      ),
    );
    if (combo.team) {
      entry.append(el('p', 'grimoire-entry-facts', 'En equipo: un paso lo pone un aliado'));
    } else if (this.canTry) {
      const actions = el('div', 'grimoire-entry-actions');
      actions.append(this.tryButton({ kind: 'combo', combo }));
      entry.append(actions);
    }
    return entry;
  }

  /** Ir a practicarlo frente al muñeco. */
  private tryButton(practice: Practice): HTMLButtonElement {
    const button = el('button', 'grimoire-ink-button');
    button.type = 'button';
    button.innerHTML = MENU_ICONS.training;
    button.append(el('span', '', 'Probar'));
    button.setAttribute('aria-label', 'Probar frente al muñeco');
    button.addEventListener('click', () => this.onTry?.(practice));
    return button;
  }

  /** La cabecera de la hoja izquierda: el sello, el nombre y cuántos llevas. */
  private leafHeading(icon: string, name: string, count: string): void {
    const sigil = el('span', 'grimoire-leaf-sigil');
    sigil.innerHTML = icon;
    const title = el('h3', 'grimoire-leaf-name', name);
    title.append(el('span', 'grimoire-leaf-count', count));
    this.leafHead.append(sigil, title);
  }

  /** Un grupo de la lista; `index` es su nombre en el índice (por defecto, el mismo). */
  private group(name: string, note?: string, index = name): HTMLElement {
    const section = el('section', 'grimoire-group');
    section.dataset.index = index;
    section.append(el('h4', 'grimoire-group-title', name));
    if (note) section.append(el('p', 'grimoire-group-note', note));
    this.list.append(section);
    return section;
  }

  /** Un renglón de la lista: los signos del tejido, el nombre y para qué sirve. */
  private spellLine(weave: Weave): HTMLButtonElement {
    const line = el('button', 'grimoire-line');
    line.type = 'button';
    const reading: Reading = { kind: 'spell', weave };
    line.dataset.reading = readingKey(reading);
    const id = spellOf(weave);
    const name = el('span', 'grimoire-line-name', spellName(weave));
    line.append(weaveGlyphs(weave), name);
    if (id) {
      line.dataset.intent = SPELL_INTENTS[id];
      line.append(intentMark(id));
    }
    if (this.plans.momentOf(weave)) line.append(pocketMark());
    if (this.isFresh(reading)) line.classList.add('fresh');
    line.addEventListener('click', () => this.read(reading));
    this.readable.push(reading);
    return line;
  }

  private renderElement(element: ElementId, grimoire: Grimoire): void {
    this.root.style.setProperty('--element', colorOf(element));
    this.root.style.setProperty('--pigment', PAPER_INK[element]);
    const weaves = ALL_WEAVES.filter((w) => w[0] === element);
    const known = weaves.filter((w) => grimoire.has(w));
    this.leafHeading(
      sealHtml(element),
      ELEMENT_NAMES[element],
      `${known.length} de ${weaves.length}`,
    );

    // La idea del elemento abre la hoja: qué es, cómo se juega y cómo se le gana.
    const guide = ELEMENT_GUIDES[element];
    const data = ELEMENTS.find((e) => e.id === element);
    this.group('La idea', undefined, 'Idea').append(
      this.pageLine(
        { kind: 'idea', element },
        el('span', 'grimoire-line-name', data ? `${data.theme}: ${data.role.toLowerCase()}` : ''),
      ),
    );

    // Tu linaje primero: sus hechizos y Paso, aunque todavía no los lances (el tutorial los
    // enseña). Después no se repiten.
    const school = this.school?.element === element ? this.school : null;
    const listed: Weave[] = [];
    if (school) {
      const section = this.group(school.name, undefined, 'Linaje');
      for (const spell of [
        ...school.spells,
        ...(school.spells.includes('step') ? [] : ['step' as const]),
      ]) {
        const weave = SPELL_WEAVES[spell];
        listed.push(weave);
        section.append(this.spellLine(weave));
      }
    }
    const isListed = (w: Weave): boolean => listed.some((l) => sameWeave(l, w));

    for (const group of GROUPS) {
      const inGroup = weaves.filter((w) => w.length === group.length);
      if (group.length === 2) {
        this.renderRecipe(element, grimoire, isListed);
        continue;
      }
      const found = inGroup.filter((w) => grimoire.has(w) && !isListed(w));
      const left = inGroup.filter((w) => !grimoire.has(w)).length;
      if (found.length === 0 && left === 0) continue;
      // En el índice, Grandes hechizos va corto: así el índice cabe en dos líneas.
      const section = this.group(group.name, undefined, group.length === 3 ? 'Grandes' : undefined);
      for (const weave of found) section.append(this.spellLine(weave));
      if (left > 0) section.append(missingLine(left, group.length * 5));
    }

    // Los estados que sus hechizos dejan en los rivales.
    const states = this.group('Estados');
    for (const { status } of guide.statuses) {
      const name = STATUS_GUIDE[status]?.name ?? status;
      states.append(
        this.pageLine({ kind: 'status', element, status }, el('span', 'grimoire-line-name', name)),
      );
    }

    // Las reacciones donde entra el elemento, las que ya aparecieron.
    this.renderElementReactions(element);
    this.bookIndex();
  }

  /** Un renglón que abre una página que no es un hechizo (la idea, un estado). */
  private pageLine(reading: Reading, ...content: HTMLElement[]): HTMLButtonElement {
    const line = el('button', `grimoire-line page-${reading.kind}`);
    line.type = 'button';
    line.dataset.reading = readingKey(reading);
    line.append(...content);
    line.addEventListener('click', () => this.read(reading));
    this.readable.push(reading);
    return line;
  }

  /**
   * El índice de la hoja, en una línea fija arriba de la lista: el nombre de cada parte. Tocar
   * una lleva la lista hasta ella, y mientras se recorre la lista, se marca la parte en que vas.
   */
  private bookIndex(): void {
    for (const section of this.list.querySelectorAll<HTMLElement>(':scope > .grimoire-group')) {
      const name = section.dataset.index;
      if (!name) continue;
      const item = el('button', 'grimoire-index-item', name);
      item.type = 'button';
      item.dataset.index = name;
      item.addEventListener('click', () =>
        this.list.scrollTo({ top: Math.max(0, section.offsetTop - 2), behavior: 'smooth' }),
      );
      this.index.append(item);
    }
  }

  /** Marca en el índice la parte de la lista que se está viendo. */
  private markIndex(): void {
    const items = [...this.index.querySelectorAll<HTMLElement>('.grimoire-index-item')];
    if (items.length === 0) return;
    const top = this.list.scrollTop;
    const bottom = top + this.list.clientHeight >= this.list.scrollHeight - 2;
    let current: HTMLElement | null = null;
    for (const item of items) {
      if (item.hidden) continue;
      const section = this.list.querySelector<HTMLElement>(`[data-index="${item.dataset.index}"]`);
      if (!section) continue;
      if (current === null || section.offsetTop <= top + 12 || bottom) current = item;
    }
    for (const item of items) {
      const on = item === current;
      if (on === item.classList.contains('current')) continue;
      item.classList.toggle('current', on);
      if (on) {
        this.index.scrollTo({ left: Math.max(0, item.offsetLeft - 24), behavior: 'smooth' });
      }
    }
  }

  /**
   * Las reacciones del elemento: las que provoca él sobre un estado y las que provocan otros
   * sobre los estados que él deja. Solo las que ya aparecieron; el resto se cuenta.
   */
  private renderElementReactions(element: ElementId): void {
    const log = this.comboLog;
    if (!log) return;
    const related = this.reactionsOf(element);
    if (related.length === 0) return;
    const found = related.filter((c) => log.isUnlocked(c));
    // Lo nuevo queda marcado mientras la pestaña siga abierta, y ya cuenta como leído.
    for (const c of found) if (this.seen.isNew(comboPage(c.id))) this.freshCombos.add(c.id);
    if (this.seen.markRead(found.map((c) => comboPage(c.id)))) this.onRead?.();
    const section = this.group('Reacciones');
    for (const combo of found) section.append(this.comboLine(combo));
    const left = related.length - found.length;
    if (left > 0) section.append(missingLine(left, 3));
  }

  /**
   * Las reacciones donde entra un elemento: las que provoca él sobre un estado y las que
   * provocan otros sobre los estados que él deja.
   */
  private reactionsOf(element: ElementId): Combo[] {
    const mine = new Set<StatusId>(ELEMENT_GUIDES[element].statuses.map((s) => s.status));
    const rules = this.rules().interactions.combos;
    return COMBOS.filter((combo) => {
      const rule = rules.find((r) => r.id === combo.reaction);
      return rule !== undefined && (rule.element === element || mine.has(rule.status));
    });
  }

  /**
   * La idea de un elemento: qué es, cómo se juega y cómo se le gana. Cabe en la hoja.
   */
  private ideaEntry(element: ElementId): HTMLElement {
    const entry = el('div', 'grimoire-entry idea');
    const guide = ELEMENT_GUIDES[element];
    const data = ELEMENTS.find((e) => e.id === element);
    entry.append(
      el('h3', 'grimoire-entry-name', ELEMENT_NAMES[element]),
      el('p', 'grimoire-entry-intent', data?.theme ?? ''),
      el('p', 'grimoire-entry-text', guide.idea),
      el('h4', 'grimoire-entry-label', 'Cómo se juega'),
    );
    const play = el('ul', 'grimoire-entry-points');
    for (const point of guide.play) play.append(el('li', '', point));
    entry.append(
      play,
      el('h4', 'grimoire-entry-label', 'Cómo se le gana'),
      el('p', 'grimoire-entry-facts', guide.counter),
    );
    return entry;
  }

  /**
   * Un estado: qué le pasa al rival, qué hechizos del elemento lo dejan (los descubiertos se
   * tocan y se leen) y si algo reacciona sobre él.
   */
  private statusEntry(element: ElementId, status: StatusId): HTMLElement {
    const entry = el('div', 'grimoire-entry status');
    const info = STATUS_GUIDE[status];
    entry.append(
      el('h3', 'grimoire-entry-name', info?.name ?? status),
      el('p', 'grimoire-entry-intent', 'Estado'),
      el('p', 'grimoire-entry-text', info?.text ?? ''),
    );
    const spells = ELEMENT_GUIDES[element].statuses.find((s) => s.status === status)?.spells ?? [];
    const known = spells.filter((spell) => this.grimoire?.has(SPELL_WEAVES[spell]));
    entry.append(el('h4', 'grimoire-entry-label', 'Lo dejan'));
    const list = el('div', 'grimoire-entry-links');
    for (const spell of known) {
      const weave = SPELL_WEAVES[spell];
      const link = el('button', 'grimoire-ink-button grimoire-entry-link');
      link.type = 'button';
      link.append(weaveGlyphs(weave), el('span', '', spellName(weave)));
      link.addEventListener('click', () => this.read({ kind: 'spell', weave }));
      list.append(link);
    }
    const left = spells.length - known.length;
    if (left > 0) {
      list.append(
        el(
          'span',
          'grimoire-entry-facts',
          left === 1 ? 'Un hechizo por descubrir' : `${left} hechizos por descubrir`,
        ),
      );
    }
    entry.append(list);
    // Lo que reacciona sobre este estado: con nombre si ya apareció, si no solo que existe.
    const reactions = this.rules().interactions.combos.filter((r) => r.status === status);
    if (reactions.length > 0) {
      const log = this.comboLog;
      const names = COMBOS.filter(
        (c) => c.reaction && reactions.some((r) => r.id === c.reaction) && log?.isUnlocked(c),
      ).map((c) => c.name);
      entry.append(
        el(
          'p',
          'grimoire-entry-facts',
          names.length > 0
            ? `Reacciona: ${names.join(', ')}.`
            : 'Otro elemento encima reacciona. Descúbrelo en partida.',
        ),
      );
    }
    this.escapeBlock(entry, status);
    return entry;
  }

  /**
   * Cómo responderle a un hechizo: qué hacer cuando te lo lanzan (lo dice la prueba con las
   * reglas reales) y qué estados deja, que se tocan para leer cómo salir de ellos.
   */
  private answerBlock(entry: HTMLElement, weave: Weave, spell: SpellId): void {
    const answer = spellAnswer(this.rules(), weave);
    const left = statusesLeftBy(spell);
    if (!answer && left.length === 0) return;
    entry.append(el('h4', 'grimoire-entry-label', 'Cómo responderle'));
    if (answer) entry.append(el('p', 'grimoire-entry-answer', answer));
    if (left.length === 0) return;
    const element = weave[0] ?? 'brasa';
    const links = el('div', 'grimoire-entry-links');
    links.append(el('span', 'grimoire-entry-facts', 'Deja'));
    for (const status of left) {
      const link = el('button', 'grimoire-ink-button grimoire-entry-link');
      link.type = 'button';
      link.append(el('span', '', STATUS_GUIDE[status]?.name ?? status));
      link.addEventListener('click', () => this.read({ kind: 'status', element, status }));
      links.append(link);
    }
    entry.append(links);
  }

  /**
   * Cómo salir de un estado con lo que sabes: qué te deja hacer y cuáles de tus hechizos te
   * sacan o te curan, probados con las reglas reales.
   */
  private escapeBlock(entry: HTMLElement, status: StatusId): void {
    const known = ALL_WEAVES.filter((w) => this.grimoire?.has(w));
    const way = escapeFrom(this.rules(), status, known);
    const lines: HTMLElement[] = [];
    if (way.mode === 'stuck') lines.push(el('p', 'grimoire-entry-answer', ESCAPE_TEXT.stuck));
    if (way.mode === 'silent') lines.push(el('p', 'grimoire-entry-answer', ESCAPE_TEXT.silent));
    if (way.mode === 'rooted' || way.mode === 'slowed') {
      lines.push(el('p', 'grimoire-entry-answer', ESCAPE_TEXT[way.mode]));
      lines.push(
        way.escapes.length > 0
          ? this.spellLinks(ESCAPE_TEXT.escapes, way.escapes)
          : el('p', 'grimoire-entry-facts', ESCAPE_TEXT.noEscape),
      );
    }
    if (way.blocked.length > 0) {
      const names = way.blocked.map((w) => spellName(w)).join(', ');
      lines.push(el('p', 'grimoire-entry-answer', ESCAPE_TEXT.blocked.replace('{spells}', names)));
    }
    if (way.heals.length > 0) lines.push(this.spellLinks(ESCAPE_TEXT.heals, way.heals));
    if (lines.length === 0) return;
    entry.append(el('h4', 'grimoire-entry-label', 'Cómo salir'), ...lines);
  }

  /**
   * La cinta de tu tríada: arriba, cuál de las tres llevas; abajo, sus tres casillas (sin rol).
   * Tocar una escribe a la derecha qué puedes poner ahí.
   */
  private renderPlan(grimoire: Grimoire): void {
    this.root.style.setProperty('--element', '#b9783e');
    this.root.style.setProperty('--pigment', PLAN_INK);
    this.leafHeading(BOOKMARK_ICON, 'Tu Tríada', 'lo que llevas a la partida');
    for (let i = 0; i < PLAN_COUNT; i++) {
      const item = el('button', 'grimoire-index-item', `Tríada ${i + 1}`);
      item.type = 'button';
      item.classList.toggle('chosen', i === this.plans.activeIndex);
      item.setAttribute('aria-pressed', String(i === this.plans.activeIndex));
      item.addEventListener('click', () => {
        this.plans.choose(i);
        this.reading = { kind: 'plan' };
        this.render(true);
      });
      this.index.append(item);
    }
    // La página de la tríada entera va primero: es la que se escribe al abrir la cinta.
    this.readable.push({ kind: 'plan' });
    const plan = this.plans.active;
    const section = this.group('Tus tres casillas', undefined, '');
    for (const moment of PLAN_MOMENTS) {
      const reading: Reading = { kind: 'moment', moment };
      const line = el('button', 'grimoire-line page-moment');
      line.type = 'button';
      line.dataset.reading = readingKey(reading);
      line.append(...this.slotView(plan[moment], grimoire));
      line.addEventListener('click', () => this.read(reading));
      this.readable.push(reading);
      section.append(line);
    }
    const counsel = this.mentor?.counsel;
    if (counsel) {
      const said = this.group('Tu maestro', undefined, '');
      const reading: Reading = { kind: 'counsel' };
      const line = el('button', 'grimoire-line page-counsel');
      line.type = 'button';
      line.dataset.reading = readingKey(reading);
      line.append(el('span', 'grimoire-line-name', counsel.line));
      line.addEventListener('click', () => this.read(reading));
      this.readable.push(reading);
      said.append(line);
    }
  }

  /**
   * El consejo de tu maestro tras la última partida: lo que vio (con los números), por qué te
   * conviene y qué hacer. Si es una sinergia, se puede probar en tu tríada; si habla de un
   * hechizo o una seguidilla, se toca para leerlo.
   */
  private counselEntry(): HTMLElement {
    const entry = el('div', 'grimoire-entry counsel');
    const counsel = this.mentor?.counsel;
    if (!counsel) return entry;
    const master = masterOf(counsel.master);
    const opener = el('p', 'grimoire-entry-lore');
    opener.append(
      el('q', '', counsel.opener),
      el('span', 'grimoire-entry-lore-author', master.name.split(',')[0] ?? ''),
    );
    entry.append(
      el('h3', 'grimoire-entry-name', counsel.line),
      el('p', 'grimoire-entry-intent', `${master.name}, tras tu última partida`),
      opener,
      el('h4', 'grimoire-entry-label', 'Lo que vi'),
      withRecipes(counsel.saw),
      el('h4', 'grimoire-entry-label', 'Recomendación'),
      withRecipes(counsel.why),
      el('h4', 'grimoire-entry-label', 'Qué hacer'),
      withRecipes(counsel.todo),
    );
    const links = el('div', 'grimoire-entry-links');
    const weave = counsel.spell ? ALL_WEAVES.find((w) => weaveKey(w) === counsel.spell) : null;
    if (weave && this.grimoire?.has(weave)) {
      const link = el('button', 'grimoire-ink-button grimoire-entry-link');
      link.type = 'button';
      link.append(weaveGlyphs(weave), el('span', '', spellName(weave)));
      link.addEventListener('click', () => this.read({ kind: 'spell', weave }));
      links.append(link);
    }
    const combo = counsel.combo ? COMBOS.find((c) => c.id === counsel.combo) : null;
    if (combo) {
      const link = el('button', 'grimoire-ink-button grimoire-entry-link');
      link.type = 'button';
      link.append(el('span', '', combo.name), comboTrail(combo));
      link.addEventListener('click', () => this.read({ kind: 'combo', combo }));
      links.append(link);
    }
    const trial = counsel.trial;
    const tried = trial ? ALL_WEAVES.find((w) => weaveKey(w) === trial.weave) : null;
    if (trial && tried && !this.plans.trial && this.plans.momentOf(tried) === null) {
      const go = el('button', 'grimoire-ink-button grimoire-entry-link', 'Probarlo en mi Tríada');
      go.type = 'button';
      go.addEventListener('click', () => {
        this.plans.startTrial(trial.moment, tried, this.played());
        this.reading = { kind: 'plan' };
        this.render(true);
      });
      links.append(go);
    }
    if (links.childElementCount > 0) entry.append(links);
    return entry;
  }

  /** Lo que hay en una casilla de la tríada, como se lee en un renglón. */
  private slotView(slot: PlanSlot | null, grimoire: Grimoire): HTMLElement[] {
    if (!slot) return [el('span', 'grimoire-line-name empty', 'Casilla libre: elige qué va aquí')];
    if (slot.kind === 'combo') {
      return [el('span', 'grimoire-line-name', slot.combo.name), comboTrail(slot.combo)];
    }
    const id = spellOf(slot.weave);
    const known = grimoire.has(slot.weave);
    const out: HTMLElement[] = [
      weaveGlyphs(slot.weave),
      el('span', 'grimoire-line-name', known ? spellName(slot.weave) : 'Por descubrir'),
    ];
    if (id) out.push(intentMark(id));
    return out;
  }

  /**
   * La página de la tríada: el estilo que el libro lee en ella, sus notas, lo que propone y lo
   * que llevas (cada uno se toca para leerlo).
   */
  private planEntry(): HTMLElement {
    const entry = el('div', 'grimoire-entry plan');
    const plan = this.plans.active;
    const style = triadStyle(plan);
    entry.append(
      el('h3', 'grimoire-entry-name', `Tríada ${this.plans.activeIndex + 1}`),
      el(
        'p',
        'grimoire-entry-intent',
        style ? `Tu estilo: ${style}` : 'Lo que llevas a la partida',
      ),
    );
    this.planNotes(entry);
    this.planProposal(entry);
    entry.append(el('h4', 'grimoire-entry-label', 'Lo que llevas'));
    for (const moment of PLAN_MOMENTS) {
      const slot = plan[moment];
      if (!slot) {
        const free = el('button', 'grimoire-ink-button grimoire-entry-link', 'Casilla libre');
        free.type = 'button';
        free.addEventListener('click', () => this.read({ kind: 'moment', moment }));
        entry.append(free);
        continue;
      }
      const link = el('button', 'grimoire-ink-button grimoire-entry-link');
      link.type = 'button';
      if (slot.kind === 'spell') {
        link.append(weaveGlyphs(slot.weave), el('span', '', spellName(slot.weave)));
        link.addEventListener('click', () => this.read({ kind: 'spell', weave: slot.weave }));
      } else {
        link.append(el('span', '', slot.combo.name), comboTrail(slot.combo));
        link.addEventListener('click', () => this.read({ kind: 'combo', combo: slot.combo }));
      }
      entry.append(link);
    }
    entry.append(
      el(
        'p',
        'grimoire-entry-facts',
        'Se ve en partida bajo tu vida, con la receta de cada uno, para tejerla sin pensar.',
      ),
    );
    return entry;
  }

  /**
   * El libro lee tu tríada: hasta tres notas de una línea. Tocar una lleva a lo que la arregla
   * (la casilla a cambiar) o a la seguidilla que nombra.
   */
  private planNotes(entry: HTMLElement): void {
    const log = this.comboLog;
    const notes = readPlan(this.plans.active, this.rules(), (c) => log?.isUnlocked(c) ?? false);
    entry.append(el('h4', 'grimoire-entry-label', 'El libro lee tu Tríada'));
    const list = el('div', 'grimoire-plan-notes');
    for (const note of notes) {
      const { moment, combo } = note;
      const target: Reading | null = moment
        ? { kind: 'moment', moment }
        : combo
          ? { kind: 'combo', combo }
          : null;
      const line = el(target ? 'button' : 'p', `grimoire-plan-note ${note.kind}`, note.text);
      if (target && line instanceof HTMLButtonElement) {
        line.type = 'button';
        line.addEventListener('click', () => this.read(target));
      }
      list.append(line);
    }
    entry.append(list);
  }

  /** Cuántas partidas llevas (el entrenamiento no cuenta). */
  private played(): number {
    return this.stats?.().played ?? 0;
  }

  /** Lo que hiciste a prueba ya pasó por una partida: toca preguntar. */
  private trialDue(): boolean {
    const trial = this.plans.trial;
    return trial !== null && this.played() > trial.played;
  }

  /** La propuesta de ahora, si hay una (y nada a prueba). */
  private proposal(): PlanAdvice | null {
    const grimoire = this.grimoire;
    if (!grimoire || this.plans.trial) return null;
    const rules = this.rules();
    return adviseOne({
      plan: this.plans.active,
      known: ALL_WEAVES.filter((w) => grimoire.has(w)),
      jobOf: (w) => spellJob(rules, w),
      casts: this.stats?.().spells ?? {},
      dismissed: (key) => this.advice.isDismissed(key),
      takenOut: (w) => this.plans.wasTakenOut(w),
      rules,
    });
  }

  /**
   * Una seguidilla que ya conoces y no está en tu tríada: si te queda una casilla libre, el libro
   * pregunta si la llevas. Las de equipo no: piden un aliado.
   */
  private comboProposal(): Combo | null {
    const log = this.comboLog;
    const plan = this.plans.active;
    if (!log || this.plans.trial || !this.freeSlot()) return null;
    const inPlan = (c: Combo): boolean =>
      PLAN_MOMENTS.some((m) => {
        const slot = plan[m];
        return slot?.kind === 'combo' && slot.combo.id === c.id;
      });
    return (
      COMBOS.filter(
        (c) =>
          !c.reaction &&
          !c.team &&
          log.isUnlocked(c) &&
          !inPlan(c) &&
          !this.advice.isDismissed(`combo:${c.id}`),
      ).sort((a, b) => a.level - b.level)[0] ?? null
    );
  }

  /** La primera casilla libre de la tríada que llevas, si hay. */
  private freeSlot(): PlanMoment | null {
    const plan = this.plans.active;
    return PLAN_MOMENTS.find((m) => !plan[m]) ?? null;
  }

  /** La gota de lacre en la cinta de la tríada: una pregunta pendiente o una propuesta sin leer. */
  private planWaiting(): boolean {
    if (this.trialDue()) return true;
    const combo = this.comboProposal();
    if (combo) return !this.advice.isSeen(`combo:${combo.id}`);
    const advice = this.proposal();
    return advice !== null && !this.advice.isSeen(advice.key);
  }

  /**
   * Lo que el libro propone, una cosa a la vez: probar un hechizo en tu tríada. Si ya lo probaste
   * en una partida, pregunta si te lo quedas; mientras no, dice qué está a prueba.
   */
  private planProposal(entry: HTMLElement): void {
    const trial = this.plans.trial;
    const buttons = el('div', 'grimoire-entry-links');
    const button = (label: string, act: () => void): void => {
      const b = el('button', 'grimoire-ink-button grimoire-entry-link', label);
      b.type = 'button';
      b.addEventListener('click', () => {
        act();
        this.reading = { kind: 'plan' };
        this.render(true);
      });
      buttons.append(b);
    };
    const beforeName = (): string | null => {
      const slot = trial?.before;
      if (!slot) return null;
      return slot.kind === 'spell' ? spellName(slot.weave) : slot.combo.name;
    };
    const before = (): string => {
      const name = beforeName();
      return name ? `Vuelve ${name}` : 'Dejar la casilla libre';
    };
    const tried = (): string => {
      const name = beforeName();
      return trial ? `${spellName(trial.weave)}${name ? ` en lugar de ${name}` : ''}` : '';
    };
    if (trial && this.trialDue()) {
      entry.append(
        el('h4', 'grimoire-entry-label', 'El libro pregunta'),
        el('p', 'grimoire-plan-note advice', `Probaste ${tried()}. ¿Te lo quedas?`),
      );
      button('Me lo quedo', () => this.plans.keepTrial());
      button(before(), () => this.plans.undoTrial());
      entry.append(buttons);
      return;
    }
    if (trial) {
      entry.append(
        el('p', 'grimoire-plan-note trial', `A prueba en tu próxima partida: ${tried()}.`),
      );
      button('Dejarlo como estaba', () => this.plans.undoTrial());
      entry.append(buttons);
      return;
    }
    const combo = this.comboProposal();
    if (combo) {
      const key = `combo:${combo.id}`;
      this.advice.markSeen(key);
      const read = el(
        'button',
        'grimoire-plan-note advice',
        `Ya conoces ${combo.name}: ¿la llevas en tu Tríada?`,
      );
      read.type = 'button';
      read.addEventListener('click', () => this.read({ kind: 'combo', combo }));
      entry.append(el('h4', 'grimoire-entry-label', 'El libro propone'), read);
      button('Llevarla', () => {
        const free = this.freeSlot();
        if (free) this.plans.set(free, { kind: 'combo', combo });
      });
      button('No, gracias', () => this.advice.dismiss(key));
      entry.append(buttons);
      return;
    }
    const advice = this.proposal();
    if (!advice) return;
    this.advice.markSeen(advice.key);
    const read = el('button', 'grimoire-plan-note advice', advice.text);
    read.type = 'button';
    read.addEventListener('click', () => this.read({ kind: 'spell', weave: advice.weave }));
    entry.append(el('h4', 'grimoire-entry-label', 'El libro propone'), read);
    button(`Probar en lugar de ${spellName(advice.instead)}`, () => {
      // Probada, no vuelve a proponerse: después de la partida se decide si queda.
      this.advice.dismiss(advice.key);
      this.plans.startTrial(advice.moment, advice.weave, this.played());
    });
    button('No, gracias', () => this.advice.dismiss(advice.key));
    entry.append(buttons);
  }

  /**
   * Elegir qué va en una casilla: lo que hay ahora y todo lo tuyo (hechizos por uso y tus
   * seguidillas), con un filtro por tipo. Tocar uno lo pone.
   */
  private momentEntry(moment: PlanMoment): HTMLElement {
    const entry = el('div', 'grimoire-entry moment');
    const current = this.plans.active[moment];
    const name = !current
      ? null
      : current.kind === 'spell'
        ? spellName(current.weave)
        : current.combo.name;
    entry.append(
      el('h3', 'grimoire-entry-name', name ? `En lugar de ${name}` : 'Casilla libre'),
      el('p', 'grimoire-entry-text', 'Elige un hechizo o una seguidilla que conozcas.'),
    );
    if (current) {
      const clear = el('button', 'grimoire-ink-button', 'Dejar la casilla libre');
      clear.type = 'button';
      clear.addEventListener('click', () => this.putInPlan(moment, null));
      entry.append(clear);
    }
    const intents = Object.keys(INTENT_NAMES) as SpellIntent[];
    const log = this.comboLog;
    const chains = log ? COMBOS.filter((c) => !c.reaction && !c.team && log.isUnlocked(c)) : [];
    // De lo simple a lo grande: primero los de un elemento, al final los de tres.
    const order = new Map(ALL_WEAVES.map((w, i) => [weaveKey(w), i]));
    const fits = ALL_WEAVES.filter((w) => {
      const id = spellOf(w);
      return id !== null && this.grimoire?.has(w) && intents.includes(SPELL_INTENTS[id]);
    }).sort(
      (a, b) =>
        a.length - b.length || (order.get(weaveKey(a)) ?? 0) - (order.get(weaveKey(b)) ?? 0),
    );
    const of = (intent: SpellIntent): Weave[] =>
      fits.filter((w) => {
        const id = spellOf(w);
        return id !== null && SPELL_INTENTS[id] === intent;
      });

    // El filtro: Todo, cada uso y tus seguidillas, con cuántos hay de cada uno.
    if (this.momentFilter.moment !== moment) this.momentFilter = { moment, use: null };
    const use = this.momentFilter.use;
    const filters = el('div', 'grimoire-plan-filter');
    const filter = (value: SpellIntent | 'combo' | null, label: string, count: number): void => {
      if (value !== null && count === 0) return;
      const b = el('button', 'grimoire-plan-filter-item');
      b.type = 'button';
      // Los usos van solo con su signo (son cinco: con palabras no caben en una línea).
      if (value && value !== 'combo') {
        b.classList.add(`intent-${value}`);
        b.innerHTML = intentIcon(value);
        b.setAttribute('aria-label', `${label}: ${count}`);
        b.title = label;
      } else b.append(el('span', '', label));
      b.append(el('span', 'grimoire-plan-filter-count', String(count)));
      const on = use === value;
      b.classList.toggle('chosen', on);
      b.setAttribute('aria-pressed', String(on));
      b.addEventListener('click', () => {
        this.momentFilter = { moment, use: value };
        this.writePage({ kind: 'moment', moment }, false);
      });
      filters.append(b);
    };
    filter(null, 'Todo', fits.length + chains.length);
    for (const intent of intents) filter(intent, INTENT_NAMES[intent], of(intent).length);
    filter('combo', 'Seguidillas', chains.length);
    entry.append(filters);

    if (fits.length === 0 && chains.length === 0) {
      entry.append(el('p', 'grimoire-entry-facts', 'Todavía ninguno: descúbrelos en partida.'));
    }
    const rules = this.rules();
    for (const intent of intents) {
      if (use !== null && use !== intent) continue;
      const weaves = of(intent);
      if (weaves.length === 0) continue;
      entry.append(el('h4', 'grimoire-entry-label', INTENT_NAMES[intent]));
      const list = el('div', 'grimoire-plan-options');
      for (const weave of weaves) {
        const id = spellOf(weave);
        if (!id) continue;
        const option = el('button', 'grimoire-plan-option');
        option.type = 'button';
        option.classList.toggle(
          'inside',
          current?.kind === 'spell' && sameWeave(current.weave, weave),
        );
        // Lo justo para comparar: daño o alcance y cuánto tarda en salir.
        const facts = spellFacts(id, rules)
          .filter((f) => !f.startsWith('Dura'))
          .slice(-3)
          .join(' · ');
        option.append(
          weaveGlyphs(weave),
          el('span', 'grimoire-plan-option-name', spellName(weave)),
          el('span', 'grimoire-plan-option-facts', facts),
        );
        option.addEventListener('click', () => this.putInPlan(moment, { kind: 'spell', weave }));
        list.append(option);
      }
      entry.append(list);
    }
    if (use !== null && use !== 'combo') return entry;
    if (chains.length > 0) {
      entry.append(el('h4', 'grimoire-entry-label', 'Tus seguidillas'));
      const combos = el('div', 'grimoire-entry-links');
      for (const combo of chains) {
        const link = el('button', 'grimoire-ink-button grimoire-entry-link');
        link.type = 'button';
        link.classList.toggle('inside', current?.kind === 'combo' && current.combo.id === combo.id);
        link.append(el('span', '', combo.name), comboTrail(combo));
        link.addEventListener('click', () => this.putInPlan(moment, { kind: 'combo', combo }));
        combos.append(link);
      }
      entry.append(combos);
    }
    return entry;
  }

  /** Pone algo en una casilla de la tríada y vuelve a su página. */
  private putInPlan(moment: PlanMoment, slot: PlanSlot | null): void {
    // Un mismo hechizo no va en dos casillas: se mueve a la nueva.
    if (slot?.kind === 'spell') {
      const before = this.plans.momentOf(slot.weave);
      if (before && before !== moment) this.plans.set(before, null);
    }
    this.plans.set(moment, slot);
    this.reading = { kind: 'plan' };
    this.render(true);
  }

  /** Hechizos que se tocan para leerlos, detrás de una palabra ("Te sacan:"). */
  private spellLinks(label: string, weaves: readonly Weave[]): HTMLElement {
    const links = el('div', 'grimoire-entry-links');
    links.append(el('span', 'grimoire-entry-facts', label));
    for (const weave of weaves) {
      const link = el('button', 'grimoire-ink-button grimoire-entry-link');
      link.type = 'button';
      link.append(weaveGlyphs(weave), el('span', '', spellName(weave)));
      link.addEventListener('click', () => this.read({ kind: 'spell', weave }));
      links.append(link);
    }
    return links;
  }

  /**
   * Los cinco de dos elementos que empiezan con este, siempre a la vista: el segundo elemento
   * dice qué hace, así se aprende la regla. Los que no descubriste muestran su tejido y qué hace,
   * pero no su nombre: el nombre se gana lanzándolo.
   */
  private renderRecipe(
    first: ElementId,
    grimoire: Grimoire,
    isListed: (w: Weave) => boolean,
  ): void {
    const weaves = ELEMENTS.map((e): Weave => [first, e.id as ElementId]).filter(
      (w) => !isListed(w),
    );
    if (weaves.length === 0) return;
    const section = this.group('Dos elementos', RECIPE_RULE);
    for (const weave of weaves) {
      if (grimoire.has(weave)) {
        section.append(this.spellLine(weave));
        continue;
      }
      const second = weave[1] as ElementId;
      const line = el('p', 'grimoire-line unknown');
      const role = el('span', 'grimoire-line-role', SECOND_ELEMENT_ROLES[second].verb);
      role.style.setProperty('--second', PAPER_INK[second]);
      line.append(weaveGlyphs(weave), role);
      section.append(line);
    }
  }

  /**
   * Las seguidillas que ya aparecieron, cuántas faltan y Mis combos. Las reacciones viven en la
   * hoja de cada elemento, junto a los estados que las provocan.
   */
  private renderCombos(grimoire: Grimoire): void {
    const log = this.comboLog;
    if (!log) return;
    this.root.style.setProperty('--element', '#c99a3a');
    this.root.style.setProperty('--pigment', COMBO_INK);
    const chains = COMBOS.filter((c) => !c.reaction);
    const unlocked = chains.filter((c) => log.isUnlocked(c));
    this.leafHeading(COMBO_TAB_ICON, 'Combos', `${unlocked.length} de ${chains.length}`);
    // Lo nuevo queda marcado mientras la pestaña siga abierta, y ya cuenta como leído.
    for (const c of unlocked) if (this.seen.isNew(comboPage(c.id))) this.freshCombos.add(c.id);
    if (this.seen.markRead(unlocked.map((c) => comboPage(c.id)))) this.onRead?.();
    // Las huellas van primero: es lo que falta por descubrir y ya empezaste.
    const traces = log.traces;
    if (traces.length > 0) {
      const section = this.group('Huellas', 'Seguidillas que te salieron una vez: repítelas');
      for (const combo of traces) section.append(this.traceLine(combo, log));
    }
    this.comboGroup(
      'Seguidillas',
      [...unlocked].sort((a, b) => a.level - b.level),
      chains.length - unlocked.length,
      'Dos hechizos que se ayudan: el segundo no repite elementos del primero',
    );

    const own = this.group('Mis combos');
    for (const combo of log.ownCombos) own.append(this.ownLine(combo, log, grimoire));
    const add = el('button', 'grimoire-line grimoire-add', '+ Anotar un combo');
    add.type = 'button';
    add.addEventListener('click', () => this.editor.open(log, grimoire, null));
    own.append(add);
  }

  private comboGroup(name: string, combos: readonly Combo[], left = 0, note?: string): void {
    if (combos.length === 0 && left === 0) return;
    const section = this.group(name, note);
    for (const combo of combos) section.append(this.comboLine(combo));
    if (left > 0) section.append(missingLine(left, 2));
  }

  private traceLine(combo: Combo, log: ComboLog): HTMLButtonElement {
    const line = el('button', 'grimoire-line combo trace');
    line.type = 'button';
    const reading: Reading = { kind: 'trace', combo };
    line.dataset.reading = readingKey(reading);
    line.append(
      el('span', 'grimoire-line-name', `Huella · ${log.hitsOf(combo)} de ${combo.needed}`),
      comboTrail(combo),
    );
    line.addEventListener('click', () => this.read(reading));
    this.readable.push(reading);
    return line;
  }

  private comboLine(combo: Combo): HTMLButtonElement {
    const line = el('button', 'grimoire-line combo');
    line.type = 'button';
    const reading: Reading = { kind: 'combo', combo };
    line.dataset.reading = readingKey(reading);
    line.append(el('span', 'grimoire-line-name', combo.name), comboTrail(combo));
    if (this.freshCombos.has(combo.id)) line.classList.add('fresh');
    line.addEventListener('click', () => this.read(reading));
    this.readable.push(reading);
    return line;
  }

  /** Un combo tuyo: se abre para editarlo. */
  private ownLine(combo: OwnCombo, log: ComboLog, grimoire: Grimoire): HTMLElement {
    const line = el('button', 'grimoire-line own');
    line.type = 'button';
    line.append(el('span', 'grimoire-line-name', combo.name), spellStepsView(combo.steps));
    line.addEventListener('click', () => this.editor.open(log, grimoire, combo));
    return line;
  }
}

/** Los elementos que una forma no usa: los que quedan listos para el hechizo que sigue. */
function freeElementsText(spells: readonly SpellId[]): string {
  const used = new Set(spells.flatMap((spell) => SPELL_WEAVES[spell]));
  const free = (Object.keys(ELEMENT_NAMES) as ElementId[]).filter((e) => !used.has(e));
  if (free.length === 0) return 'No deja elementos libres';
  const names = free.map((e) => ELEMENT_NAMES[e]);
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} y ${names.at(-1)}`;
  return `Deja libre: ${list}`;
}

function readingKey(reading: Reading): string {
  switch (reading.kind) {
    case 'combo':
      return `c:${reading.combo.id}`;
    case 'trace':
      return `t:${reading.combo.id}`;
    case 'idea':
      return `i:${reading.element}`;
    case 'status':
      return `e:${reading.status}`;
    case 'plan':
      return 'p:';
    case 'counsel':
      return 'k:';
    case 'moment':
      return `m:${reading.moment}`;
    default:
      return `s:${reading.weave.join('-')}`;
  }
}

/**
 * Los pasos de un combo en el renglón, chicos: el primer elemento de cada paso (o un círculo
 * punteado si vale cualquiera), para ver de un vistazo qué colores lleva.
 */
function comboTrail(combo: Combo): HTMLElement {
  const trail = el('span', 'grimoire-combo-trail');
  combo.steps.forEach((step, index) => {
    if (index > 0) trail.append(el('span', 'grimoire-combo-arrow', '›'));
    const element =
      'spell' in step ? SPELL_WEAVES[step.spell][0] : 'element' in step ? step.element : null;
    const mark = el('span', element ? 'weave-glyph' : 'weave-glyph any');
    if (element) {
      mark.style.setProperty('--pigment', PAPER_INK[element]);
      mark.innerHTML = elementIcon(element);
    }
    trail.append(mark);
  });
  return trail;
}

/** La marca de un hechizo que va en el bolsillo. */
function pocketMark(): HTMLElement {
  const mark = el('span', 'grimoire-pocket-mark');
  mark.innerHTML = BOOKMARK_ICON;
  mark.setAttribute('aria-label', 'En tu Tríada');
  return mark;
}
