import {
  AFFINITY_RULES,
  ELEMENTS,
  type LookIds,
  type LookOption,
  OUTFITS,
  ROBE_COLORS,
} from '@crisol/content';
import { type ElementId, isElementId, opposingOf, SeededRng } from '@crisol/core';
import { cleanName, NAME_MAX_LENGTH, type Profile, randomAppearance } from '../game/Profile';
import { Dropdown } from './Dropdown';
import { el, query } from './dom';
import { Turntable } from './Turntable';
import { applyTitleArt } from './titleArt';

/** Qué hechiceros tienes y qué falta para los demás (ver `game/OutfitUnlocks.ts`). */
export interface OutfitAccess {
  owns(outfit: string): boolean;
  /** La meta con lo que llevas; null si ya lo tienes. */
  goalOf(outfit: string): string | null;
  isFresh(outfit: string): boolean;
  readonly owned: readonly string[];
}

/** Sin logros (no debería pasar): todos disponibles, como antes. */
const EVERY_OUTFIT: OutfitAccess = {
  owns: () => true,
  goalOf: () => null,
  isFresh: () => false,
  owned: OUTFITS.map((o) => o.id),
};

const elementName = (id: ElementId): string => ELEMENTS.find((e) => e.id === id)?.name ?? id;

type TabId = 'mago' | 'aspecto';

const TABS: readonly { readonly id: TabId; readonly name: string }[] = [
  { id: 'mago', name: 'Mago' },
  { id: 'aspecto', name: 'Aspecto' },
];

/** Un ajuste del aspecto: una fila con su desplegable. */
interface Row {
  readonly key: keyof LookIds;
  readonly title: string;
  readonly options: readonly LookOption[];
}

const ROWS: Readonly<Record<Exclude<TabId, 'mago'>, readonly Row[]>> = {
  aspecto: [
    { key: 'outfit', title: 'Hechicero', options: OUTFITS },
    { key: 'robe', title: 'Color', options: ROBE_COLORS },
  ],
};

/**
 * El Vestidor: nombre y Afinidad en una pestaña; el hechicero (un modelo de Meshy) y el color de
 * su ropa en la otra. Cada ajuste es una sola fila con un desplegable (y flechas para probar uno
 * por uno), así todo cabe sin deslizar y el mago en 3D queda a la vista en el espacio libre. Todo
 * es cosmético salvo la Afinidad. "Al azar" sortea hechicero y color.
 */
export class Wardrobe {
  private readonly root: HTMLElement;
  private readonly panel: HTMLElement;
  private readonly nameInput: HTMLInputElement;
  private readonly affinityDetail: HTMLElement;
  private readonly pages = new Map<TabId, HTMLElement>();
  private readonly tabButtons = new Map<TabId, HTMLElement>();
  private readonly lookPickers: { readonly row: Row; readonly picker: Dropdown }[] = [];
  private readonly affinityPicker: Dropdown;
  private profile: Profile;
  private tab: TabId = 'mago';
  /** Un hechicero que no tienes y que estás mirando (en silueta, con su meta); null si no. */
  private browsing: string | null = null;
  private readonly goal: HTMLElement;
  /** Qué hechiceros tienes; lo conecta quien arma el Vestidor. */
  outfits: OutfitAccess = EVERY_OUTFIT;
  /** Qué parte del ancho queda libre a la izquierda del panel (0 a 1), para encuadrar al mago. */
  private freeWidth = 0.5;
  /** La franja del mago, donde se lo gira con el dedo. */
  private readonly stage: HTMLElement;
  readonly turntable: Turntable;

  constructor(
    parent: HTMLElement,
    /** Cada cambio para mostrar; `silhouette` es un hechicero que no tienes (no se guarda). */
    private readonly onChange: (profile: Profile, silhouette: boolean) => void,
    private readonly onDone: (profile: Profile) => void,
    initial: Profile,
    /**
     * Abre la ventana del código de respaldo. La primera vez (sin nombre) es para traer un
     * hechicero de otro celular (`restoreOnly`); después, para ver tu código.
     */
    onBackup: (restoreOnly: boolean) => void = () => {},
  ) {
    this.profile = initial;
    this.root = el('div', 'wardrobe');
    this.root.hidden = true;
    this.root.innerHTML = `
      <div class="wardrobe-stage" aria-label="Arrastra para girar al hechicero"></div>
      <h2 class="wardrobe-title" data-title-art>Vestidor</h2>
      <section class="wardrobe-panel">
        <nav class="wardrobe-tabs"></nav>
        <div class="wardrobe-body">
          <div class="wardrobe-page" data-page="mago">
            <label class="wardrobe-line wardrobe-name">
              <span class="wardrobe-line-title">Nombre</span>
              <input type="text" maxlength="${NAME_MAX_LENGTH}" autocomplete="off"
                autocapitalize="words" spellcheck="false" placeholder="¿Cómo te llaman?" />
            </label>
            <div class="wardrobe-line wardrobe-affinity-line">
              <span class="wardrobe-line-title">Afinidad</span>
            </div>
            <p class="wardrobe-affinity-detail"></p>
            <p class="wardrobe-first-hint">Ponte un nombre y elige cómo te ves. Después eliges tu linaje y tu maestro te enseña a jugar.</p>
            <button type="button" class="wardrobe-restore"></button>
          </div>
        </div>
        <div class="wardrobe-actions">
          <button type="button" class="secondary wardrobe-random">✦ Al azar</button>
          <button type="button" class="primary wardrobe-done"><span class="title-art-text">Listo</span><img class="menu-play-art" src="/titulos/listo.webp" alt="" width="319" height="96" decoding="async" /></button>
        </div>
      </section>`;
    applyTitleArt(this.root);
    parent.append(this.root);
    this.panel = query(this.root, '.wardrobe-panel');
    this.stage = query(this.root, '.wardrobe-stage');
    this.turntable = new Turntable(this.stage);
    this.nameInput = query<HTMLInputElement>(this.root, 'input');
    this.affinityDetail = query(this.root, '.wardrobe-affinity-detail');
    this.pages.set('mago', query(this.root, '[data-page="mago"]'));

    this.nameInput.addEventListener('input', () => {
      this.update({ ...this.profile, name: this.nameInput.value });
      this.nameInput.classList.remove('missing');
    });
    this.nameInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') this.nameInput.blur();
    });
    query(this.root, '.wardrobe-done').addEventListener('click', () => this.finish());
    query(this.root, '.wardrobe-restore').addEventListener('click', () =>
      onBackup(this.profile.name === '' && this.nameInput.value.trim() === ''),
    );
    query(this.root, '.wardrobe-random').addEventListener('click', () => {
      const rng = new SeededRng((Math.random() * 2 ** 32) >>> 0);
      // Al azar entre los que tienes.
      const look = randomAppearance(rng);
      const owned = this.outfits.owned;
      const outfit = owned[rng.int(0, owned.length - 1)] ?? look.outfit;
      this.browsing = null;
      this.update({ ...this.profile, look: { ...look, outfit } });
    });

    this.buildTabs();
    this.affinityPicker = new Dropdown({
      title: 'Afinidad',
      host: this.panel,
      arrows: true,
      colorAs: 'text',
      options: [
        { id: '', label: 'Ninguna' },
        ...ELEMENTS.map((e) => ({ id: e.id, label: e.name, color: e.color })),
      ],
      onPick: (id) => this.update({ ...this.profile, affinity: id && isElementId(id) ? id : null }),
    });
    query(this.root, '.wardrobe-affinity-line').append(this.affinityPicker.root);

    const body = query(this.root, '.wardrobe-body');
    for (const [tab, rows] of Object.entries(ROWS) as [Exclude<TabId, 'mago'>, readonly Row[]][]) {
      const page = el('div', 'wardrobe-page');
      for (const row of rows) {
        this.buildRow(page, row);
        // Bajo el hechicero, la meta del que estás mirando si no lo tienes.
        if (row.key === 'outfit') page.append(el('p', 'wardrobe-goal'));
      }
      body.append(page);
      this.pages.set(tab, page);
    }
    this.goal = query(this.root, '.wardrobe-goal');
    window.addEventListener('resize', () => this.measure());
  }

  get visible(): boolean {
    return !this.root.hidden;
  }

  /**
   * La franja libre a la izquierda del panel, como parte del ancho de la pantalla (0 a 1): ahí
   * se encuadra al mago para que el panel nunca lo tape.
   */
  get stageWidth(): number {
    return this.freeWidth;
  }

  show(profile: Profile): void {
    this.profile = profile;
    this.nameInput.value = profile.name;
    // La primera vez (sin nombre) se ofrece traer un hechicero de otro celular; después, tu código.
    query(this.root, '.wardrobe-restore').textContent =
      profile.name === ''
        ? '¿Ya tienes un hechicero? Tráelo con tu código'
        : 'Tu código de respaldo';
    // La primera vez, solo nombre y aspecto: la Afinidad habla de elementos que todavía no
    // conoces, y la fija tu linaje (después se cambia aquí).
    this.root.classList.toggle('first-time', profile.name === '');
    // Se parte por el nombre (la primera vez es obligatorio).
    this.tab = 'mago';
    this.browsing = null;
    for (const { row, picker } of this.lookPickers) {
      if (row.key !== 'outfit') continue;
      picker.setNotes((id) => ({
        text: this.outfits.goalOf(id),
        locked: !this.outfits.owns(id),
        fresh: this.outfits.isFresh(id),
      }));
    }
    this.refresh();
    this.root.hidden = false;
    this.turntable.reset();
    this.measure();
  }

  hide(): void {
    Dropdown.closeAll();
    this.root.hidden = true;
    this.nameInput.blur();
  }

  /** Se mide al abrir y al girar o redimensionar, nunca en cada cuadro. */
  private measure(): void {
    if (this.root.hidden) return;
    // El ancho real del Vestidor (ocupa la pantalla entera), no `innerWidth`, que Safari puede
    // tener viejo justo después de girar.
    const width = this.root.getBoundingClientRect().width;
    if (width <= 0) return;
    this.freeWidth = Math.min(Math.max(this.panel.getBoundingClientRect().left / width, 0.2), 1);
    this.stage.style.width = `${this.freeWidth * 100}%`;
  }

  private finish(): void {
    const name = cleanName(this.nameInput.value);
    if (!name) {
      // El nombre es obligatorio: se vuelve a la pestaña y se marca el campo en vez de seguir.
      this.tab = 'mago';
      this.refresh();
      this.nameInput.classList.remove('missing');
      void this.nameInput.offsetWidth;
      this.nameInput.classList.add('missing');
      this.nameInput.focus();
      return;
    }
    this.profile = { ...this.profile, name };
    this.onDone(this.profile);
  }

  private update(profile: Profile): void {
    this.profile = profile;
    this.refresh();
    this.onChange(profile, false);
  }

  private setLook(key: keyof LookIds, id: string): void {
    if (key === 'outfit' && !this.outfits.owns(id)) {
      // No lo tienes: se mira en silueta con su meta, pero lo guardado no cambia.
      this.browsing = id;
      this.refresh();
      this.onChange({ ...this.profile, look: { ...this.profile.look, outfit: id } }, true);
      return;
    }
    this.browsing = null;
    this.update({ ...this.profile, look: { ...this.profile.look, [key]: id } });
  }

  private buildTabs(): void {
    const nav = query(this.root, '.wardrobe-tabs');
    for (const tab of TABS) {
      const button = el('button', 'wardrobe-tab', tab.name);
      button.type = 'button';
      button.addEventListener('click', () => {
        Dropdown.closeAll();
        this.tab = tab.id;
        this.refresh();
        query(this.root, '.wardrobe-body').scrollTop = 0;
      });
      nav.append(button);
      this.tabButtons.set(tab.id, button);
    }
  }

  private buildRow(page: HTMLElement, row: Row): void {
    const line = el('div', 'wardrobe-line');
    line.append(el('span', 'wardrobe-line-title', row.title));
    const swatches = row.options.every((o) => o.color !== undefined);
    const picker = new Dropdown({
      title: row.title,
      host: this.panel,
      arrows: true,
      swatches,
      options: row.options.map((o) => ({ id: o.id, label: o.name, color: o.color })),
      onPick: (id) => this.setLook(row.key, id),
    });
    line.append(picker.root);
    page.append(line);
    this.lookPickers.push({ row, picker });
  }

  private refresh(): void {
    const { look, affinity } = this.profile;
    for (const [id, page] of this.pages) page.hidden = id !== this.tab;
    for (const [id, button] of this.tabButtons)
      button.classList.toggle('selected', id === this.tab);
    for (const { row, picker } of this.lookPickers)
      picker.value = row.key === 'outfit' ? (this.browsing ?? look.outfit) : look[row.key];
    const goal = this.browsing ? this.outfits.goalOf(this.browsing) : null;
    this.goal.hidden = goal === null;
    this.goal.textContent = goal ? `Para ganarlo: ${goal}` : '';
    this.affinityPicker.value = affinity ?? '';
    if (affinity) {
      const own = Math.round((1 - AFFINITY_RULES.ownFatigueMultiplier) * 100);
      const opposing = Math.round((AFFINITY_RULES.opposingFatigueMultiplier - 1) * 100);
      const [a, b] = opposingOf(affinity).map(elementName);
      this.affinityDetail.innerHTML = '';
      this.affinityDetail.append(
        el(
          'span',
          'wardrobe-affinity-rule',
          `${elementName(affinity)} descansa ${own}% más rápido; ${a} y ${b}, ${opposing}% más lento.`,
        ),
      );
    } else {
      this.affinityDetail.textContent =
        'Sin Afinidad todos tus elementos descansan igual. Elige un hilo para unirte a él.';
    }
  }
}
