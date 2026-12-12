import { BOT_LEVEL_NAMES, type StoryFight, type StoryLine, type StoryScene } from '@crisol/content';
import type { GameMode } from '@crisol/core';
import { el, query } from './dom';
import { MENU_ICONS } from './menuIcons';

/** Cuántas líneas quedan a la vista sobre negro: las de más arriba se van apagando. */
const VISIBLE_LINES = 4;
/** Sobre una ilustración, menos: el texto va en una franja baja y deja ver el arte. */
const VISIBLE_LINES_ILLUSTRATED = 2;
/** Cuánto se ve una ilustración nueva sola, sin texto, antes de su primera línea. */
const ART_ALONE_MS = 1800;

/** Las ilustraciones y retratos de la Historia: se piden recién al verlos, nunca en combate. */
const backdropUrl = (name: string): string => `/historia/escenas/${name}.webp`;
const portraitUrl = (name: string): string => `/historia/retratos/${name}.webp`;
const videoUrl = (name: string): string => `/historia/videos/${name}.mp4`;

/** Cuánto se mira en silencio una ilustración sin texto antes de seguir sola. */
const SILENCE_MS = 3000;

/** Hacia dónde se mueve la cámara, muy lento, sobre la ilustración. */
type Drift = 'in' | 'out' | 'left' | 'right';
/** Lo que flota encima: brasas que suben, polvo dorado o motas de luz de la Trama. */
type Particles = 'embers' | 'dust' | 'motes';

/**
 * El movimiento de cada ilustración: la cámara va hacia lo importante de la imagen y las
 * partículas siguen su luz (el fuego de la posada, el polvo del atardecer, los hilos).
 * Lo que no esté aquí se acerca despacio, sin partículas.
 */
interface BackdropMotion {
  readonly drift: Drift;
  readonly particles?: Particles;
  /**
   * A qué altura de la imagen está lo importante (0 arriba, 100 abajo; 50 si no se dice). En
   * horizontal el celular corta arriba y abajo de la ilustración: sin esto se perdían cabezas.
   */
  readonly focus?: number;
}

const BACKDROP_MOTION: Readonly<Record<string, BackdropMotion>> = {
  '01-huida': { drift: 'in', particles: 'motes' },
  '02-ronda': { drift: 'right', particles: 'dust' },
  '03-crisol-afuera': { drift: 'in', particles: 'embers' },
  '04-posada': { drift: 'left', particles: 'embers', focus: 10 },
  '05-arel-pajaro': { drift: 'in', particles: 'dust', focus: 35 },
  '06-criba': { drift: 'out', particles: 'dust' },
  '07-libro': { drift: 'in', particles: 'motes' },
  '08-maestros': { drift: 'out', particles: 'embers', focus: 10 },
  '09-libros-rival': { drift: 'left', particles: 'motes', focus: 30 },
  '10-cuenta-pendiente': { drift: 'in', particles: 'embers' },
  '21-plaza-duelo': { drift: 'right', particles: 'embers', focus: 30 },
  '22-luz-arel': { drift: 'in', particles: 'motes' },
  '23-lugar-vacio': { drift: 'in', particles: 'embers' },
  '24-jungla-bestia': { drift: 'in', particles: 'motes' },
  '25-cinta-mesa': { drift: 'in', particles: 'dust' },
  '26-vesk': { drift: 'left', particles: 'embers', focus: 8 },
  '27-iskel': { drift: 'out', particles: 'dust', focus: 0 },
  '28-dorn': { drift: 'in', particles: 'motes', focus: 20 },
  '29-madre-musgo': { drift: 'right', particles: 'embers', focus: 5 },
  '30-velado': { drift: 'in', particles: 'motes', focus: 0 },
  '31-muro-respira': { drift: 'right', particles: 'motes' },
  '32-cinta-arena': { drift: 'in', particles: 'motes', focus: 15 },
  '33-espera-jungla': { drift: 'out', particles: 'dust', focus: 0 },
  '34-cenizal': { drift: 'right', particles: 'embers' },
  '35-velgar': { drift: 'right', particles: 'dust', focus: 10 },
  '36-hondamar': { drift: 'right', particles: 'dust', focus: 20 },
  '37-anvel': { drift: 'right', particles: 'dust', focus: 25 },
  '38-ossel': { drift: 'out', particles: 'motes' },
  '40-vesk-se-va': { drift: 'right', particles: 'embers', focus: 25 },
  '41-fogata-maestro': { drift: 'in', particles: 'embers' },
  // El prólogo de Umbra.
  'u-cordones': { drift: 'in', particles: 'dust' },
  'u-ossel': { drift: 'out', particles: 'dust' },
  'u-pan': { drift: 'in', particles: 'embers' },
  'u-dos-dedos': { drift: 'in', particles: 'embers', focus: 30 },
  'u-ronda': { drift: 'right', particles: 'dust', focus: 40 },
  'u-vieja': { drift: 'left', particles: 'dust', focus: 30 },
  'u-borde': { drift: 'in', particles: 'motes' },
  'u-cordon-pies': { drift: 'in', particles: 'motes', focus: 60 },
  'u-hebra': { drift: 'in', particles: 'motes' },
  'u-velado-filo': { drift: 'out', particles: 'motes', focus: 35 },
  'u-despedida': { drift: 'in', particles: 'dust', focus: 30 },
  'u-bajada': { drift: 'in', particles: 'motes' },
  'u-ojos': { drift: 'left', particles: 'motes' },
  'u-manos': { drift: 'in', particles: 'motes' },
  'u-sombra': { drift: 'right', particles: 'dust' },
  'u-trompo': { drift: 'in', particles: 'dust' },
  'u-camino': { drift: 'in', particles: 'dust' },
};

/** Cuántas partículas hay a la vez: pocas, para que el celular ni lo note. */
const PARTICLE_COUNT = 16;

/** Lo que hace la pantalla de la Historia al terminar cada cosa. */
export interface StoryScreenActions {
  /** Terminó (o se saltó) la escena. */
  readonly sceneDone: () => void;
  /** Tocó "Al combate". */
  readonly fight: (fight: StoryFight) => void;
  /** Tocó "Volver a empezar" al final de lo que hay. */
  readonly restart: () => void;
  /** Cerró la Historia: vuelve al menú (el avance queda guardado). */
  readonly close: () => void;
}

function modeText(mode: GameMode): string {
  switch (mode.kind) {
    case 'duel':
      return '1 contra 1';
    case 'teams':
      return `${mode.size} contra ${mode.size}, con un aliado`;
    case 'ffa':
      return `Todos contra todos, de ${mode.players}`;
  }
}

/**
 * La Historia a pantalla completa, sobre negro: las escenas avanzan de a una línea con cada
 * toque, y antes de cada combate hay una tarjeta con lo que viene. No corre ninguna partida
 * mientras se ve, así que no le quita nada a la fluidez del combate.
 */
export class StoryScreen {
  private readonly root: HTMLElement;
  private readonly stage: HTMLElement;
  private readonly skip: HTMLButtonElement;
  private readonly hint: HTMLElement;
  private readonly card: HTMLElement;
  /** La ilustración a la vista y la de atrás: al cambiar, una se funde sobre la otra. */
  private backdrop: HTMLElement;
  private behind: HTMLElement;
  private readonly portrait: HTMLImageElement;
  private readonly particles: HTMLElement;
  private backdropName = '';
  private portraitName = '';
  private lines: readonly StoryLine[] = [];
  private next = 0;
  /** Un título o un murmullo: va solo, al centro, y el siguiente toque limpia la pantalla. */
  private alone = false;
  /** La línea que espera mientras la ilustración nueva se ve sola. */
  private held: StoryLine | null = null;
  private heldTimer = 0;
  /** Una ilustración sin texto (o un video): sigue sola al terminar. */
  private silenceTimer = 0;
  private readonly video: HTMLVideoElement;

  constructor(
    parent: HTMLElement,
    private readonly actions: StoryScreenActions,
  ) {
    this.root = el('div', 'story');
    this.root.hidden = true;
    this.root.innerHTML = `
      <div class="story-backdrop"></div>
      <div class="story-backdrop"></div>
      <video class="story-video" muted playsinline preload="auto" hidden></video>
      <div class="story-particles"></div>
      <img class="story-portrait" alt="" hidden />
      <div class="story-top">
        <button type="button" class="secondary story-skip">Saltar escena</button>
        <button type="button" class="grimoire-card-close story-close" aria-label="Volver al menú">×</button>
      </div>
      <div class="story-stage" aria-live="polite"></div>
      <p class="story-hint">Toca para seguir</p>
      <div class="story-card" hidden></div>`;
    parent.append(this.root);
    this.stage = query(this.root, '.story-stage');
    this.skip = query(this.root, '.story-skip');
    this.hint = query(this.root, '.story-hint');
    this.card = query(this.root, '.story-card');
    const [first, second] = this.root.querySelectorAll<HTMLElement>('.story-backdrop');
    if (!first || !second) throw new Error('Faltan las capas de la ilustración');
    this.backdrop = first;
    this.behind = second;
    this.portrait = query(this.root, '.story-portrait');
    this.particles = query(this.root, '.story-particles');
    this.particles.append(...particleSpans());
    this.video = query(this.root, '.story-video');
    // El video termina en su último cuadro y la escena sigue sola.
    this.video.addEventListener('ended', () => {
      if (!this.video.hidden) this.advance();
    });
    this.skip.addEventListener('click', (event) => {
      event.stopPropagation();
      this.finishScene();
    });
    query(this.root, '.story-close').addEventListener('click', (event) => {
      event.stopPropagation();
      this.hide();
      this.actions.close();
    });
    this.root.addEventListener('click', () => {
      if (this.card.hidden) this.advance();
    });
  }

  get visible(): boolean {
    return !this.root.hidden;
  }

  hide(): void {
    this.root.hidden = true;
    this.release(false);
    this.stopVideo();
  }

  /**
   * Muestra una escena desde su primera línea; con `skippable`, aparece "Saltar escena". Con
   * `over` (lo que se dice en una zona de la aventura), el fondo deja ver la partida detenida.
   */
  showScene(scene: StoryScene, skippable: boolean, over = false): void {
    this.open();
    this.root.classList.toggle('over', over);
    this.lines = scene.lines;
    this.next = 0;
    this.alone = false;
    this.release(false);
    this.stage.replaceChildren();
    this.skip.hidden = !skippable;
    this.hint.hidden = false;
    this.setBackdrop('');
    this.setPortrait('');
    // Con retratos, el texto se corre a la derecha toda la escena (no salta de línea en línea).
    this.root.classList.toggle(
      'cast',
      scene.lines.some((line) => line.portrait),
    );
    preload(scene);
    this.advance();
  }

  /** La tarjeta antes de un combate: qué es, contra quién y cuántas continuaciones quedan. */
  showFight(fight: StoryFight, continues: number, maxContinues: number): void {
    this.open();
    this.stage.replaceChildren();
    this.skip.hidden = true;
    this.hint.hidden = true;
    const rules = [`${modeText(fight.mode)} · IA ${BOT_LEVEL_NAMES[fight.botLevel]}`];
    if (fight.foeGlyphs > 0)
      rules.push(
        fight.foeGlyphs === 1
          ? 'Tu rival empieza con un Glifo'
          : `Tu rival empieza con ${fight.foeGlyphs} Glifos`,
      );
    if (fight.omenId) rules.push('Con el Presagio de su Linaje');
    const dots = Array.from({ length: maxContinues }, (_, i) => (i < continues ? '●' : '○')).join(
      ' ',
    );
    this.card.innerHTML = `
      <span class="story-card-act">Acto ${fight.act}</span>
      <h2 class="story-card-title"></h2>
      <ul class="story-card-rules"></ul>
      <p class="story-card-continues"><span>Continuaciones</span> <strong class="story-card-dots"></strong></p>
      <button type="button" class="primary story-go">${MENU_ICONS.duel}<span>Al combate</span></button>`;
    query(this.card, '.story-card-title').textContent = `Combate ${fight.number} · ${fight.title}`;
    query(this.card, '.story-card-rules').replaceChildren(...rules.map((r) => el('li', '', r)));
    query(this.card, '.story-card-dots').textContent = dots;
    query(this.card, '.story-go').addEventListener('click', () => {
      this.hide();
      this.actions.fight(fight);
    });
    this.card.hidden = false;
  }

  /** Llegaste al final de lo que hay por ahora (con `note`, otro texto que el de la Historia). */
  showEnd(note?: string): void {
    this.open();
    this.stage.replaceChildren();
    this.skip.hidden = true;
    this.hint.hidden = true;
    this.card.innerHTML = `
      <h2 class="story-card-title">La Historia sigue pronto</h2>
      <p class="story-card-note"></p>
      <button type="button" class="secondary story-again">Volver a empezar</button>`;
    query(this.card, '.story-card-note').textContent =
      note ??
      'Ya viste los actos 1 y 2. El acto 3, el Guardián y los finales llegan en la próxima versión.';
    query(this.card, '.story-again').addEventListener('click', () => this.actions.restart());
    this.card.hidden = false;
  }

  private open(): void {
    this.release(false);
    this.root.hidden = false;
    this.card.hidden = true;
    this.root.classList.remove('cast', 'murmuring', 'over');
    this.setBackdrop('');
    this.setPortrait('');
  }

  /** Cambia la ilustración de fondo, con un fundido; vacío la quita. */
  private setBackdrop(name: string): void {
    if (name === this.backdropName) return;
    this.backdropName = name;
    this.root.classList.toggle('illustrated', !!name);
    // La que estaba se va fundiendo debajo (sin cortar su movimiento) y la nueva entra encima.
    const leaving = this.backdrop;
    leaving.classList.remove('shown');
    const motion = BACKDROP_MOTION[name];
    this.particles.dataset.kind = motion?.particles ?? '';
    if (!name) return;
    const next = this.behind;
    this.behind = leaving;
    this.backdrop = next;
    // Sin movimiento un instante: así la cámara empieza de nuevo con la ilustración nueva.
    next.removeAttribute('data-drift');
    // La cámara se acerca hacia la altura de lo importante, para no sacarlo de cuadro.
    const focus = `50% ${motion?.focus ?? 50}%`;
    next.style.backgroundPosition = focus;
    next.style.transformOrigin = focus;
    next.style.backgroundImage = `url("${backdropUrl(name)}")`;
    // Encima de la que se va (las dos siguen debajo del video y del texto).
    leaving.after(next);
    void next.offsetWidth;
    next.dataset.drift = motion?.drift ?? 'in';
    next.classList.add('shown');
  }

  /** Muestra el retrato de quien habla; vacío lo esconde. */
  private setPortrait(name: string): void {
    if (name === this.portraitName) return;
    this.portraitName = name;
    this.portrait.hidden = !name;
    if (!name) return;
    this.portrait.src = portraitUrl(name);
    this.portrait.classList.remove('shown');
    void this.portrait.offsetWidth;
    this.portrait.classList.add('shown');
  }

  /** Muestra la línea siguiente; sin más líneas, termina la escena. */
  private advance(): void {
    window.clearTimeout(this.silenceTimer);
    // Un toque mientras la ilustración se ve sola trae su línea de inmediato.
    if (this.held) {
      this.release(true);
      return;
    }
    const line = this.lines[this.next];
    // Un toque durante el video lo termina; si sigue otro video, empieza enseguida.
    if (!line?.video) this.stopVideo();
    if (!line) {
      this.finishScene();
      return;
    }
    this.next++;
    if (line.video) {
      this.playVideo(line.video);
      return;
    }
    if (line.style === 'silence') {
      // Solo mirar: la ilustración entra limpia y la escena sigue sola.
      if (line.backdrop !== undefined) this.setBackdrop(line.backdrop);
      this.setPortrait('');
      this.stage.replaceChildren();
      this.root.classList.add('viewing');
      this.silenceTimer = window.setTimeout(() => this.advance(), SILENCE_MS);
      return;
    }
    this.root.classList.remove('viewing');
    // Una ilustración nueva entra sola y limpia: primero se mira, después se lee.
    if (line.backdrop && line.backdrop !== this.backdropName) {
      this.setBackdrop(line.backdrop);
      this.setPortrait('');
      this.stage.replaceChildren();
      this.root.classList.add('viewing');
      this.held = line;
      this.heldTimer = window.setTimeout(() => this.release(true), ART_ALONE_MS);
      return;
    }
    this.show(line);
  }

  /** Suelta la línea que esperaba a la ilustración: la muestra o, al salir, la descarta. */
  private release(show: boolean): void {
    window.clearTimeout(this.heldTimer);
    const line = this.held;
    this.held = null;
    this.root.classList.remove('viewing');
    if (show && line) this.show(line);
  }

  private show(line: StoryLine): void {
    if (line.backdrop !== undefined) this.setBackdrop(line.backdrop);
    // El retrato se queda mientras hablas tú o se describe algo: es con quien conversas.
    if (line.portrait) this.setPortrait(line.portrait);
    this.root.classList.toggle('murmuring', line.style === 'murmur');
    const alone = line.style === 'title' || line.style === 'logo' || line.style === 'murmur';
    if (alone) this.setPortrait('');
    if (alone || this.alone) this.stage.replaceChildren();
    this.alone = alone;
    this.stage.classList.toggle('alone', alone);
    this.stage.append(lineElement(line));
    // Las de más arriba se apagan y, pasadas unas cuantas, se van.
    const shown = [...this.stage.children];
    const visible = this.backdropName ? VISIBLE_LINES_ILLUSTRATED : VISIBLE_LINES;
    shown.slice(0, -visible).forEach((old) => {
      old.remove();
    });
    this.fitStage();
    const kept = [...this.stage.children];
    kept.forEach((item, i) => {
      item.classList.toggle('past', i < kept.length - 1);
    });
  }

  /**
   * Si lo que queda no cabe en la franja (una estrofa larga, un celular bajo), se van las líneas
   * de arriba hasta que cabe: nunca se corta una línea a la mitad. Si la última sola tampoco
   * cabe, la franja crece para ella.
   */
  private fitStage(): void {
    this.stage.classList.remove('tall');
    const overflows = (): boolean => {
      const last = this.stage.lastElementChild as HTMLElement | null;
      if (!last) return false;
      const room =
        this.stage.clientHeight - Number.parseFloat(getComputedStyle(this.stage).paddingBottom);
      return last.offsetTop + last.offsetHeight > room + 1;
    };
    while (this.stage.childElementCount > 1 && overflows()) this.stage.firstElementChild?.remove();
    if (overflows()) this.stage.classList.add('tall');
  }

  /** Un video a pantalla completa, sin sonido (el iPhone solo los reproduce así sin un toque). */
  private playVideo(name: string): void {
    this.setBackdrop('');
    this.setPortrait('');
    this.stage.replaceChildren();
    this.root.classList.add('viewing', 'filming');
    this.video.src = videoUrl(name);
    this.video.hidden = false;
    this.video.currentTime = 0;
    // Si el celular no lo deja reproducir, se sigue con la escena.
    void this.video.play().catch(() => this.advance());
  }

  private stopVideo(): void {
    if (this.video.hidden) return;
    this.video.pause();
    this.video.hidden = true;
    this.video.removeAttribute('src');
    this.video.load();
    this.root.classList.remove('filming');
  }

  private finishScene(): void {
    window.clearTimeout(this.silenceTimer);
    this.stopVideo();
    this.release(false);
    this.lines = [];
    this.next = 0;
    this.actions.sceneDone();
  }
}

/**
 * Las partículas, cada una con su lugar, tamaño, ritmo y desvío. Salen de una fórmula fija y
 * no al azar: así se reparten parejas por la pantalla y nunca se amontonan.
 */
function particleSpans(): HTMLElement[] {
  return Array.from({ length: PARTICLE_COUNT }, (_, i) => {
    const dot = el('span', 'story-particle');
    const spread = (i * 37) % 100;
    dot.style.setProperty('--x', `${4 + spread * 0.92}%`);
    dot.style.setProperty('--size', `${2 + (i % 3)}px`);
    dot.style.setProperty('--time', `${9 + ((i * 7) % 8)}s`);
    dot.style.setProperty('--delay', `-${(i * 5) % 14}s`);
    dot.style.setProperty('--wander', `${((i * 13) % 9) - 4}vw`);
    return dot;
  });
}

/** Pide de antemano las imágenes de la escena, para que no aparezcan a medio cargar. */
function preload(scene: StoryScene): void {
  for (const line of scene.lines) {
    if (line.backdrop) new Image().src = backdropUrl(line.backdrop);
    if (line.video) {
      const link = document.createElement('link');
      link.rel = 'preload';
      link.as = 'video';
      link.href = videoUrl(line.video);
      document.head.append(link);
    }
    if (line.portrait) new Image().src = portraitUrl(line.portrait);
  }
}

function lineElement(line: StoryLine): HTMLElement {
  const item = el('p', `story-line story-${line.style}`);
  if (line.style === 'logo') {
    const logo = el('img', 'story-logo');
    logo.src = '/logo.webp';
    logo.alt = line.text;
    item.append(logo);
    return item;
  }
  if (line.style === 'title') {
    item.append(el('strong', 'story-title', line.text));
    if (line.who) item.append(el('span', 'story-subtitle', line.who));
    return item;
  }
  // Sobre una ilustración el retrato va chico, junto al nombre, para no tapar el arte.
  if (line.portrait) {
    const face = el('img', 'story-face');
    face.src = portraitUrl(line.portrait);
    face.alt = '';
    item.append(face);
  }
  if (line.who) {
    const who = el('span', 'story-who', line.who);
    if (line.color) who.style.color = line.color;
    item.append(who);
  }
  item.append(el('span', 'story-text', line.text));
  return item;
}
