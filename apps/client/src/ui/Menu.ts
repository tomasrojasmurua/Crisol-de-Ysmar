import { BOT_LEVEL_NAMES, ELEMENTS, FEATURES } from '@crisol/content';
import {
  BOT_LEVELS,
  type BotLevel,
  type DeathRule,
  type ElementId,
  type GameMode,
} from '@crisol/core';
import type { AudioEngine } from '../audio/AudioEngine';
import type { MatchOptions } from '../game/LocalMatch';
import type { Profile } from '../game/Profile';
import { type CampBackdrop, CampLife } from './camp/CampLife';
import { Dropdown } from './Dropdown';
import { el, query } from './dom';
import { replayEntrance } from './entrance';
import { HomeScreenInvite } from './HomeScreenInvite';
import { elementIcon } from './icons';
import { MENU_ICONS } from './menuIcons';

interface ModeChoice {
  readonly id: string;
  readonly title: string;
  readonly detail: string;
  readonly mode: GameMode;
}

const MODES: readonly ModeChoice[] = [
  { id: 'duel', title: 'Duelo', detail: '1 contra 1', mode: { kind: 'duel' } },
  { id: 'teams2', title: '2 contra 2', detail: 'Equipos', mode: { kind: 'teams', size: 2 } },
  { id: 'teams3', title: '3 contra 3', detail: 'Equipos', mode: { kind: 'teams', size: 3 } },
  {
    id: 'ffa3',
    title: 'Libre de 3',
    detail: 'Todos contra todos',
    mode: { kind: 'ffa', players: 3 },
  },
  {
    id: 'ffa4',
    title: 'Libre de 4',
    detail: 'Todos contra todos',
    mode: { kind: 'ffa', players: 4 },
  },
  {
    id: 'ffa5',
    title: 'Libre de 5',
    detail: 'Todos contra todos',
    mode: { kind: 'ffa', players: 5 },
  },
  {
    id: 'ffa6',
    title: 'Libre de 6',
    detail: 'Todos contra todos',
    mode: { kind: 'ffa', players: 6 },
  },
];

const ALL_DEATH_RULES: readonly { id: DeathRule; title: string; detail: string }[] = [
  { id: 'out', title: 'Fuera', detail: 'Miras a los que quedan' },
  { id: 'lives', title: 'Vidas', detail: '3 vidas por ronda' },
];
/** Qué pasa al caer. Si solo queda "fuera" (Vidas apagadas), el menú no pregunta. */
const DEATH_RULES = ALL_DEATH_RULES.filter((rule) => rule.id !== 'lives' || FEATURES.livesRule);

const STORAGE_KEY = 'crisol.menu';

/** Las tres pestañas de modo; equipos y todos contra todos eligen además el tamaño. */
const TABS: readonly {
  readonly id: 'duel' | 'teams' | 'ffa';
  readonly title: string;
  readonly sizes: readonly { readonly modeId: string; readonly label: string }[];
}[] = [
  { id: 'duel', title: 'Duelo', sizes: [{ modeId: 'duel', label: '' }] },
  {
    id: 'teams',
    title: 'Equipos',
    sizes: [
      { modeId: 'teams2', label: '2 contra 2' },
      { modeId: 'teams3', label: '3 contra 3' },
    ],
  },
  {
    id: 'ffa',
    title: 'Todos contra todos',
    sizes: [
      { modeId: 'ffa3', label: '3 magos' },
      { modeId: 'ffa4', label: '4 magos' },
      { modeId: 'ffa5', label: '5 magos' },
      { modeId: 'ffa6', label: '6 magos' },
    ],
  },
];

type SoundChoice = 'all' | 'effects' | 'off';
/** Un solo botón de sonido: cada toque pasa al siguiente. */
const SOUND_CHOICES: readonly { id: SoundChoice; label: string; icon: string }[] = [
  { id: 'all', label: 'Sonido: música y efectos', icon: MENU_ICONS.soundAll },
  { id: 'effects', label: 'Sonido: solo efectos', icon: MENU_ICONS.soundEffects },
  { id: 'off', label: 'Sonido: silencio', icon: MENU_ICONS.soundOff },
];

/**
 * La portada: el campamento de tu Linaje, vivo, con tu mago parado en él a la izquierda. Arriba el
 * logo; a la derecha, la lista de lugares a los que ir (texto suelto sobre la pintura, sin
 * cuadros); y abajo a la derecha, al alcance del pulgar, el modo y "Entrar al Crisol", el único
 * botón con placa. Recuerda la última elección en este celular.
 */
/** Lo que tarda en aparecer la pintura del campamento (`camp-in` en `styles.css`), con margen. */
const CAMP_FADE_MS = 1400;
/** Cuánto se sigue midiendo el retrato tras un cambio: lo que dura la entrada larga del menú. */
const PORTRAIT_SETTLE_MS = 2500;

export class Menu {
  private readonly root: HTMLElement;
  private modeId = 'duel';
  private deathRule: DeathRule = 'out';
  private botLevel: BotLevel = 'adept';
  private affinity: ElementId | null = null;
  private readonly wizardName: HTMLElement;
  private readonly wizardAffinity: HTMLElement;
  private readonly affinityIcon: HTMLElement;
  private readonly portrait: HTMLElement;
  private campShownAt = Number.POSITIVE_INFINITY;
  /** El recuadro del retrato, medido la última vez (ver `portraitRect`). */
  private portraitBox: DOMRect | null = null;
  /** Hasta cuándo se mide el retrato en cada cuadro: mientras el menú entra y se acomoda. */
  private measureUntil = 0;
  private readonly grimoireEntry: HTMLElement;
  private readonly grimoireNew: HTMLElement;
  private readonly wardrobeNew: HTMLElement;
  private readonly soundButton: HTMLButtonElement;
  /** Un desplegable de tamaño por pestaña (equipos y todos contra todos). */
  private readonly sizePickers = new Map<string, Dropdown>();
  private readonly rulesBox: HTMLElement;
  private readonly rulePicker: Dropdown;
  private readonly levelPicker: Dropdown;
  private readonly camp: HTMLElement;
  private readonly life: CampLife;
  /** Se cumple cuando la pintura del campamento ya está a la vista (o no hay, o no cargó). */
  private campLoaded: Promise<void> = Promise.resolve();
  /** El Linaje cuya ilustración ya se pidió, para no pedirla de nuevo. */
  private campFor: ElementId | null = null;
  /** La pintura que no se pudo bajar: el menú se queda con el Crisol 3D. */
  private campBroken: ElementId | null = null;
  /** Los íconos de arriba a la derecha (sonido, respaldo…), para sumarles otros desde afuera. */
  readonly side: HTMLElement;
  /** La Historia (se ve una vez elegido el Linaje). */
  private readonly storyEntry: HTMLElement;
  /** Al tocar la Historia. */
  onStory: () => void = () => {};
  /** Al tocar la rueda de Ajustes. */
  onSettings: () => void = () => {};
  /** El último tamaño elegido en cada pestaña, para volver a él. */
  private readonly lastSize = new Map<string, string>();

  constructor(
    parent: HTMLElement,
    onPlay: (options: MatchOptions) => void,
    onWardrobe: () => void,
    onGrimoire: () => void,
    onFriend: () => void,
    onTraining: () => void,
    onQuick: () => void,
    private readonly audio: AudioEngine,
    onProfile: () => void,
  ) {
    this.restore();
    this.root = el('div', 'menu enter');
    this.root.innerHTML = `
      <div class="menu-camp"></div>
      <div class="menu-veil"></div>
      <small class="menu-version"></small>
      <aside class="menu-wizard">
        <button type="button" class="menu-portrait" aria-label="Abrir el Vestidor"></button>
        <div class="menu-nameplate">
          <button type="button" class="menu-wizard-name" aria-label="Abrir tu Perfil"></button>
          <span class="menu-wizard-affinity"><span class="menu-affinity-icon"></span><span class="menu-affinity-text"></span></span>
          <span class="menu-wizard-links">
            <button type="button" class="menu-link menu-profile">Perfil</button>
            <button type="button" class="menu-link menu-wardrobe">Vestidor<i class="menu-wardrobe-new" hidden></i></button>
          </span>
        </div>
      </aside>
      <header class="menu-title">
        <h1><img class="menu-logo" src="/logo.webp" alt="Crisol de Ysmar" width="658" height="431" decoding="async" /></h1>
      </header>
      <div class="menu-tools"></div>
      <nav class="menu-nav" aria-label="Menú">
        <button type="button" class="menu-entry menu-quick"><span>Partida rápida</span></button>
        <button type="button" class="menu-entry menu-friend"><span>Con amigos</span></button>
        <button type="button" class="menu-entry menu-story gap" hidden><span>Historia</span></button>
        <button type="button" class="menu-entry menu-book"><span>Grimorio</span><i class="menu-grimoire-new" hidden></i></button>
        <button type="button" class="menu-entry menu-training gap"><span>Entrenamiento</span></button>
      </nav>
      <section class="menu-center">
        <div class="menu-tabs" role="tablist" aria-label="Modo"></div>
        <div class="menu-options">
          <div class="menu-option menu-size"></div>
          <div class="menu-option menu-rules"><span class="menu-option-label">Al caer</span></div>
          <div class="menu-option menu-level"><span class="menu-option-label">contra la IA</span></div>
        </div>
        <button type="button" class="primary menu-play"><span class="title-art-text">Entrar al Crisol</span><img class="menu-play-art" src="/titulos/entrar-al-crisol.webp" alt="" width="838" height="96" decoding="async" /></button>
      </section>`;
    parent.append(this.root);
    query(this.root, '.menu-version').textContent =
      typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '';
    this.wizardName = query(this.root, '.menu-wizard-name');
    this.wizardAffinity = query(this.root, '.menu-affinity-text');
    this.affinityIcon = query(this.root, '.menu-affinity-icon');
    this.portrait = query(this.root, '.menu-portrait');
    this.grimoireEntry = query(this.root, '.menu-book');
    this.grimoireNew = query(this.root, '.menu-grimoire-new');
    this.wardrobeNew = query(this.root, '.menu-wardrobe-new');
    this.camp = query(this.root, '.menu-camp');
    this.life = new CampLife(this.camp);
    // La pintura aparece suave solo cuando recién carga; al volver de otra pantalla ya está ahí.
    this.camp.addEventListener('animationend', (event) => {
      if (event.target === this.camp) this.root.classList.remove('camp-fresh');
    });
    // El mago 3D se dibuja en el lienzo, detrás del menú: la ilustración le deja una ventana.
    new ResizeObserver(() => this.fitCampWindow()).observe(this.portrait);
    window.addEventListener('resize', () => this.fitCampWindow());
    this.side = query(this.root, '.menu-tools');
    this.soundButton = el('button', 'menu-tool menu-sound') as HTMLButtonElement;
    this.soundButton.type = 'button';
    this.soundButton.addEventListener('click', () => {
      const index = SOUND_CHOICES.findIndex((choice) => choice.id === this.sound);
      const next = SOUND_CHOICES[(index + 1) % SOUND_CHOICES.length]?.id ?? 'all';
      this.audio.muted = next === 'off';
      if (next !== 'off') this.audio.musicOn = next === 'all';
      this.refresh();
    });
    const settingsButton = el('button', 'menu-tool menu-settings') as HTMLButtonElement;
    settingsButton.type = 'button';
    settingsButton.setAttribute('aria-label', 'Ajustes');
    settingsButton.title = 'Ajustes';
    settingsButton.innerHTML = MENU_ICONS.settings;
    settingsButton.addEventListener('click', () => this.onSettings());
    this.side.append(this.soundButton, settingsButton);
    new HomeScreenInvite(this.side, this.root);
    query(this.root, '.menu-wardrobe').addEventListener('click', onWardrobe);
    query(this.root, '.menu-profile').addEventListener('click', onProfile);
    this.wizardName.addEventListener('click', onProfile);
    this.portrait.addEventListener('click', onWardrobe);
    this.grimoireEntry.addEventListener('click', onGrimoire);
    this.storyEntry = query(this.root, '.menu-story');
    this.storyEntry.addEventListener('click', () => this.onStory());

    const tabs = query(this.root, '.menu-tabs');
    for (const tab of TABS) {
      const button = el('button', 'menu-tab');
      button.type = 'button';
      button.dataset.id = tab.id;
      button.setAttribute('role', 'tab');
      button.textContent = tab.title;
      button.addEventListener('click', () => {
        this.modeId = this.lastSize.get(tab.id) ?? tab.sizes[0]?.modeId ?? 'duel';
        this.refresh();
      });
      tabs.append(button);
    }

    // Tamaño, regla al caer y dificultad de la IA: una línea de texto bajo el modo. La lista se
    // abre en un cuadro propio sobre el menú.
    const sizeBox = query(this.root, '.menu-size');
    for (const tab of TABS) {
      if (tab.sizes.length < 2) continue;
      const picker = new Dropdown({
        title: tab.title,
        host: this.root,
        options: tab.sizes.map((size) => ({ id: size.modeId, label: size.label })),
        onPick: (id) => {
          this.modeId = id;
          this.refresh();
        },
      });
      sizeBox.append(picker.root);
      this.sizePickers.set(tab.id, picker);
    }
    this.rulesBox = query(this.root, '.menu-rules');
    this.rulePicker = new Dropdown({
      title: 'Al caer',
      host: this.root,
      options: DEATH_RULES.map((rule) => ({ id: rule.id, label: rule.title })),
      onPick: (id) => {
        const rule = DEATH_RULES.find((r) => r.id === id);
        if (rule) this.deathRule = rule.id;
        this.refresh();
      },
    });
    this.rulesBox.append(this.rulePicker.root);
    this.levelPicker = new Dropdown({
      title: 'Dificultad de la IA',
      host: this.root,
      options: BOT_LEVELS.map((level) => ({ id: level, label: BOT_LEVEL_NAMES[level] })),
      onPick: (id) => {
        const level = BOT_LEVELS.find((l) => l === id);
        if (level) this.botLevel = level;
        this.refresh();
      },
    });
    query(this.root, '.menu-level').append(this.levelPicker.root);
    query(this.root, '.menu-friend').addEventListener('click', onFriend);
    query(this.root, '.menu-quick').addEventListener('click', onQuick);
    query(this.root, '.menu-training').addEventListener('click', onTraining);
    query(this.root, '.menu-play').addEventListener('click', () => {
      this.save();
      onPlay(this.options);
    });
    this.refresh();
  }

  get options(): MatchOptions {
    const choice = MODES.find((m) => m.id === this.modeId) ?? MODES[0];
    const mode = choice?.mode ?? { kind: 'duel' };
    return {
      mode,
      // En el 1v1 no hay Vidas: el mejor de 3 ya es la segunda oportunidad.
      deathRule: mode.kind === 'duel' ? 'out' : this.deathRule,
      affinity: this.affinity,
      botLevel: this.botLevel,
    };
  }

  /**
   * Por dónde vas en la Historia ("Acto 1"); null la esconde (sin Linaje todavía). No se escribe
   * en el menú: mientras no la hayas empezado, su nudo arde.
   */
  setStory(state: string | null): void {
    this.storyEntry.hidden = state === null;
    this.storyEntry.setAttribute('aria-label', state ? `Historia, ${state}` : 'Historia');
    this.storyEntry.classList.toggle('fresh', state === 'Empezar');
  }

  /** Dónde va el mago en 3D, o null si el menú no está a la vista. */
  get portraitRect(): DOMRect | null {
    if (this.root.hidden) return null;
    // Medirlo en cada cuadro obligaba al navegador a recalcular el estilo y el diseño de la página
    // (el campamento se mueve sin parar): con el procesador 4 veces más lento, la séptima parte
    // del trabajo del menú. Se mide solo mientras el menú entra o se acomoda; después se guarda.
    if (!this.portraitBox || performance.now() < this.measureUntil) {
      this.portraitBox = this.portrait.getBoundingClientRect();
    }
    return this.portraitBox;
  }

  /** El retrato pudo moverse (el menú entra, cambia el tamaño): se vuelve a medir un rato. */
  private remeasurePortrait(): void {
    this.portraitBox = null;
    this.measureUntil = performance.now() + PORTRAIT_SETTLE_MS;
  }

  /** La pintura del campamento detrás del retrato, o null sin campamento a la vista. */
  get portraitBackdrop(): CampBackdrop | null {
    return this.root.classList.contains('has-camp') ? this.life.backdrop : null;
  }

  /**
   * La pintura del campamento ya tapa toda la arena 3D (terminó de aparecer): no hace falta
   * dibujar la arena detrás, solo el retrato de tu mago.
   */
  get campCovers(): boolean {
    return (
      !this.root.hidden &&
      this.root.classList.contains('has-camp') &&
      performance.now() - this.campShownAt > CAMP_FADE_MS
    );
  }

  /**
   * Quieto tras un rato sin tocar la pantalla (ver `ui/MenuRest.ts`): las animaciones del
   * campamento y del menú se pausan donde están y las partículas se detienen.
   */
  set resting(value: boolean) {
    if (value === this.root.classList.contains('resting')) return;
    this.root.classList.toggle('resting', value);
    this.life.setResting(value);
  }

  /**
   * Viene una pintura de campamento que todavía no termina de aparecer. Mientras tanto tampoco
   * hace falta dibujar la arena 3D: al abrir el juego se dibujaba detrás de la pantalla de
   * arranque solo para quedar tapada, y subía a la tarjeta todas sus texturas en ese momento
   * (con el procesador 4 veces más lento, más de un segundo trabado justo al aparecer el menú).
   */
  get campComing(): boolean {
    return !this.root.hidden && this.campFor !== null && this.campBroken !== this.campFor;
  }

  /** El Linaje del campamento a la vista (para el sonido de sus botones), o null. */
  get campSchool(): ElementId | null {
    return this.root.classList.contains('has-camp') ? this.life.school : null;
  }

  /** El sonido de fondo del campamento y sus truenos. */
  onCampSound(sound: (school: ElementId | null) => void, thunder: () => void): void {
    this.life.onSound = sound;
    this.life.onThunder = thunder;
  }

  /** Cuántas páginas nuevas del Grimorio faltan por leer (0 esconde la marca). */
  setGrimoireNew(count: number): void {
    this.grimoireNew.hidden = count === 0;
    this.grimoireNew.textContent = count > 99 ? '99+' : String(count);
    this.grimoireNew.setAttribute(
      'aria-label',
      count === 1 ? '1 página nueva' : `${count} páginas nuevas`,
    );
  }

  /** Hechiceros recién ganados que todavía no ves en el Vestidor: un sello junto al enlace. */
  setWardrobeNew(count: number): void {
    this.wardrobeNew.hidden = count === 0;
    this.wardrobeNew.textContent = String(count);
    this.wardrobeNew.setAttribute(
      'aria-label',
      count === 1 ? '1 hechicero nuevo' : `${count} hechiceros nuevos`,
    );
  }

  /** Muestra quién eres y tu Afinidad; lo que llevas del Grimorio queda para quien lo pregunte. */
  setIdentity(profile: Profile, known: number, total: number): void {
    this.affinity = profile.affinity;
    const element = ELEMENTS.find((e) => e.id === profile.affinity);
    this.wizardName.textContent = profile.name || 'Hechicero sin nombre';
    this.wizardAffinity.textContent = element ? `Afinidad: ${element.name}` : 'Sin Afinidad';
    this.affinityIcon.innerHTML = profile.affinity ? elementIcon(profile.affinity) : '';
    this.affinityIcon.style.setProperty('--icon-color', element?.color ?? 'var(--gold)');
    this.grimoireEntry.setAttribute('aria-label', `Grimorio, ${known} de ${total}`);
    this.showCamp(profile.school);
    const linaje = ELEMENTS.find((e) => e.id === profile.school);
    // En el contenedor de toda la interfaz: la sala y las otras pantallas también lo usan.
    const host = this.root.parentElement ?? this.root;
    if (linaje) host.style.setProperty('--linaje', linaje.color);
    else host.style.removeProperty('--linaje');
  }

  /** Celulares modestos (calidad Liviana): el campamento se mueve menos. */
  setLight(value: boolean): void {
    this.life.setLight(value);
  }

  /** Si el menú está a la vista y al frente (no detrás de la sala o del perfil). */
  get shown(): boolean {
    return !this.root.hidden && !this.root.classList.contains('behind');
  }

  set visible(value: boolean) {
    if (!value) Dropdown.closeAll();
    const arriving = value && this.root.hidden;
    this.root.hidden = !value;
    this.root.classList.remove('behind');
    this.life.setRunning(value && this.campFor !== null);
    if (value) this.fitCampWindow();
    // Al llegar de otra pantalla (el Vestidor, una partida) el logo y la lista entran rápido y casi
    // juntos: la entrada larga, de más de un segundo, es solo al abrir el juego. Antes el botón de
    // jugar tardaba más de medio segundo en aparecer cada vez que se volvía al menú.
    if (arriving) {
      this.remeasurePortrait();
      this.root.classList.add('back');
      replayEntrance(this.root);
    }
  }

  /**
   * La sala con amigos va encima: del menú quedan el campamento (con su sonido) y tu mago, y lo
   * demás se apaga suave. Así no hay corte al entrar ni al volver.
   */
  /** La pintura del campamento ya se ve (para la pantalla de arranque). */
  get campReady(): Promise<void> {
    return this.campLoaded;
  }

  /** Vuelve a tocar la entrada del menú (al irse la pantalla de arranque, que la tapaba). */
  replayEntrance(): void {
    if (this.root.hidden) return;
    this.remeasurePortrait();
    this.root.classList.remove('back');
    replayEntrance(this.root);
  }

  showBehind(): void {
    Dropdown.closeAll();
    this.visible = true;
    this.root.classList.add('behind');
  }

  /**
   * El fondo ilustrado del campamento de tu Linaje (`public/campamento/<elemento>.webp`), vivo
   * (ver `camp/CampLife.ts`). Si no existe, o mientras carga, se ve el Crisol 3D de siempre.
   */
  private showCamp(school: ElementId | null): void {
    if (school === this.campFor) return;
    this.campFor = school;
    this.root.classList.remove('has-camp');
    if (!school) {
      this.life.setRunning(false);
      return;
    }
    const url = `/campamento/${school}.webp`;
    const image = new Image();
    this.campLoaded = new Promise((resolve) => {
      image.onload = () => {
        resolve();
        if (this.campFor !== school) return;
        this.life.show(school, image);
        this.root.classList.add('has-camp', 'camp-fresh');
        this.campShownAt = performance.now();
        this.life.setRunning(!this.root.hidden);
        this.fitCampWindow();
      };
      image.onerror = () => {
        if (this.campFor === school) this.campBroken = school;
        resolve();
      };
    });
    image.src = url;
  }

  /** La ventana en la ilustración por donde se ve tu mago (que vive en el lienzo de atrás). */
  private fitCampWindow(): void {
    this.remeasurePortrait();
    if (this.root.hidden) return;
    const root = this.root.getBoundingClientRect();
    const rect = this.portrait.getBoundingClientRect();
    const style = this.camp.style;
    style.setProperty('--portrait-x', `${rect.left - root.left}px`);
    style.setProperty('--portrait-y', `${rect.top - root.top}px`);
    style.setProperty('--portrait-w', `${rect.width}px`);
    style.setProperty('--portrait-h', `${rect.height}px`);
  }

  private get sound(): SoundChoice {
    return this.audio.muted ? 'off' : this.audio.musicOn ? 'all' : 'effects';
  }

  /** Pone al día el ícono de sonido (también cuando se cambió desde Ajustes). */
  refreshSound(): void {
    const sound = SOUND_CHOICES.find((choice) => choice.id === this.sound) ?? SOUND_CHOICES[0];
    if (sound) {
      this.soundButton.innerHTML = sound.icon;
      this.soundButton.setAttribute('aria-label', sound.label);
      this.soundButton.title = sound.label;
    }
  }

  private refresh(): void {
    this.refreshSound();
    const tab = TABS.find((t) => t.sizes.some((size) => size.modeId === this.modeId)) ?? TABS[0];
    if (tab) this.lastSize.set(tab.id, this.modeId);
    for (const button of this.root.querySelectorAll<HTMLElement>('.menu-tab')) {
      const selected = button.dataset.id === tab?.id;
      button.classList.toggle('selected', selected);
      button.setAttribute('aria-selected', String(selected));
    }
    // El tamaño solo se pregunta en equipos y todos contra todos.
    for (const [tabId, picker] of this.sizePickers) {
      const shown = tabId === tab?.id;
      picker.root.hidden = !shown;
      if (shown) picker.value = this.modeId;
    }
    const duel = (MODES.find((m) => m.id === this.modeId)?.mode.kind ?? 'duel') === 'duel';
    query(this.root, '.menu-size').hidden = duel;
    this.rulesBox.hidden = DEATH_RULES.length < 2 || duel;
    this.rulePicker.value = this.deathRule;
    this.levelPicker.value = this.botLevel;
  }

  private restore(): void {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as {
        modeId?: string;
        deathRule?: string;
        botLevel?: string;
      };
      if (MODES.some((m) => m.id === saved.modeId) && saved.modeId) this.modeId = saved.modeId;
      const rule = DEATH_RULES.find((r) => r.id === saved.deathRule);
      if (rule) this.deathRule = rule.id;
      const level = BOT_LEVELS.find((l) => l === saved.botLevel);
      if (level) this.botLevel = level;
    } catch {
      // Sin almacenamiento (modo privado): se usan los valores por defecto.
    }
  }

  private save(): void {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ modeId: this.modeId, deathRule: this.deathRule, botLevel: this.botLevel }),
      );
    } catch {
      // No es grave: solo se pierde el recuerdo de la elección.
    }
  }
}
