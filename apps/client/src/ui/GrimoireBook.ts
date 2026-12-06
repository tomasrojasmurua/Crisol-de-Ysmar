import {
  ALL_WEAVES,
  COMBOS,
  type Combo,
  ELEMENT_GUIDES,
  ELEMENTS,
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
import type { ComboLog, OwnCombo } from '../game/ComboLog';
import type { Grimoire } from '../game/Grimoire';
import { comboPage, type GrimoireSeen, spellPage } from '../game/GrimoireSeen';
import { POCKET_SIZE, type Pocket } from '../game/Pocket';
import { comboStepsView, spellStepsView } from './comboSteps';
import { el, query } from './dom';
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
  tormenta: '#1a5f9c',
  marea: '#1c3c96',
  raiz: '#2f6a22',
  umbra: '#61309f',
};

const colorOf = (id: ElementId): string => ELEMENTS.find((e) => e.id === id)?.color ?? '#fff';

export type GrimoireTab = ElementId | 'combos';
type Tab = GrimoireTab;

/** Dónde y cómo se abre el Grimorio. */
export interface GrimoireOpening {
  /** La pestaña con que abre (sin ella: la del linaje, o la última que viste). */
  readonly tab?: Tab | undefined;
  /** Abre directo la página de este hechizo (aunque no lo hayas descubierto). */
  readonly spell?: Weave | undefined;
  /** Si se ofrece Probar (ir a practicarlo frente al muñeco). */
  readonly canTry?: boolean | undefined;
  /** Encima de otra pantalla (Pausa, resultado): Volver regresa a ella. */
  readonly over?: boolean | undefined;
  /** Qué hacer al tocar Volver (por defecto, lo que se dio al crearlo). */
  readonly onClose?: (() => void) | undefined;
}

/** Lo que está escrito en la hoja derecha. */
type Reading =
  | { readonly kind: 'spell'; readonly weave: Weave; readonly anonymous?: boolean }
  | { readonly kind: 'combo'; readonly combo: Combo }
  | { readonly kind: 'idea'; readonly element: ElementId }
  | { readonly kind: 'status'; readonly element: ElementId; readonly status: StatusId };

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

  constructor(
    parent: HTMLElement,
    private readonly onCloseDefault: () => void,
    private readonly rules: () => GameRules,
    private readonly pocket: Pocket,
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
    this.page = query(this.root, '.grimoire-page');
    this.uses = query(this.root, '.grimoire-uses');
    query(this.root, '.grimoire-close').addEventListener('click', () => this.closeHandler());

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
    this.school = school;
    const spell = opening.spell;
    if (opening.tab) this.tab = opening.tab;
    else if (spell?.[0]) this.tab = spell[0];
    this.canTry = opening.canTry ?? false;
    this.use = null;
    this.closeHandler = opening.onClose ?? this.onCloseDefault;
    this.root.classList.toggle('over', opening.over ?? false);
    this.reading = spell ? { kind: 'spell', weave: spell } : null;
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
          : id === 'combos'
            ? COMBOS.some((c) => log?.isUnlocked(c) && this.seen.isNew(comboPage(c.id)))
            : ALL_WEAVES.some(
                (w) => w[0] === id && grimoire.has(w) && this.seen.isNew(spellPage(w)),
              );
      tab.classList.toggle('fresh', fresh);
    }

    const scroll = this.list.scrollTop;
    this.list.replaceChildren();
    this.leafHead.replaceChildren();
    this.readable = [];
    if (this.tab === 'combos') this.renderCombos(grimoire);
    else this.renderElement(this.tab, grimoire);
    this.list.scrollTop = keep ? scroll : 0;
    this.list.classList.toggle('first-draw', !keep);
    this.renderUses();
    this.applyUse(false);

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
    this.uses.hidden = this.tab === 'combos';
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
   * Apaga en la lista lo que no sirve para el uso elegido, sin sacarlo: el libro no cambia de
   * forma y se sigue viendo qué falta. Al elegir un uso, la lista va al primero que sirve y su
   * página se escribe a la derecha.
   */
  private applyUse(chosen: boolean): void {
    const use = this.tab === 'combos' ? null : this.use;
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
    if (!chosen || !use || !first) return;
    this.list.scrollTo({ top: Math.max(0, first.offsetTop - 28), behavior: 'smooth' });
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
    else if (reading.kind === 'idea') entry = this.ideaEntry(reading.element);
    else if (reading.kind === 'status') entry = this.statusEntry(reading.element, reading.status);
    else entry = this.spellEntry(reading.weave, reading.anonymous ?? false);
    if (animate) entry.classList.add('writing');
    this.page.replaceChildren(entry);
    this.page.scrollTop = 0;
  }

  /** La hoja derecha sin nada que leer todavía: qué hacer para que se escriba algo. */
  private emptyPage(): HTMLElement {
    const entry = el('div', 'grimoire-entry empty');
    const tab = this.tab;
    const text =
      tab === 'combos'
        ? this.comboLog?.tutorialDone
          ? 'Encadena hechizos en partida: cada combo que aciertas queda escrito aquí.'
          : 'El tutorial de Entrenamiento te enseña el combo de tu linaje. Después, cada combo que aciertes queda escrito aquí.'
        : `Aún no hay nombres de ${ELEMENT_NAMES[tab]}. Teje un hechizo que empiece con ${ELEMENT_NAMES[tab]} y quedará escrito aquí.`;
    entry.append(el('p', 'grimoire-entry-text', text));
    return entry;
  }

  /**
   * La página de un hechizo: su tejido, el nombre, para qué sirve, qué hace, sus datos y la nota
   * del maestro al margen. Si todavía no lo descubres (el que te derribó, abierto desde el
   * resultado), lo dice; tocado desde un paso de combo, ni siquiera dice su nombre.
   */
  private spellEntry(weave: Weave, anonymous: boolean): HTMLElement {
    const entry = el('div', 'grimoire-entry');
    const spell = spellOf(weave);
    const first = weave[0] ?? 'brasa';
    entry.style.setProperty('--element', colorOf(first));
    entry.append(weaveGlyphs(weave, 'weave-glyphs grimoire-entry-weave'));
    const known = this.grimoire?.has(weave) ?? false;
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
    // La nota que dejó al margen el maestro del primer elemento del tejido.
    const lore = SPELL_LORE[spell];
    if (lore) {
      const note = el('p', 'grimoire-entry-lore');
      const author = masterOf(first).name.split(',')[0] ?? '';
      note.append(el('q', '', lore), el('span', 'grimoire-entry-lore-author', author));
      entry.append(note);
    }
    const actions = el('div', 'grimoire-entry-actions');
    if (known) actions.append(this.pocketButton(weave));
    else {
      entry.append(
        el('p', 'grimoire-entry-foreign', 'Aún no lo descubres: lánzalo y quedará en tu Grimorio.'),
      );
    }
    if (this.canTry) actions.append(this.tryButton({ kind: 'spell', weave }));
    if (actions.childElementCount > 0) entry.append(actions);
    return entry;
  }

  /** La página de un combo: su nombre y nivel, los pasos (que se tocan) y qué pasa. */
  private comboEntry(combo: Combo): HTMLElement {
    const entry = el('div', 'grimoire-entry combo');
    const kind = el('p', 'grimoire-entry-intent', combo.reaction ? 'Reacción' : 'Seguidilla');
    kind.append(el('span', 'grimoire-entry-level', '★'.repeat(combo.level)));
    entry.append(
      el('h3', 'grimoire-entry-name', combo.name),
      kind,
      comboStepsView(combo, this.openStep),
      el('p', 'grimoire-entry-text', combo.detail),
    );
    if (combo.team)
      entry.append(el('p', 'grimoire-entry-facts', 'En equipo: un paso lo pone un aliado'));
    // En equipo no se puede probar: frente al muñeco no hay compañero.
    if (this.canTry && !combo.team) {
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

  /**
   * Meter o sacar el hechizo del bolsillo (su receta a la vista en partida). Con el bolsillo
   * lleno avisa que primero hay que sacar otro.
   */
  private pocketButton(weave: Weave): HTMLButtonElement {
    const button = el('button', 'grimoire-ink-button');
    button.type = 'button';
    const inside = this.pocket.has(weave);
    const blocked = !inside && this.pocket.full;
    button.classList.toggle('inside', inside);
    button.disabled = blocked;
    button.innerHTML = BOOKMARK_ICON;
    button.append(
      el(
        'span',
        '',
        inside
          ? 'En tu bolsillo · sacar'
          : blocked
            ? `Bolsillo lleno (${POCKET_SIZE} de ${POCKET_SIZE})`
            : `Al bolsillo (${this.pocket.weaves.length} de ${POCKET_SIZE})`,
      ),
    );
    button.title = 'Los del bolsillo muestran su receta en partida';
    button.addEventListener('click', () => {
      this.pocket.toggle(weave);
      this.render(true);
    });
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
    if (this.pocket.has(weave)) line.append(pocketMark());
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
    this.group('La idea', undefined, 'La idea').append(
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
      const section = this.group(school.name, undefined, 'Tu linaje');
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
      const section = this.group(group.name);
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
    this.list.prepend(this.bookIndex());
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
   * El índice de la hoja, chico, arriba de todo: el nombre de cada parte en una o dos líneas.
   * Tocar una lleva la lista hasta ella.
   */
  private bookIndex(): HTMLElement {
    const index = el('nav', 'grimoire-index');
    index.setAttribute('aria-label', 'Índice');
    for (const section of this.list.querySelectorAll<HTMLElement>(':scope > .grimoire-group')) {
      const name = section.dataset.index;
      if (!name) continue;
      const item = el('button', 'grimoire-index-item', name);
      item.type = 'button';
      item.addEventListener('click', () =>
        this.list.scrollTo({ top: Math.max(0, section.offsetTop - 4), behavior: 'smooth' }),
      );
      index.append(item);
    }
    return index;
  }

  /**
   * Las reacciones del elemento: las que provoca él sobre un estado y las que provocan otros
   * sobre los estados que él deja. Solo las que ya aparecieron; el resto se cuenta.
   */
  private renderElementReactions(element: ElementId): void {
    const log = this.comboLog;
    if (!log) return;
    const mine = new Set<StatusId>(ELEMENT_GUIDES[element].statuses.map((s) => s.status));
    const rules = this.rules().interactions.combos;
    const related = COMBOS.filter((combo) => {
      const rule = rules.find((r) => r.id === combo.reaction);
      return rule !== undefined && (rule.element === element || mine.has(rule.status));
    });
    if (related.length === 0) return;
    const found = related.filter((c) => log.isUnlocked(c));
    const section = this.group('Reacciones');
    for (const combo of found) section.append(this.comboLine(combo));
    const left = related.length - found.length;
    if (left > 0) section.append(missingLine(left, 3));
  }

  /**
   * La idea de un elemento: qué es, cómo se juega, cómo se le gana y lo que dice su maestro.
   */
  private ideaEntry(element: ElementId): HTMLElement {
    const entry = el('div', 'grimoire-entry idea');
    const guide = ELEMENT_GUIDES[element];
    const data = ELEMENTS.find((e) => e.id === element);
    const sigil = el('span', 'grimoire-entry-sigil');
    sigil.innerHTML = elementIcon(element);
    sigil.style.setProperty('--pigment', PAPER_INK[element]);
    entry.append(
      sigil,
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
    const master = masterOf(element);
    const note = el('p', 'grimoire-entry-lore');
    note.append(
      el('q', '', master.lines.welcome),
      el('span', 'grimoire-entry-lore-author', master.name.split(',')[0] ?? ''),
    );
    entry.append(note);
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
    return entry;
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

  /** Los combos que ya aparecieron (reacciones y seguidillas), cuántos faltan y Mis combos. */
  private renderCombos(grimoire: Grimoire): void {
    const log = this.comboLog;
    if (!log) return;
    this.root.style.setProperty('--element', '#c99a3a');
    this.root.style.setProperty('--pigment', '#7a5410');
    this.leafHeading(COMBO_TAB_ICON, 'Combos', `${log.unlockedCount} de ${log.total}`);
    const unlocked = COMBOS.filter((c) => log.isUnlocked(c));
    // Lo nuevo queda marcado mientras la pestaña siga abierta, y ya cuenta como leído.
    for (const c of unlocked) if (this.seen.isNew(comboPage(c.id))) this.freshCombos.add(c.id);
    if (this.seen.markRead(unlocked.map((c) => comboPage(c.id)))) this.onRead?.();
    const left = log.total - log.unlockedCount;
    this.comboGroup(
      'Reacciones',
      unlocked.filter((c) => c.reaction),
    );
    this.comboGroup(
      'Seguidillas',
      unlocked.filter((c) => !c.reaction).sort((a, b) => a.level - b.level),
      left,
    );

    const own = this.group('Mis combos');
    for (const combo of log.ownCombos) own.append(this.ownLine(combo, log, grimoire));
    const add = el('button', 'grimoire-line grimoire-add', '+ Anotar un combo');
    add.type = 'button';
    add.addEventListener('click', () => this.editor.open(log, grimoire, null));
    own.append(add);
  }

  private comboGroup(name: string, combos: readonly Combo[], left = 0): void {
    if (combos.length === 0 && left === 0) return;
    const section = this.group(name);
    for (const combo of combos) section.append(this.comboLine(combo));
    if (left > 0) section.append(missingLine(left, 2));
  }

  private comboLine(combo: Combo): HTMLButtonElement {
    const line = el('button', 'grimoire-line combo');
    line.type = 'button';
    const reading: Reading = { kind: 'combo', combo };
    line.dataset.reading = readingKey(reading);
    line.append(
      el('span', 'grimoire-line-name', combo.name),
      el('span', 'grimoire-line-level', '★'.repeat(combo.level)),
    );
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

function readingKey(reading: Reading): string {
  switch (reading.kind) {
    case 'combo':
      return `c:${reading.combo.id}`;
    case 'idea':
      return `i:${reading.element}`;
    case 'status':
      return `e:${reading.status}`;
    default:
      return `s:${reading.weave.join('-')}`;
  }
}

/** La marca de un hechizo que va en el bolsillo. */
function pocketMark(): HTMLElement {
  const mark = el('span', 'grimoire-pocket-mark');
  mark.innerHTML = BOOKMARK_ICON;
  mark.setAttribute('aria-label', 'En tu bolsillo');
  return mark;
}
