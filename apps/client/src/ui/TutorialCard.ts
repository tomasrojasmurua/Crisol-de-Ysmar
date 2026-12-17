import { ELEMENTS } from '@crisol/content';
import type { ElementId } from '@crisol/core';
import type { Tutorial, TutorialGesture } from '../game/Tutorial';
import { comboStepsView, spellStepsView } from './comboSteps';
import { el, query } from './dom';
import { masterFace, masterPainting } from './masterArt';
import { MENU_ICONS } from './menuIcons';
import { richText } from './richText';

/** Recién aparecido un paso, jugar todavía no lo recoge: alcanza a leerse. */
const READ_GRACE_MS = 1500;
/** Cuánto queda a la vista lo que dice el maestro al cumplir un paso. */
const SPEECH_MS = 3200;

/** Un punto de la pantalla, en píxeles desde arriba a la izquierda. */
export interface ScreenPoint {
  readonly x: number;
  readonly y: number;
}

/**
 * La guía del tutorial, en la voz del maestro de tu aldea (su retrato y su nombre, como en la
 * Historia). Arriba al centro, en dos tamaños:
 *
 * - Recogida: una sola línea con el capítulo, la orden corta, los signos del hechizo o combo y
 *   cuánto llevas. Es lo que queda mientras juegas, para no tapar el muñeco ni los botones.
 * - Desplegada: además, la explicación completa y los botones (Siguiente, Saltar capítulo).
 *
 * Cada paso nuevo aparece desplegado y se recoge al empezar a jugar (moverte, tejer o girar la
 * cámara), nunca por tiempo: así alcanza a leerse con calma. Tocar la línea la despliega o la
 * recoge. Los pasos que solo se leen quedan desplegados: ahí no hay nada que hacer en la partida.
 * Si llevas rato sin lograr un paso, se despliega con una pista y ya no se recoge sola.
 *
 * La bienvenida es una escena: el retrato grande sobre la arena oscurecida y una línea por toque.
 * Al cumplir un paso, el maestro a veces dice algo bajo la guía. Y en los pasos que piden un
 * gesto (caminar, girar la cámara, tocar al muñeco, arrastrar ✦) una mano lo dibuja hasta que lo
 * logras.
 */
export class TutorialCard {
  private readonly root: HTMLElement;
  private readonly bar: HTMLButtonElement;
  /** El retrato chico del maestro en la línea. */
  private readonly face: HTMLImageElement;
  /** La escena de la bienvenida: oscurece la arena y pone el retrato grande. */
  private readonly scene: HTMLElement;
  private readonly scenePortrait: HTMLElement;
  /** Lo que dice el maestro al abrir el paso, en cursiva sobre la orden. */
  private readonly say: HTMLElement;
  /** Lo que dice el maestro al cumplir un paso, un momento bajo la guía. */
  private readonly speech: HTMLElement;
  private speechTimer = 0;
  /** La mano que dibuja el gesto del paso. */
  private readonly hand: HTMLElement;
  private handShown = false;
  private readonly chapterBadge: HTMLElement;
  private readonly goal: HTMLElement;
  private readonly signs: HTMLElement;
  private readonly progress: HTMLElement;
  private readonly kicker: HTMLElement;
  private readonly dots: HTMLElement;
  /** "Botón nuevo: Tormenta", cuando el paso estrena un elemento. */
  private readonly fresh: HTMLElement;
  private readonly text: HTMLElement;
  private readonly next: HTMLButtonElement;
  private readonly actions: HTMLElement;
  private readonly finish: HTMLElement;
  private tutorial: Tutorial | null = null;
  private element: ElementId = 'brasa';
  private expanded = true;
  private shownAt = 0;
  /** La pista para quien se trabó (ver `Tutorial.hint`). */
  private readonly hint: HTMLElement;
  /** El ✓ que salta al cumplir un paso. */
  private readonly check: HTMLElement;
  /** Ya se mostró la pista de este paso: la guía queda abierta hasta que lo logres. */
  private hinted = false;

  constructor(
    parent: HTMLElement,
    onFreePlay: () => void,
    /** Terminado el tutorial: al Grimorio, donde quedó lo aprendido (y de ahí al menú). */
    onGrimoire: () => void,
    /** Avisa que el tutorial avanzó con un botón (Siguiente o Saltar). */
    private readonly onAdvance: () => void = () => {},
  ) {
    this.root = el('section', 'tutorial-card');
    this.root.hidden = true;
    this.root.innerHTML = `
      <button type="button" class="tutorial-bar" aria-expanded="true">
        <img class="tutorial-face" alt="" />
        <span class="tutorial-head">
          <span class="tutorial-kicker"><span class="tutorial-chapter"></span><span class="tutorial-kicker-title"></span><span class="tutorial-dots" aria-hidden="true"></span></span>
          <span class="tutorial-goal"></span>
        </span>
        <span class="tutorial-signs"></span>
        <span class="tutorial-progress" hidden></span>
        <span class="tutorial-toggle" aria-hidden="true"></span>
      </button>
      <div class="tutorial-more">
        <p class="tutorial-say" hidden></p>
        <span class="tutorial-fresh" hidden></span>
        <p class="tutorial-hint" hidden></p>
        <p class="tutorial-text"></p>
        <div class="tutorial-actions">
          <button type="button" class="primary tutorial-next"><span>Siguiente</span></button>
        </div>
        <div class="tutorial-finish" hidden>
          <button type="button" class="secondary tutorial-free">Práctica libre</button>
          <button type="button" class="primary tutorial-menu">${MENU_ICONS.grimoire}<span>Grimorio</span></button>
        </div>
      </div>`;
    this.check = el('span', 'tutorial-check', '✓');
    this.check.setAttribute('aria-hidden', 'true');
    this.root.append(this.check);
    this.speech = el('p', 'tutorial-speech');
    this.speech.hidden = true;
    this.speech.setAttribute('aria-live', 'polite');
    this.root.append(this.speech);
    this.hand = el('div', 'tutorial-hand');
    this.hand.hidden = true;
    this.hand.setAttribute('aria-hidden', 'true');
    this.hand.innerHTML =
      '<span class="tutorial-hand-trail"></span><span class="tutorial-hand-finger"></span>';
    this.scene = el('div', 'tutorial-scene');
    this.scene.hidden = true;
    this.scene.setAttribute('aria-hidden', 'true');
    // El cuadro entero del maestro (con su vela), de fondo y moviéndose lento, como las
    // ilustraciones de la Historia.
    this.scenePortrait = el('div', 'tutorial-scene-art');
    this.scene.append(this.scenePortrait);
    parent.append(this.scene, this.hand, this.root);
    this.bar = query(this.root, '.tutorial-bar');
    this.face = query(this.root, '.tutorial-face');
    this.say = query(this.root, '.tutorial-say');
    this.chapterBadge = query(this.root, '.tutorial-chapter');
    this.goal = query(this.root, '.tutorial-goal');
    this.signs = query(this.root, '.tutorial-signs');
    this.progress = query(this.root, '.tutorial-progress');
    this.kicker = query(this.root, '.tutorial-kicker-title');
    this.dots = query(this.root, '.tutorial-dots');
    this.fresh = query(this.root, '.tutorial-fresh');
    this.hint = query(this.root, '.tutorial-hint');
    this.text = query(this.root, '.tutorial-text');
    this.next = query(this.root, '.tutorial-next');
    this.actions = query(this.root, '.tutorial-actions');
    this.finish = query(this.root, '.tutorial-finish');
    this.bar.addEventListener('click', () => {
      if (!this.collapsible) return;
      this.setExpanded(!this.expanded);
      // Abierta a mano, no se cierra sola enseguida: se lee con calma.
      this.shownAt = performance.now();
    });
    this.next.addEventListener('click', () => {
      this.tutorial?.next();
      this.onAdvance();
      this.render();
    });
    // En la escena, tocar en cualquier parte avanza, como en la Historia.
    this.scene.addEventListener('click', () => {
      if (!this.tutorial?.step?.scene) return;
      this.next.click();
    });
    query(this.root, '.tutorial-free').addEventListener('click', onFreePlay);
    query(this.root, '.tutorial-menu').addEventListener('click', onGrimoire);
  }

  /** Empieza a guiar, con el maestro del linaje del jugador. */
  show(tutorial: Tutorial, element: ElementId): void {
    this.tutorial = tutorial;
    this.element = element;
    const color = ELEMENTS.find((e) => e.id === element)?.color ?? '#d8bf8a';
    this.root.style.setProperty('--master', color);
    this.speech.style.setProperty('--master', color);
    const master = tutorial.master;
    this.face.hidden = !master;
    if (master) {
      const face = masterFace(master.portrait);
      if (this.face.getAttribute('src') !== face) this.face.src = face;
      this.scenePortrait.style.backgroundImage = `url(${masterPainting(master.portrait)})`;
    }
    this.render();
    this.root.hidden = false;
  }

  hide(): void {
    this.tutorial = null;
    this.root.hidden = true;
    this.scene.hidden = true;
    this.speech.hidden = true;
    this.root.classList.remove('scene');
    this.showHand(false);
  }

  /** El linaje que guía (para la tarjeta de fin). */
  get school(): ElementId {
    return this.element;
  }

  /** Vuelve a dibujar el paso actual (al avanzar): aparece desplegado. */
  render(): void {
    const tutorial = this.tutorial;
    if (!tutorial) return;
    const step = tutorial.step;
    this.root.classList.remove('advance');
    void this.root.offsetWidth;
    this.root.classList.add('advance');
    const chapter = tutorial.chapter;
    this.hinted = false;
    this.hint.hidden = true;
    if (!step || !chapter) {
      this.chapterBadge.textContent = '✦';
      this.goal.textContent = '¡Tutorial terminado!';
      this.signs.replaceChildren();
      this.kicker.textContent = 'Tutorial';
      this.dots.replaceChildren();
      this.fresh.hidden = true;
      this.text.textContent =
        'Lo que aprendiste quedó en tu Grimorio, con tu combo. Ahí puedes leer cada hechizo y ' +
        'pensar tu próxima partida. Los combos que faltan se descubren jugando.';
      this.progress.hidden = true;
      this.actions.hidden = true;
      this.finish.hidden = false;
      this.say.hidden = true;
      this.setScene(false);
      this.showHand(false);
      this.setExpanded(true);
      return;
    }
    const reading = step.goal.kind === 'read';
    const extra = tutorial.chapter?.extra === true;
    // La bienvenida no cuenta como lección: el "1/9" empieza en Moverse.
    const welcome = tutorial.chapters[0]?.steps[0]?.scene === true;
    const number = tutorial.chapterNumber - (welcome ? 1 : 0);
    const total = tutorial.mainCount - (welcome ? 1 : 0);
    this.chapterBadge.textContent = extra || step.scene ? '' : `${number}/${total} · `;
    this.setScene(step.scene === true);
    this.goal.replaceChildren(richText(step.short ?? step.title));
    const signs = step.combo
      ? [comboStepsView(step.combo)]
      : step.spell
        ? [spellStepsView([step.spell])]
        : [];
    this.signs.replaceChildren(...signs);
    // Un solo contador: el capítulo va en la línea ("4/11"); los pasos del capítulo, en puntitos.
    this.kicker.textContent = chapter.title;
    const steps = chapter.steps.length;
    this.dots.replaceChildren(
      ...(steps > 1
        ? chapter.steps.map((_, i) =>
            el('span', i < tutorial.stepNumber ? 'tutorial-dot done' : 'tutorial-dot'),
          )
        : []),
    );
    this.dots.parentElement?.setAttribute(
      'aria-label',
      steps > 1 ? `${chapter.title}, paso ${tutorial.stepNumber} de ${steps}` : chapter.title,
    );
    const master = tutorial.master;
    const say = step.scene ? '' : (step.say ?? '');
    this.say.hidden = say === '' || !master;
    // Sin su nombre: su cara ya está en la línea de arriba.
    this.say.textContent = say && master ? say : '';
    const fresh = step.fresh ?? [];
    this.fresh.hidden = fresh.length === 0;
    this.fresh.replaceChildren(
      ...(fresh.length > 0
        ? [
            fresh.length > 1 ? 'Botones nuevos: ' : 'Botón nuevo: ',
            richText(fresh.map((e) => `{${e}}`).join(' y ')),
          ]
        : []),
    );
    this.text.replaceChildren(richText(step.text));
    this.refreshProgress();
    this.actions.hidden = false;
    this.next.hidden = !reading;
    this.finish.hidden = true;
    this.next.replaceChildren(
      el(
        'span',
        '',
        step.exam ? 'Al Crisol' : step.scene && this.isLastScene() ? 'Empezar' : 'Siguiente',
      ),
    );
    this.handShown = false;
    this.showHand(true);
    this.root.classList.toggle('reading', reading);
    this.setExpanded(true);
    this.shownAt = performance.now();
  }

  /**
   * Cumpliste un paso que se hace jugando: salta un ✓ junto a la guía y, si tiene algo que
   * decir, el maestro lo dice un momento bajo ella.
   */
  celebrate(line: string | null = null): void {
    this.check.classList.remove('pop');
    void this.check.offsetWidth;
    this.check.classList.add('pop');
    if (line) this.speak(line);
  }

  /** Lo que dice el maestro, un momento bajo la guía. */
  speak(line: string): void {
    const master = this.tutorial?.master;
    if (!master) return;
    this.speech.replaceChildren(el('strong', '', master.shortName), ` ${line}`);
    this.speech.hidden = false;
    this.speech.classList.remove('in');
    void this.speech.offsetWidth;
    this.speech.classList.add('in');
    window.clearTimeout(this.speechTimer);
    this.speechTimer = window.setTimeout(() => {
      this.speech.hidden = true;
    }, SPEECH_MS);
  }

  /** Si la mano de este paso va pegada a algo de la pantalla (el muñeco o ✦). */
  get anchoring(): boolean {
    const gesture = this.tutorial?.gesture;
    return (
      this.handShown && (gesture === 'tapDummy' || gesture === 'dragCast' || gesture === 'holdCast')
    );
  }

  /**
   * Cada cuadro: lleva la mano adonde está el muñeco en pantalla (el paso de tocarlo) o a ✦.
   * Sin muñeco a la vista, la mano no se muestra en ese paso.
   */
  place(dummy: ScreenPoint | null, cast: ScreenPoint | null): void {
    const gesture = this.tutorial?.gesture ?? null;
    if (!this.handShown || gesture === null) return;
    const at =
      gesture === 'tapDummy'
        ? dummy
        : gesture === 'dragCast' || gesture === 'holdCast'
          ? cast
          : null;
    const anchored = gesture === 'tapDummy' || gesture === 'dragCast' || gesture === 'holdCast';
    if (anchored) {
      this.hand.style.visibility = at ? 'visible' : 'hidden';
      if (at) this.hand.style.transform = `translate(${Math.round(at.x)}px, ${Math.round(at.y)}px)`;
    }
  }

  /** Muestra (o esconde) la mano del gesto del paso actual. */
  private showHand(on: boolean): void {
    const gesture: TutorialGesture | null = on ? (this.tutorial?.gesture ?? null) : null;
    this.handShown = gesture !== null;
    this.hand.hidden = gesture === null;
    if (gesture === null) return;
    this.hand.dataset.gesture = gesture;
    const anchored = gesture === 'tapDummy' || gesture === 'dragCast' || gesture === 'holdCast';
    this.hand.style.transform = '';
    this.hand.style.visibility = anchored ? 'hidden' : 'visible';
  }

  /** La bienvenida: el retrato grande y la arena oscura detrás. */
  private setScene(on: boolean): void {
    this.scene.hidden = !on;
    this.root.classList.toggle('scene', on);
  }

  private isLastScene(): boolean {
    const tutorial = this.tutorial;
    const next = tutorial?.chapter?.steps[tutorial.stepNumber];
    return next === undefined || !next.scene;
  }

  /**
   * El jugador empezó a jugar (se movió, tejió o giró la cámara): la guía se recoge a su línea.
   * No pasa en los pasos de leer ni apenas aparecido el paso.
   */
  collapse(): void {
    if (!this.expanded || !this.collapsible) return;
    if (this.hinted) return;
    if (performance.now() - this.shownAt < READ_GRACE_MS) return;
    this.setExpanded(false);
  }

  /**
   * La cuenta del paso ("3 de 5") y los avisos, sin volver a animar la tarjeta. Si te trabaste,
   * despliega la pista; devuelve true en ese momento, para que brille el botón que toca.
   */
  refreshProgress(): boolean {
    const progress = this.tutorial?.progress ?? '';
    if (this.progress.textContent !== progress) this.progress.textContent = progress;
    this.progress.hidden = progress === '';
    const hint = this.tutorial?.hint ?? '';
    if (hint === '' || this.hinted) return false;
    this.hinted = true;
    const master = this.tutorial?.master;
    this.hint.replaceChildren(
      master ? `${master.stuck} ` : el('strong', '', 'Pista: '),
      richText(hint),
    );
    this.hint.hidden = false;
    // La pista toma el lugar de lo que dijo al abrir el paso: la guía no crece.
    this.say.hidden = true;
    this.setExpanded(true);
    this.showHand(true);
    return true;
  }

  /** Si la guía se puede recoger: solo en pasos que se hacen jugando. */
  private get collapsible(): boolean {
    const goal = this.tutorial?.step?.goal;
    return goal !== undefined && goal.kind !== 'read';
  }

  private setExpanded(value: boolean): void {
    this.expanded = value;
    this.root.classList.toggle('collapsed', !value);
    this.root.classList.toggle('collapsible', this.collapsible);
    this.bar.setAttribute('aria-expanded', String(value));
  }
}
