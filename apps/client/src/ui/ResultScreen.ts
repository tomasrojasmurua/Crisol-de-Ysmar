import { masterOf, masterPortrait, type SealData } from '@crisol/content';
import type { Weave } from '@crisol/core';
import type { AchievementStep } from '../game/Achievements';
import type { WizardStory } from '../game/MatchStory';
import type { LessonPage, MatchLesson } from '../game/matchLesson';
import type { Counsel } from '../game/mentorAdvice';
import { progressItem } from './achievementView';
import { comboStepsView } from './comboSteps';
import { el, query } from './dom';
import { colorOf, weaveOrbs, withRecipes } from './GrimoireBook';
import { type HighlightView, highlightCard } from './HighlightCard';
import { elementIcon } from './icons';
import { MENU_ICONS } from './menuIcons';
import {
  beastsTab,
  damageTab,
  formatNumber,
  lifeTab,
  MATCH_TABS,
  type MatchTab,
  spellsTab,
  witsTab,
} from './resultTabs';
import { setTitle } from './titleArt';

export type Outcome = 'win' | 'loss' | 'draw';

/** Un bando en el marcador final. */
export interface ResultTeam {
  /** "Tú", "Tu equipo", el nombre del rival o "Equipo rival". */
  readonly label: string;
  readonly color: string;
  readonly wins: number;
  readonly own: boolean;
  readonly winner: boolean;
}

/** El cuadro de un mago en el resumen: lo que hizo en toda la partida. */
export interface ResultPlayer {
  readonly name: string;
  readonly color: string;
  readonly own: boolean;
  readonly damage: number;
  readonly knockouts: number;
  readonly falls: number;
  readonly casts: number;
  /** Su hechizo más usado, o null si no lanzó nada. */
  readonly favorite: { readonly name: string; readonly weave: Weave } | null;
  /** Quien hizo más daño en la partida. */
  readonly top: boolean;
  /**
   * Cada uno por su cuenta (1v1 y todos contra todos): sus rondas ganadas van en su cuadro, en
   * vez de un marcador aparte que no cabría con 6 magos.
   */
  readonly rounds?: { readonly wins: number; readonly winner: boolean } | undefined;
  /** Para las pestañas de la partida (sin ellos, la pestaña muestra lo que hay). */
  readonly taken?: number;
  readonly reactions?: number;
  readonly beasts?: number;
  /** Sus hechizos más usados, con cuántas veces salió cada uno. */
  readonly spells?: readonly {
    readonly name: string;
    readonly weave: Weave;
    readonly count: number;
  }[];
  /** Cómo fue su partida en el tiempo (ver `MatchStory`). */
  readonly story?: WizardStory | undefined;
  /** Hechizos distintos que lanzó. */
  readonly variety?: number;
  /** Sus sellos de la partida (ver `game/matchSeals.ts`): los ven todos. */
  readonly seals?: readonly SealData[];
  /** Solo en tu cuadro: lo que superó tus mejores marcas ("Daño", "Variedad"). */
  readonly records?: readonly string[];
}

/** El eje del tiempo de la partida: cuánto duró y dónde empezó cada ronda (en segundos). */
export interface ResultTimeline {
  readonly duration: number;
  readonly rounds: readonly number[];
  /** Cada cuántos segundos hay un punto en `WizardStory.damage`. */
  readonly sample: number;
}

/** Una página del Grimorio que se abre desde el resultado. */
export type ResultPage =
  | { readonly kind: 'spell'; readonly weave: Weave }
  | { readonly kind: 'combo'; readonly id: string }
  | { readonly kind: 'book' }
  /** El consejo de tu maestro, con su página en Tu tríada. */
  | { readonly kind: 'counsel' }
  /** La lección: un hechizo rival (Cómo responderle), un estado (Cómo salir) o tu plan. */
  | LessonPage;

/** Lo que la partida deja para tu Grimorio, en una franja que lleva a cada página. */
export interface ResultGrimoire {
  /** Lo que la partida te devuelve al libro: una sola lección (ver `chooseLesson`). */
  readonly lesson: MatchLesson | null;
  /** El consejo de tu maestro: si hay, va en lugar de la lección (una sola voz). */
  readonly counsel?: Counsel | null | undefined;
  /** Los hechizos que descubriste en la partida, en orden. */
  readonly discovered: readonly { readonly weave: Weave; readonly name: string }[];
  /** Los combos que aparecieron en el Grimorio con esta partida. */
  readonly combos: readonly {
    readonly id: string;
    readonly name: string;
    readonly steps: Parameters<typeof comboStepsView>[0]['steps'];
  }[];
}

/** Cuántas tarjetas caben en la franja: lo demás se cuenta en un "+N". */
const GRIMOIRE_CHIPS = 2;

export interface ResultSummary {
  readonly outcome: Outcome;
  /** Debajo del título: quién ganó, o nada si ganaste tú. */
  readonly detail: string;
  readonly teams: readonly ResultTeam[];
  readonly roundsToWin: number;
  /** Un cuadro por mago, tu bando primero. Vacío, no se muestra el resumen. */
  readonly players: readonly ResultPlayer[];
  /** Lo que dice tu maestro (sin Linaje elegido, nada). */
  readonly master?:
    | { readonly name: string; readonly line: string; readonly color: string }
    | undefined;
  /**
   * Un combate de la Historia: cómo salió, bajo el título.
   * Cambia además lo que dicen Revancha y Menú.
   */
  readonly path?: ResultPath | undefined;
  /** La mejor jugada de la partida, sobre los cuadros de cada mago. */
  readonly highlight?: HighlightView | undefined;
  /** Si se puede volver a ver su repetición (un botón en la franja de la jugada). */
  readonly replay?: boolean | undefined;
  /** Lo nuevo para tu Grimorio; sin nada que mostrar, la franja no aparece. */
  readonly grimoire?: ResultGrimoire | undefined;
  /** El tiempo de la partida, para los gráficos; sin él no hay pestañas de detalle. */
  readonly timeline?: ResultTimeline | undefined;
  /** Los hechiceros que te ganaste con esta partida (sus nombres). */
  readonly unlocked?: readonly string[] | undefined;
  /** Los logros que avanzaron con esta partida (los que subieron de nivel primero). */
  readonly progress?: readonly AchievementStep[] | undefined;
}

/** Cómo salió el combate de la Historia, bajo el título. */
export interface ResultPath {
  /** "Combate 2 · La ronda". */
  readonly title: string;
  readonly passed: boolean;
  /** "ganado", "perdido"… */
  readonly status: string;
  /** Cómo sigue la historia, o cuántas continuaciones quedan. */
  readonly note: string;
  /** Lo que dice Revancha ("Seguir", "Reintentar"). */
  readonly again: string;
  /** Lo que dice Menú. */
  readonly back: string;
}

/** En red, cómo va la revancha (la empiezan todos los conectados). */
export interface RematchView {
  readonly asked: number;
  readonly needed: number;
  readonly mine: boolean;
}

/** Cómo se sintió la partida en red: lo que se elige al final (va al registro). */
export const OPINIONS = ['Fluida', 'Con tirones', 'Muy trabada'] as const;
export type Opinion = (typeof OPINIONS)[number];

/** Recibe la opinión al tocarla y, si escribe algo, el comentario aparte. */
export type OpinionSink = (opinion: Opinion | null, comment: string) => void;

/** El paso del final que se ve. */
type ResultStep = 'verdict' | 'match' | 'close';

/** Cuánto se queda el veredicto antes de pasar solo a la partida. */
const VERDICT_MS = 3500;

const TITLES: Record<Outcome, string> = { win: 'Victoria', loss: 'Derrota', draw: 'Empate' };

/**
 * Emblema sobre el título: un cristal con la estrella de Lanzar, que en la victoria irradia. En la derrota el cristal está
 * trizado y sin estrella; en el empate, la estrella queda hueca.
 */
const CREST: Record<Outcome, string> = {
  win:
    '<path d="M24 4L36 20L24 44L12 20Z"/><path d="M12 20H36"/>' +
    '<path d="M24 24L26 30L32 32L26 34L24 40L22 34L16 32L22 30Z" fill="currentColor"/>' +
    '<path d="M4 14L9 16M44 14L39 16M5 27L10 26M43 27L38 26"/>',
  loss:
    '<path d="M24 4L36 20L24 44L12 20Z"/><path d="M12 20H36"/>' +
    '<path d="M27 6L22 16L27 23L21 32L24 42"/>',
  draw:
    '<path d="M24 4L36 20L24 44L12 20Z"/><path d="M12 20H36"/>' +
    '<path d="M24 24L26 30L32 32L26 34L24 40L22 34L16 32L22 30Z"/>',
};

function crest(outcome: Outcome): string {
  return (
    '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.2" ' +
    `stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${CREST[outcome]}</svg>`
  );
}

/**
 * La pantalla final de la serie: el resultado, el marcador de rondas con los colores de cada
 * bando y los botones. En red, Revancha no saca la pantalla: muestra a quién se espera, y
 * Menú siempre está a mano por si el otro ya se fue.
 */
export class ResultScreen {
  private readonly root: HTMLElement;
  private readonly crest: HTMLElement;
  private readonly title: HTMLElement;
  private readonly detail: HTMLElement;
  private readonly score: HTMLElement;
  private readonly master: HTMLElement;
  /** Los tres pasos del final: el veredicto, la partida (pestañas) y lo que sigue. */
  private step: ResultStep = 'verdict';
  private readonly tabs: HTMLElement;
  private readonly summaryTab: HTMLElement;
  private readonly detailTab: HTMLElement;
  private readonly counsel: HTMLElement;
  private readonly call: HTMLElement;
  private readonly minis: HTMLElement[];
  private shown: ResultSummary | null = null;
  private verdictTimer: number | undefined;
  /** La pregunta de cómo se jugó espera al último paso, para no tapar el veredicto. */
  private opinionWaiting: OpinionSink | null = null;
  private readonly players: HTMLElement;
  private readonly highlight: HTMLElement;
  private readonly rematchNote: HTMLElement;
  private readonly rematchButton: HTMLButtonElement;
  private readonly rematchLabel: HTMLElement;
  /** Lo que dice Revancha cuando no se espera a nadie ("Seguir" en la Historia). */
  private rematchText = 'Revancha';
  /**
   * En red, la revancha espera a que respondas "¿Cómo se jugó?" o la saltes: así todos la ven
   * antes de seguir jugando, sin obligar a nadie.
   */
  private opinionPending = false;
  private lastRematch: RematchView | null = null;
  private readonly opinionSkip: HTMLButtonElement;
  private readonly menuLabel: HTMLElement;
  private readonly path: HTMLElement;
  private readonly perf: HTMLElement;
  private readonly opinion: HTMLElement;
  private readonly opinionTitle: HTMLElement;
  private readonly opinionHint: HTMLElement;
  private closeTimer: number | undefined;
  private readonly opinionChange: HTMLButtonElement;
  private readonly opinionOptions: HTMLElement;
  private readonly opinionMore: HTMLFormElement;
  private readonly opinionInput: HTMLInputElement;
  private readonly opinionThanks: HTMLElement;
  private opinionSink: OpinionSink | null = null;
  private chosen: Opinion | null = null;
  private rematchKey = '';
  /** Ver la repetición otra vez (lo conecta quien arma la partida). */
  onReplay: (() => void) | null = null;
  /** Abrir una página del Grimorio (lo conecta quien arma la partida). */
  onGrimoire: ((page: ResultPage) => void) | null = null;
  private readonly grimoire: HTMLElement;

  constructor(parent: HTMLElement, onRematch: () => void, onMenu: () => void) {
    this.root = el('div', 'hud-result');
    this.root.hidden = true;
    this.root.innerHTML = `
      <div class="hud-result-verdict">
        <div class="hud-result-crest"></div>
        <h2></h2>
        <p class="hud-result-detail"></p>
        <p class="hud-result-path" hidden><strong></strong><span></span></p>
        <p class="hud-result-unlock" hidden><strong></strong><span>Póntelo en el Vestidor</span></p>
        <div class="hud-result-score"></div>
        <figure class="hud-result-master" hidden>
          <blockquote></blockquote>
          <figcaption></figcaption>
        </figure>
        <p class="hud-result-tap">Toca para seguir</p>
      </div>
      <section class="hud-result-match" aria-label="La partida">
        <header class="hud-result-match-head">
          <span class="hud-result-mini"></span>
          <nav class="hud-result-tabs" role="tablist" aria-label="La partida"></nav>
        </header>
        <div class="hud-result-panel">
          <div class="hud-result-summary">
            <header class="result-tab-head">
              <h3 class="result-tab-title">Resumen</h3>
              <p class="result-tab-note">Lo que hizo cada uno · en oro, lo mejor de la partida</p>
            </header>
            <div class="hud-result-summary-body">
              <div class="hud-result-highlight"></div>
              <section class="hud-result-players" aria-label="Resumen de la partida" hidden></section>
            </div>
          </div>
          <div class="hud-result-detail-tab" hidden></div>
        </div>
        <footer class="hud-result-match-foot">
          <button type="button" class="primary hud-result-continue"><span>Seguir</span></button>
        </footer>
      </section>
      <section class="hud-result-close">
        <div class="hud-result-counsel" hidden></div>
        <div class="hud-result-end">
          <span class="hud-result-mini"></span>
          <ul class="hud-result-progress" aria-label="Lo que avanzó" hidden></ul>
          <nav class="hud-result-grimoire" aria-label="Para tu Grimorio" hidden></nav>
          <p class="hud-result-rematch" hidden></p>
          <div class="hud-result-actions">
            <button type="button" class="primary rematch">${MENU_ICONS.rematch}<span>Revancha</span></button>
            <button type="button" class="secondary to-menu">${MENU_ICONS.leave}<span class="to-menu-label">Menú</span></button>
          </div>
          <button type="button" class="hud-result-back">Ver la partida</button>
          <ul class="hud-result-perf" hidden></ul>
        </div>
      </section>
      <p class="hud-result-call" hidden></p>
      <div class="hud-result-opinion" hidden>
        <div class="hud-result-opinion-card" role="dialog" aria-label="Cómo se jugó">
          <h3 class="hud-result-opinion-title">¿Cómo se jugó?</h3>
          <p class="hud-result-opinion-hint"></p>
          <div class="hud-result-opinion-options"></div>
          <form class="hud-result-opinion-more" hidden>
            <input maxlength="280" enterkeyhint="send" autocomplete="off"
              placeholder="¿Qué fue lo mejor? ¿Qué mejorarías?" aria-label="Qué fue lo mejor y qué mejorarías" />
            <button type="submit" class="primary"><span>Enviar</span></button>
          </form>
          <p class="hud-result-opinion-thanks" hidden>¡Gracias! Lo vemos para la próxima versión.</p>
          <div class="hud-result-opinion-foot">
            <button type="button" class="hud-result-opinion-change" hidden>Cambiar</button>
            <button type="button" class="hud-result-opinion-skip">Saltar</button>
          </div>
        </div>
      </div>`;
    parent.append(this.root);
    this.crest = query(this.root, '.hud-result-crest');
    this.title = query(this.root, 'h2');
    this.detail = query(this.root, '.hud-result-detail');
    this.score = query(this.root, '.hud-result-score');
    this.master = query(this.root, '.hud-result-master');
    this.tabs = query(this.root, '.hud-result-tabs');
    this.summaryTab = query(this.root, '.hud-result-summary');
    this.detailTab = query(this.root, '.hud-result-detail-tab');
    this.counsel = query(this.root, '.hud-result-counsel');
    this.call = query(this.root, '.hud-result-call');
    this.minis = [...this.root.querySelectorAll<HTMLElement>('.hud-result-mini')];
    // El veredicto se pasa tocando en cualquier parte (o solo, a los pocos segundos).
    query(this.root, '.hud-result-verdict').addEventListener('click', () => this.advance());
    query(this.root, '.hud-result-continue').addEventListener('click', () => this.setStep('close'));
    query(this.root, '.hud-result-back').addEventListener('click', () => this.setStep('match'));
    this.players = query(this.root, '.hud-result-players');
    this.highlight = query(this.root, '.hud-result-highlight');
    this.rematchNote = query(this.root, '.hud-result-rematch');
    this.rematchButton = query(this.root, '.rematch');
    this.rematchLabel = query(this.rematchButton, 'span');
    this.menuLabel = query(this.root, '.to-menu-label');
    this.path = query(this.root, '.hud-result-path');
    this.perf = query(this.root, '.hud-result-perf');
    this.grimoire = query(this.root, '.hud-result-grimoire');
    this.rematchButton.addEventListener('click', () => {
      if (!this.opinionPending) onRematch();
    });
    query(this.root, '.to-menu').addEventListener('click', onMenu);
    this.opinion = query(this.root, '.hud-result-opinion');
    this.opinionTitle = query(this.root, '.hud-result-opinion-title');
    this.opinionHint = query(this.root, '.hud-result-opinion-hint');
    this.opinionChange = query(this.root, '.hud-result-opinion-change') as HTMLButtonElement;
    this.opinionSkip = query(this.root, '.hud-result-opinion-skip') as HTMLButtonElement;
    this.opinionSkip.addEventListener('click', () => this.closeOpinion());
    this.opinionOptions = query(this.root, '.hud-result-opinion-options');
    this.opinionMore = query(this.root, '.hud-result-opinion-more') as HTMLFormElement;
    this.opinionInput = query(this.opinionMore, 'input') as HTMLInputElement;
    this.opinionThanks = query(this.root, '.hud-result-opinion-thanks');
    for (const opinion of OPINIONS) {
      const chip = el('button', 'hud-result-opinion-chip', opinion) as HTMLButtonElement;
      chip.type = 'button';
      chip.addEventListener('click', () => this.choose(opinion));
      this.opinionOptions.append(chip);
    }
    this.opinionMore.addEventListener('submit', (event) => {
      event.preventDefault();
      const comment = this.opinionInput.value.trim();
      if (comment) this.opinionSink?.(this.chosen, comment);
      this.opinionInput.blur();
      this.opinionMore.hidden = true;
      this.opinionChange.hidden = true;
      this.opinionSkip.hidden = true;
      this.opinionHint.hidden = true;
      this.opinionThanks.hidden = false;
      // El "¡Gracias!" se alcanza a leer y el cuadro se va solo.
      window.clearTimeout(this.closeTimer);
      this.closeTimer = window.setTimeout(() => this.closeOpinion(), 1300);
    });
    // Volver a las tres opciones, por si tocó la que no era.
    this.opinionChange.addEventListener('click', () => this.showOptions());
    // Que las teclas del juego (1-5, espacio) no tejan mientras escribes.
    this.opinionInput.addEventListener('keydown', (event) => event.stopPropagation());
  }

  /**
   * En red: pregunta cómo se jugó, en un cuadro al centro sobre el resultado. La respuesta sale
   * al tocarla (por si cierran la app) y el comentario, si lo escriben, sale aparte. Se puede
   * saltar; mientras está abierto, la revancha espera.
   */
  askOpinion(sink: OpinionSink): void {
    if (this.step !== 'close') {
      this.opinionWaiting = sink;
      return;
    }
    this.opinionWaiting = null;
    this.opinionSink = sink;
    this.chosen = null;
    for (const chip of this.opinionOptions.children) chip.classList.remove('selected');
    this.opinionInput.value = '';
    this.opinionThanks.hidden = true;
    window.clearTimeout(this.closeTimer);
    this.showOptions();
    this.opinion.hidden = false;
    this.opinionPending = true;
    this.renderRematch();
  }

  /** Respondió o saltó la pregunta: el cuadro se va y la revancha queda libre. */
  private closeOpinion(): void {
    window.clearTimeout(this.closeTimer);
    this.opinionInput.blur();
    this.opinion.hidden = true;
    if (!this.opinionPending) return;
    this.opinionPending = false;
    this.renderRematch();
  }

  private showOptions(): void {
    this.opinionTitle.textContent = '¿Cómo se jugó?';
    this.opinionHint.textContent = 'Tu opinión nos ayuda a mejorar el Crisol.';
    this.opinionHint.hidden = false;
    this.opinionChange.hidden = true;
    this.opinionSkip.hidden = false;
    this.opinionSkip.textContent = 'Saltar';
    this.opinionOptions.hidden = false;
    this.opinionMore.hidden = true;
  }

  private choose(opinion: Opinion): void {
    if (this.chosen !== opinion) {
      this.chosen = opinion;
      for (const chip of this.opinionOptions.children)
        chip.classList.toggle('selected', chip.textContent === opinion);
      this.opinionSink?.(opinion, '');
    }
    this.opinionTitle.textContent = `Se jugó: ${opinion}`;
    this.opinionHint.textContent = 'Si quieres, cuéntanos qué fue lo mejor y qué mejorarías.';
    this.opinionChange.hidden = false;
    this.opinionSkip.textContent = 'Listo';
    this.opinionOptions.hidden = true;
    this.opinionMore.hidden = false;
  }

  show(summary: ResultSummary): void {
    this.root.dataset.outcome = summary.outcome;
    this.crest.innerHTML = crest(summary.outcome);
    setTitle(this.title, TITLES[summary.outcome]);
    this.detail.textContent = summary.detail;
    this.detail.hidden = summary.detail === '';
    this.score.replaceChildren(
      ...summary.teams.map((team) => this.teamScore(team, summary.roundsToWin)),
    );
    this.score.hidden = summary.teams.length === 0;
    this.players.replaceChildren(
      ...(() => {
        const bests = matchBests(summary.players);
        return summary.players.map((player, i) =>
          playerCard(player, summary.roundsToWin, bests, i === bests.mvp),
        );
      })(),
    );
    this.players.hidden = summary.players.length === 0;
    // Va con los cuadros: sin resumen (entrenamiento) no hay columna donde ponerla.
    const strip =
      summary.highlight && summary.players.length > 0
        ? highlightCard(summary.highlight, 'result-highlight')
        : null;
    if (strip && summary.replay) {
      // Un botón redondo en la esquina de la franja: así no crece y todo sigue cabiendo.
      const again = el('button', 'result-highlight-replay') as HTMLButtonElement;
      again.type = 'button';
      again.setAttribute('aria-label', 'Ver repetición');
      again.title = 'Ver repetición';
      again.innerHTML = MENU_ICONS.replay;
      again.addEventListener('click', () => this.onReplay?.());
      strip.classList.add('with-replay');
      strip.append(again);
    }
    this.highlight.replaceChildren(...(strip ? [strip] : []));
    // De a 3 por fila salvo con 2 o 4 magos (1v1 y 2v2: cada bando en su fila).
    const count = summary.players.length;
    const columns = count === 2 || count === 4 ? 2 : Math.min(3, count);
    this.players.dataset.columns = String(columns);
    this.summaryTab.classList.toggle('two-rows', count > columns);
    this.root.classList.toggle('with-match', count > 0);
    for (const mini of this.minis) setTitle(mini, TITLES[summary.outcome]);
    this.shown = summary;
    this.renderTabs(summary);
    this.renderGrimoire(summary.grimoire);
    const master = summary.master;
    this.master.hidden = !master;
    if (master) {
      query(this.master, 'blockquote').textContent = master.line;
      query(this.master, 'figcaption').textContent = master.name;
      this.master.style.setProperty('--master', master.color);
    }
    const unlocked = summary.unlocked ?? [];
    const unlock = query(this.root, '.hud-result-unlock');
    unlock.hidden = unlocked.length === 0;
    query(unlock, 'strong').textContent =
      unlocked.length === 1
        ? `Hechicero nuevo: ${unlocked[0]}`
        : `Hechiceros nuevos: ${listNames(unlocked)}`;
    query(unlock, 'span').textContent =
      unlocked.length === 1 ? 'Póntelo en el Vestidor' : 'Están en el Vestidor';
    const progress = summary.progress ?? [];
    const progressList = query(this.root, '.hud-result-progress');
    progressList.hidden = progress.length === 0;
    progressList.replaceChildren(...progress.map((step) => progressItem(step.state, step.rose)));
    const path = summary.path;
    this.path.hidden = !path;
    if (path) {
      this.path.classList.toggle('passed', path.passed);
      query(this.path, 'strong').textContent = `${path.title} · ${path.status}`;
      query(this.path, 'span').textContent = path.note;
    }
    // En la Historia, Revancha sigue ahí mismo.
    this.rematchText = path?.again ?? 'Revancha';
    this.menuLabel.textContent = path?.back ?? 'Menú';
    this.opinionPending = false;
    this.rematchKey = '-';
    this.setRematch(null);
    this.opinionWaiting = null;
    this.root.hidden = false;
    this.setStep('verdict');
  }

  /** Pasa al siguiente paso: del veredicto a la partida (si hay resumen) o a lo que sigue. */
  private advance(): void {
    if (this.step !== 'verdict') return;
    this.setStep(this.shown?.players.length ? 'match' : 'close');
  }

  private setStep(step: ResultStep): void {
    window.clearTimeout(this.verdictTimer);
    this.step = step;
    this.root.dataset.step = step;
    if (step === 'verdict') this.armVerdict();
    if (step === 'close' && this.opinionWaiting) this.askOpinion(this.opinionWaiting);
    this.renderRematch();
  }

  /** El veredicto se queda unos segundos (si se ve: no mientras pasa la repetición). */
  private armVerdict(): void {
    window.clearTimeout(this.verdictTimer);
    if (this.root.hidden || this.step !== 'verdict') return;
    this.verdictTimer = window.setTimeout(() => this.advance(), VERDICT_MS);
  }

  /** Las pestañas de la partida: Resumen siempre; las demás, con la partida contada. */
  private renderTabs(summary: ResultSummary): void {
    const timeline = summary.timeline;
    const tabs = timeline ? MATCH_TABS : MATCH_TABS.filter((t) => t.id === 'summary');
    this.tabs.hidden = tabs.length < 2;
    this.tabs.replaceChildren(
      ...tabs.map((tab) => {
        const button = el('button', 'hud-result-tab', tab.label) as HTMLButtonElement;
        button.type = 'button';
        button.setAttribute('role', 'tab');
        button.dataset.tab = tab.id;
        button.addEventListener('click', () => this.openTab(tab.id));
        return button;
      }),
    );
    this.openTab('summary');
  }

  private openTab(id: MatchTab): void {
    const summary = this.shown;
    if (!summary) return;
    for (const button of this.tabs.children) {
      const on = (button as HTMLElement).dataset.tab === id;
      button.classList.toggle('selected', on);
      button.setAttribute('aria-selected', String(on));
    }
    this.summaryTab.hidden = id !== 'summary';
    this.detailTab.hidden = id === 'summary';
    const timeline = summary.timeline;
    if (id === 'summary' || !timeline) {
      this.detailTab.replaceChildren();
      return;
    }
    const players = summary.players;
    const view =
      id === 'damage'
        ? damageTab(players, timeline)
        : id === 'life'
          ? lifeTab(players)
          : id === 'wits'
            ? witsTab(players)
            : id === 'beasts'
              ? beastsTab(players, timeline)
              : spellsTab(players);
    this.detailTab.replaceChildren(view);
  }

  /** Solo lo saca de la vista (la repetición pasa por encima) o lo devuelve, tal como estaba. */
  setHidden(hidden: boolean): void {
    this.root.hidden = hidden;
    if (hidden) window.clearTimeout(this.verdictTimer);
    else this.armVerdict();
  }

  hide(): void {
    this.root.hidden = true;
    window.clearTimeout(this.verdictTimer);
    this.opinionWaiting = null;
    this.perf.hidden = true;
    this.opinion.hidden = true;
    this.opinionSink = null;
    this.opinionPending = false;
    window.clearTimeout(this.closeTimer);
  }

  /** Informe de rendimiento bajo el resultado; vacío lo oculta. */
  showPerf(lines: readonly string[]): void {
    this.perf.replaceChildren(...lines.map((line) => el('li', '', line)));
    this.perf.hidden = lines.length === 0;
  }

  /** En red: a quién se espera para la revancha. `null` contra la IA. */
  setRematch(status: RematchView | null): void {
    const key = status ? `${status.asked}/${status.needed}/${status.mine}` : '';
    if (key === this.rematchKey) return;
    this.rematchKey = key;
    this.lastRematch = status;
    this.renderRematch();
  }

  private renderRematch(): void {
    const status = this.lastRematch;
    const waiting = status?.mine ?? false;
    this.rematchButton.disabled = waiting;
    this.rematchLabel.textContent = waiting ? 'Esperando' : this.rematchText;
    const othersAsked = status ? status.asked - (status.mine ? 1 : 0) : 0;
    this.rematchButton.classList.toggle('called', !waiting && othersAsked > 0);
    this.rematchNote.textContent = status ? rematchText(status, othersAsked) : '';
    this.rematchNote.hidden = this.rematchNote.textContent === '';
    // Mientras miras el veredicto o la partida, un aviso discreto si otro ya pidió revancha.
    this.call.textContent =
      this.step !== 'close' && othersAsked > 0 ? this.rematchNote.textContent : '';
    this.call.hidden = this.call.textContent === '';
  }

  /**
   * "Para tu Grimorio": el hechizo que te derribó, lo que descubriste y los combos nuevos. Cada
   * tarjeta abre su página; lo que no cabe se cuenta en "+N" y abre la primera de esas.
   */
  private renderGrimoire(grimoire: ResultGrimoire | undefined): void {
    const chips: { kicker: string; signs: HTMLElement; name: string; page: ResultPage }[] = [];
    const counsel = grimoire?.counsel;
    const lesson = counsel ? null : grimoire?.lesson;
    // El consejo (o, sin él, la lección) va al frente, en grande: es lo que el maestro quiere que
    // leas antes de volver a jugar.
    this.counsel.hidden = !counsel && !lesson;
    this.counsel.replaceChildren();
    if (counsel) {
      const master = masterOf(counsel.master);
      this.counsel.style.setProperty('--master', colorOf(counsel.master));
      // Su retrato a un lado, en un marco de arco: quien te habla tiene cara.
      const portrait = el('img', 'hud-result-counsel-portrait') as HTMLImageElement;
      portrait.alt = master.name;
      portrait.decoding = 'async';
      portrait.src = `/historia/retratos/${masterPortrait(counsel.master)}.webp`;
      portrait.addEventListener('error', () => portrait.remove());
      const kicker = el('span', 'hud-result-counsel-kicker');
      kicker.innerHTML = elementIcon(counsel.master);
      kicker.append(el('span', '', 'Tu maestro te aconseja'));
      const words = el('div', 'hud-result-counsel-words');
      words.append(
        kicker,
        el('h3', 'hud-result-counsel-line', counsel.line),
        withRecipes(counsel.todo, 'hud-result-counsel-text'),
        this.counselButton({ kind: 'counsel' }),
      );
      // Bajo el retrato, quién es: "Vesk, la Salamandra".
      const figure = el('figure', 'hud-result-counsel-figure');
      figure.append(portrait, el('figcaption', '', master.name));
      this.counsel.append(figure, words);
    } else if (lesson) {
      this.counsel.style.removeProperty('--master');
      const words = el('div', 'hud-result-counsel-words');
      words.append(
        el('span', 'hud-result-counsel-kicker', lesson.kicker),
        el('h3', 'hud-result-counsel-line', lesson.text),
        this.counselButton(lesson.page),
      );
      this.counsel.append(words);
    }
    this.root.classList.toggle('with-counsel', !this.counsel.hidden);
    for (const combo of grimoire?.combos ?? []) {
      chips.push({
        kicker: 'Combo nuevo',
        signs: comboStepsView(combo),
        name: combo.name,
        page: { kind: 'combo', id: combo.id },
      });
    }
    for (const spell of grimoire?.discovered ?? []) {
      chips.push({
        kicker: 'Descubriste',
        signs: weaveOrbs(spell.weave),
        name: spell.name,
        page: { kind: 'spell', weave: spell.weave },
      });
    }
    // Sin nada nuevo queda igual una puerta al libro: para leer mientras esperas la revancha.
    this.grimoire.hidden = grimoire === undefined || (chips.length === 0 && !this.counsel.hidden);
    if (grimoire && chips.length === 0) {
      const open = el('button', 'hud-result-grimoire-chip open') as HTMLButtonElement;
      open.type = 'button';
      open.innerHTML = MENU_ICONS.grimoire;
      const text = el('span', 'hud-result-grimoire-text');
      text.append(
        el('span', 'hud-result-grimoire-kicker', 'Nada nuevo esta vez'),
        el('span', 'hud-result-grimoire-name', 'Abrir el Grimorio'),
      );
      open.append(text);
      open.addEventListener('click', () => this.onGrimoire?.({ kind: 'book' }));
      this.grimoire.replaceChildren(open);
      return;
    }
    const shown = chips.length > GRIMOIRE_CHIPS ? chips.slice(0, GRIMOIRE_CHIPS - 1) : chips;
    const items = shown.map((chip) => {
      const button = el('button', 'hud-result-grimoire-chip') as HTMLButtonElement;
      button.type = 'button';
      const text = el('span', 'hud-result-grimoire-text');
      text.append(
        el('span', 'hud-result-grimoire-kicker', chip.kicker),
        el('span', 'hud-result-grimoire-name', chip.name),
      );
      button.append(chip.signs, text);
      button.addEventListener('click', () => this.onGrimoire?.(chip.page));
      return button;
    });
    const rest = chips.slice(shown.length);
    const first = rest[0];
    if (first) {
      const more = el('button', 'hud-result-grimoire-chip more') as HTMLButtonElement;
      more.type = 'button';
      more.setAttribute('aria-label', `${rest.length} más en tu Grimorio`);
      const text = el('span', 'hud-result-grimoire-text');
      text.append(
        el('span', 'hud-result-grimoire-kicker', 'Y además'),
        el('span', 'hud-result-grimoire-name', `${rest.length} más`),
      );
      more.append(text);
      more.addEventListener('click', () => this.onGrimoire?.(first.page));
      items.push(more);
    }
    const title = el('span', 'hud-result-grimoire-title');
    title.innerHTML = MENU_ICONS.grimoire;
    title.append(el('span', '', 'Para tu Grimorio'));
    this.grimoire.replaceChildren(...(chips.length > 0 ? [title, ...items] : []));
  }

  /** "Ver en el Grimorio": abre la página del consejo o de la lección. */
  private counselButton(page: ResultPage): HTMLButtonElement {
    const open = el('button', 'secondary hud-result-counsel-open') as HTMLButtonElement;
    open.type = 'button';
    open.innerHTML = MENU_ICONS.grimoire;
    open.append(el('span', '', 'Ver en el Grimorio'));
    open.addEventListener('click', () => this.onGrimoire?.(page));
    return open;
  }

  private teamScore(team: ResultTeam, roundsToWin: number): HTMLElement {
    const group = el(
      'div',
      `hud-result-team${team.own ? ' own' : ''}${team.winner ? ' winner' : ''}`,
    );
    group.style.setProperty('--team', team.color);
    group.append(roundPips(team.wins, roundsToWin), el('span', 'hud-result-team-name', team.label));
    return group;
  }
}

/** Los rombos de las rondas ganadas, como en la cinta de ronda. */
function roundPips(wins: number, roundsToWin: number): HTMLElement {
  const pips = el('span', 'hud-result-pips');
  for (let i = 0; i < roundsToWin; i++) {
    pips.append(el('span', `pip${i < wins ? ' won' : ''}`));
  }
  return pips;
}

/** Lo mejor de la partida en cada cifra, y quién fue la figura (índice en la lista). */
interface MatchBests {
  readonly damage: number;
  readonly knockouts: number;
  /** Menos caídas; null si todos cayeron lo mismo (no destaca a nadie). */
  readonly falls: number | null;
  readonly casts: number;
  readonly mvp: number;
}

/** Peso de un derribo frente al daño para elegir la figura, como en la mejor jugada. */
const MVP_KNOCKOUT = 60;

function matchBests(players: readonly ResultPlayer[]): MatchBests {
  const max = (pick: (p: ResultPlayer) => number): number =>
    players.reduce((top, p) => Math.max(top, pick(p)), 0);
  const falls = players.map((p) => p.falls);
  const fewest = Math.min(...falls);
  let mvp = -1;
  let best = 0;
  players.forEach((p, i) => {
    const score = p.damage + MVP_KNOCKOUT * p.knockouts;
    if (score > best) {
      best = score;
      mvp = i;
    }
  });
  return {
    damage: max((p) => p.damage),
    knockouts: max((p) => p.knockouts),
    falls: players.length > 1 && fewest !== Math.max(...falls) ? fewest : null,
    casts: max((p) => p.casts),
    mvp: players.length > 1 ? mvp : -1,
  };
}

function playerCard(
  player: ResultPlayer,
  roundsToWin: number,
  bests: MatchBests,
  mvp: boolean,
): HTMLElement {
  const winner = player.rounds?.winner ?? false;
  const card = el(
    'article',
    `hud-result-player${player.own ? ' own' : ''}${winner ? ' winner' : ''}${mvp ? ' mvp' : ''}`,
  );
  card.style.setProperty('--team', player.color);
  const head = el('header', 'hud-result-player-head');
  // Tu cuadro dice "Tú" (tu nombre ya lo conoces) y así cabe junto a tus rondas.
  head.append(el('span', 'hud-result-player-name', player.own ? 'Tú' : player.name));
  if (mvp) head.append(el('span', 'hud-result-player-mvp', 'Figura'));
  if (player.rounds) head.append(roundPips(player.rounds.wins, roundsToWin));
  // Los sellos van bajo el nombre, en bronce: los ve todo el mundo.
  const seals = el('p', 'hud-result-player-seals');
  for (const seal of player.seals ?? []) {
    const chip = el('span', 'hud-result-seal', seal.name);
    chip.title = seal.hint;
    seals.append(chip);
  }
  const list = el('dl', 'hud-result-player-stats');
  // Cada cifra que es la mejor de la partida brilla en oro (empates incluidos).
  const rows: [string, string, boolean][] = [
    ['Daño', formatNumber(player.damage), bests.damage > 0 && player.damage === bests.damage],
    [
      'Derribos',
      String(player.knockouts),
      bests.knockouts > 0 && player.knockouts === bests.knockouts,
    ],
    ['Caídas', String(player.falls), bests.falls !== null && player.falls === bests.falls],
    ['Hechizos', String(player.casts), bests.casts > 0 && player.casts === bests.casts],
  ];
  for (const [label, value, best] of rows) {
    const row = el('div', best ? 'best' : '');
    row.append(el('dt', '', label), el('dd', '', value));
    list.append(row);
  }
  const favorite = el('p', 'hud-result-player-fav');
  if (player.favorite) {
    favorite.append(weaveOrbs(player.favorite.weave), el('span', '', player.favorite.name));
    favorite.title = `Su favorito: ${player.favorite.name}`;
  } else {
    favorite.append(el('span', '', 'Sin hechizos'));
  }
  card.append(head);
  if (seals.childElementCount > 0) card.append(seals);
  card.append(list, favorite);
  // Tu récord personal, si lo hubo: una línea en oro al pie de tu cuadro.
  const records = player.records ?? [];
  if (records.length > 0) {
    card.append(el('p', 'hud-result-player-record', `Récord: ${listNames(records).toLowerCase()}`));
  }
  return card;
}

function rematchText(status: RematchView, othersAsked: number): string {
  if (status.needed <= 1) return '';
  if (status.needed === 2) {
    if (status.mine) return 'Esperando a tu rival';
    return othersAsked > 0 ? 'Tu rival quiere revancha' : '';
  }
  if (status.asked === 0) return '';
  return `Revancha: ${status.asked} de ${status.needed}`;
}

/** "A, B y C". */
function listNames(names: readonly string[]): string {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`;
}
