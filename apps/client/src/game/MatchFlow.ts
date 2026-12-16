import {
  ALL_WEAVES,
  type Combo,
  ELEMENTS,
  masterTutorial,
  NO_OMEN,
  type SealId,
  spellName,
} from '@crisol/content';
import {
  type ElementId,
  favoriteSpell,
  type GameEvent,
  type GameRules,
  type Highlight,
  SPELL_WEAVES,
  type SpellId,
  type StatusId,
  spellOf,
  TICK_RATE,
  type Weave,
  weaveKey,
} from '@crisol/core';
import type { GameAudio } from '../audio/GameAudio';
import type { TouchControls } from '../input/TouchControls';
import { BLACK_BOX_EVERY_MS, blackBox } from '../platform/BlackBox';
import { reportContext, reportProblem } from '../platform/ErrorReporter';
import { sendMatchLog } from '../platform/matchLog';
import type { GameScene } from '../render/GameScene';
import type { ComboCallouts } from '../ui/ComboCallouts';
import { comboStepsView } from '../ui/comboSteps';
import type { GlyphPicker } from '../ui/GlyphPicker';
import { weaveOrbs } from '../ui/GrimoireBook';
import { spellJob } from '../ui/grimoireAnswers';
import type { HighlightView } from '../ui/HighlightCard';
import type { Hud, WizardBadge } from '../ui/Hud';
import { intentTag } from '../ui/intentTag';
import type { Minimap } from '../ui/Minimap';
import type {
  Outcome,
  ResultGrimoire,
  ResultPath,
  ResultPlayer,
  ResultTeam,
  ResultTimeline,
} from '../ui/ResultScreen';
import { spellNumbers } from '../ui/spellFacts';
import { type AchievementCounts, type AchievementStep, progressMade } from './Achievements';
import type { BattlePlans } from './BattlePlan';
import { ComboDetector } from './ComboDetector';
import { ComboLog } from './ComboLog';
import type { Diagnostics } from './Diagnostics';
import type { Grimoire } from './Grimoire';
import { highlightView } from './highlightView';
import { LastBlow } from './LastBlow';
import { MatchFeed } from './MatchFeed';
import { MatchMoments } from './MatchMoments';
import { MatchReading } from './MatchReading';
import type { MatchRenderer } from './MatchRenderer';
import { MatchStory, STORY_SAMPLE_SECONDS, type StoryData } from './MatchStory';
import type { MatchView } from './MatchView';
import type { MentorMemory } from './MentorMemory';
import { masterQuote } from './masterLine';
import { chooseLesson, statusElement } from './matchLesson';
import { matchSeals } from './matchSeals';
import { type Counsel, counsel, TEACH_CHANCE } from './mentorAdvice';
import {
  type MatchPlays,
  type ModeGroup,
  newRecords,
  type PlayerStats,
  variety,
} from './PlayerStats';
import type { ReplayClip } from './ReplayRecorder';
import { RoundFinale } from './RoundFinale';
import { TrainingMatch } from './TrainingMatch';

const elementName = (element: string): string =>
  ELEMENTS.find((e) => e.id === element)?.name ?? element;

export interface MatchFlowDeps {
  readonly view: GameScene;
  readonly hud: Hud;
  readonly audio: GameAudio;
  readonly minimap: Minimap;
  readonly controls: TouchControls;
  readonly glyphPicker: GlyphPicker;
  readonly grimoire: Grimoire;
  readonly comboLog: ComboLog;
  /** Tu tríada: la lección del final mira si usaste cada casilla. */
  readonly plans: BattlePlans;
  /** Lo que tu maestro recuerda de tus últimas partidas. */
  readonly mentor: MentorMemory;
  readonly comboCallouts: ComboCallouts;
  readonly renderer: MatchRenderer;
  readonly diagnostics: Diagnostics;
  /** Tu historial: cada partida terminada se suma al perfil. */
  readonly stats: PlayerStats;
  /** Tu Linaje, para que tu maestro comente el resultado (null: aún no eliges). */
  readonly school: () => ElementId | null;
  /** Repite la mejor jugada (o el desenlace) sobre el resultado. */
  readonly replay: (clip: ReplayClip, card: HighlightView | null) => void;
  /** Un combate de la Historia terminó: se guarda y dice cómo sigue (bajo el título). */
  readonly story: (won: boolean) => ResultPath;
  /**
   * La partida ya se sumó a tu historial: abre los hechiceros que te ganaste (los nombres de los
   * nuevos, para el resultado).
   */
  readonly unlocks: (match: { readonly beatMaster: boolean }) => readonly string[];
  /** Cuánto llevas de cada logro, con tu historial y tu Grimorio de este momento. */
  readonly achievements: () => AchievementCounts;
  /** Los choques de tejidos que ganaste en la partida (los cuenta el lector de jugadas). */
  readonly disarmed: () => number;
}

/**
 * El curso de una partida visto por el jugador: los avisos de lo que pasa (descubrimientos,
 * caídas, Guardián, Esencias), el anuncio de cada ronda, la elección de Glifo entre rondas y
 * la pantalla de resultado.
 */
export class MatchFlow {
  private shownRound = 0;
  private detector: ComboDetector | null = null;
  private resultShown = false;
  private pickerShown = false;
  /** La ronda en que ya cayó alguien: el Crisol lo dice solo la primera vez. */
  private firstFallRound = 0;
  /** Quién ganó la última ronda: si perdiste, el selector de Glifos lo dice. */
  private lastWinner = -1;
  /**
   * La pausa ya anunciada, por rondas jugadas. Antes el aviso salía en un paso exacto de la
   * pausa y se perdía si un cuadro lento avanzaba dos pasos de una vez.
   */
  private announcedPause = -1;
  /** Quién derribó a quién y otros avisos cortos, arriba al centro. */
  private readonly feed = new MatchFeed();
  /** Los momentos del tejido que se cuentan para el informe de la partida. */
  private readonly moments = new MatchMoments();
  /** El último paso visto de la ronda en curso, para medir cuánto duró. */
  private roundTick = 0;
  /** Lo que la partida deja para tu Grimorio (va en el resultado). */
  private discovered: Weave[] = [];
  private newCombos: Combo[] = [];
  private lastBlow: LastBlow | null = null;
  /** Para la lección del final: estados que te tuvieron, tejidos que lanzaste y seguidillas. */
  private statusTicks = new Map<StatusId, number>();
  private statusTick = -1;
  private casts = new Map<string, number>();
  private comboHits = new Map<string, number>();
  /** Lo que el maestro ve de esta partida (null en Entrenamiento). */
  private reading: MatchReading | null = null;
  /** La partida contada para todos (el resumen tras el resultado). */
  private story: MatchStory | null = null;
  /** Qué trabajo hace cada hechizo, según la prueba (se calcula una vez por hechizo). */
  private readonly jobs = new Map<SpellId, string | null>();
  /** El cierre de la ronda: cámara lenta, la cámara al que cayó y quién se la llevó. */
  private readonly finale = new RoundFinale();
  /** La mejor jugada de la ronda, que espera a que termine el cierre para salir. */
  private pendingHighlight: HighlightView | null = null;

  /** Los logros al empezar la partida, para mostrar lo que avanzó. */
  private achievementsBefore: AchievementCounts | null = null;
  /** Aliados que levantaste en la partida. */
  private revives = 0;

  /** Cuándo guardó la caja negra por última vez (ver `keepBlackBox`). */
  private boxSavedAt = 0;

  constructor(private readonly deps: MatchFlowDeps) {}

  /** Ya terminó la serie y se ve el resultado. */
  get finished(): boolean {
    return this.resultShown;
  }

  /** A qué velocidad se dibuja la partida: más lento en el cierre de una ronda. */
  get slowMotion(): number {
    return this.finale.timeScale;
  }

  /** A quién mira la cámara en el cierre de la ronda (null fuera de él). */
  finaleFocus(subjectId: number): number | null {
    return this.finale.focusFor(subjectId);
  }

  /** Avanza el cierre de la ronda con el tiempo real del cuadro. */
  advanceFinale(deltaSeconds: number): void {
    this.finale.advance(deltaSeconds);
  }

  /** Una partida nueva (o revancha) empieza de cero. */
  begin(): void {
    this.detector = null;
    this.shownRound = 0;
    this.resultShown = false;
    this.pickerShown = false;
    this.firstFallRound = 0;
    this.announcedPause = -1;
    this.feed.reset();
    this.moments.reset();
    this.roundTick = 0;
    this.discovered = [];
    this.newCombos = [];
    this.lastBlow = null;
    this.statusTicks = new Map();
    this.statusTick = -1;
    this.casts = new Map();
    this.comboHits = new Map();
    this.reading = null;
    this.story = null;
    this.finale.reset();
    this.pendingHighlight = null;
    this.revives = 0;
    this.achievementsBefore = this.deps.achievements();
    this.boxSavedAt = performance.now();
  }

  /** Qué trabajo hace un hechizo (proyectil, invocación, zona…), guardado tras la primera vez. */
  private jobOf(spell: SpellId, rules: GameRules): string | null {
    if (!this.jobs.has(spell)) this.jobs.set(spell, spellJob(rules, SPELL_WEAVES[spell]));
    return this.jobs.get(spell) ?? null;
  }

  /** Avisos de la partida según lo que pasó en el paso. */
  announce(
    events: readonly GameEvent[],
    current: MatchView,
    badges: ReadonlyMap<number, WizardBadge>,
    rules: GameRules,
  ): void {
    const me = current.playerId;
    this.detectCombos(events, current);
    this.finale.onStep(events);
    if (!current.endless) {
      // Solo la ronda ya anunciada: el primer paso de la siguiente no pisa la duración de esta.
      if (current.stage.kind === 'playing' && current.roundNumber === this.shownRound)
        this.roundTick = current.state.tick;
      this.moments.onStep(events, me);
      if (this.lastBlow?.playerId !== me) this.lastBlow = new LastBlow(me);
      const myTeam = current.player.team;
      this.lastBlow.onStep(
        events,
        current.state.tick,
        (id) => id !== me && current.state.wizards.find((w) => w.id === id)?.team !== myTeam,
      );
      this.countStatuses(current);
      this.reading ??= new MatchReading({
        playerId: me,
        rules,
        triad: this.deps.plans.active,
        blame: (source, form, tick) => this.lastBlow?.blame(source, form, tick) ?? null,
        jobOf: (spell) => this.jobOf(spell, rules),
        reachOf: (spell) => spellNumbers(spell, rules).range,
      });
      this.reading.onStep({
        events,
        state: current.state,
        playing: current.stage.kind === 'playing',
        round: current.roundNumber,
      });
      this.story ??= new MatchStory();
      this.story.onStep({ events, state: current.state, round: current.roundNumber });
      for (const event of events) {
        if (event.type === 'revived' && event.byId === me && event.wizardId !== me) this.revives++;
        if (event.type !== 'cast' || event.wizardId !== me) continue;
        const key = weaveKey(event.weave);
        this.casts.set(key, (this.casts.get(key) ?? 0) + 1);
      }
      const lines = this.feed.onStep(events, current.state, {
        playerId: me,
        nameOf: (id) => badges.get(id)?.name ?? 'Hechicero',
      });
      if (lines.length > 0) this.deps.hud.pushFeed(lines);
    }
    for (const event of events) {
      if (event.type === 'cast' && event.wizardId === me) {
        if (this.deps.grimoire.discover(event.weave)) {
          this.discovered.push(event.weave);
          this.moments.discovered();
          this.deps.audio.discover();
          this.deps.audio.say('voice.crisol.discover');
          const spell = spellOf(event.weave);
          this.deps.hud.celebrateDiscovery(
            spellName(event.weave),
            weaveOrbs(event.weave),
            this.deps.grimoire.count,
            this.deps.grimoire.total,
            undefined,
            spell ? intentTag(spell) : null,
          );
        }
      } else if (event.type === 'combo' && event.sourceId === me) {
        const combo = ComboLog.forReaction(event.combo);
        if (combo) this.countCombo(combo, current);
      } else if (event.type === 'phase') {
        this.deps.hud.announcePhase(event.phase);
        if (event.phase !== 'hunt') this.deps.audio.say(`voice.crisol.${event.phase}`);
      }
      if (
        event.type === 'defeated' &&
        !current.endless &&
        this.firstFallRound !== current.roundNumber
      ) {
        this.firstFallRound = current.roundNumber;
        this.deps.audio.say('voice.crisol.firstFall');
      }
      if (event.type === 'defeated' && event.wizardId === me) {
        const rule = current.state.deathRule;
        const subtitle =
          rule === 'out'
            ? 'Miras a quienes siguen en pie'
            : current.player.lives > 1
              ? 'Reapareces en unos segundos'
              : 'Te quedaste sin vidas';
        this.deps.hud.announce('Caíste', subtitle);
      } else if (event.type === 'revived' && event.wizardId === me) {
        this.deps.hud.announce(
          'De pie',
          `${badges.get(event.byId)?.name ?? 'Un aliado'} te levantó`,
        );
      } else if (event.type === 'guardianAwake') {
        this.deps.audio.say('voice.crisol.guardian');
        this.deps.hud.announce(
          'El Guardián despertó',
          'Está en la plaza: vencerlo da Esencia de todo',
          2.6,
        );
      } else if (event.type === 'beastSlain' && event.guardian) {
        const killer = event.killerId === me ? 'Tú' : badges.get(event.killerId ?? -1)?.name;
        this.deps.hud.announce(
          'Cayó el Guardián',
          event.killerId === me
            ? 'Esencia de los cinco elementos'
            : `${killer ?? 'Alguien'} se llevó su Esencia`,
          2.4,
        );
      } else if (event.type === 'beastSlain' && event.killerId === me) {
        const bonus = Math.round(rules.beasts.essenceDamagePerStack * 100);
        this.deps.hud.announce(
          `Esencia de ${elementName(event.element)}`,
          `+${bonus}% de daño con ${elementName(event.element)} esta ronda`,
          1.8,
        );
      } else if (event.type === 'shrineClaimed' && event.team === current.player.team) {
        this.deps.hud.announce('Santuario tomado', 'Recuperas vida y tu magia pega más fuerte', 2);
      }
    }
  }

  private teamName(
    current: MatchView,
    team: number,
    badges: ReadonlyMap<number, WizardBadge>,
  ): string {
    const ffa = solo(current);
    if (team === current.player.team) return ffa ? 'ti' : 'tu equipo';
    if (!ffa) return 'el equipo rival';
    const member = current.state.wizards.find((w) => w.team === team);
    return (member && badges.get(member.id)?.name) ?? 'un rival';
  }

  /** Anuncios de ronda, elección de Glifo y resultado, según la etapa de la partida. */
  update(current: MatchView, badges: ReadonlyMap<number, WizardBadge>, rules: GameRules): void {
    const playerTeam = current.player.team;
    const stage = current.stage;
    this.keepBlackBox(current);
    if (stage.kind === 'playing' && current.roundNumber !== this.shownRound) {
      this.shownRound = current.roundNumber;
      if (this.shownRound > 1) this.moments.roundEnded(this.roundTick);
      this.roundTick = 0;
      this.finale.reset();
      this.pendingHighlight = null;
      this.feed.reset();
      this.deps.audio.reset();
      this.deps.audio.setMood('hunt');
      this.deps.hud.reset(current.state, current.player, badges);
      this.deps.hud.hideHighlight();
      this.deps.view.creatures.clear();
      this.deps.minimap.reset();
      this.deps.view.rig.snap();
      if (current.endless) {
        if (current instanceof TrainingMatch)
          this.deps.hud.announce('Entrenamiento', 'Teje y mira qué sale', 3);
      } else {
        this.deps.audio.say(`voice.crisol.round${Math.min(3, this.shownRound)}`);
        this.deps.hud.announce(
          `Ronda ${this.shownRound}`,
          this.shownRound === 1 && current.omen.id !== NO_OMEN.id
            ? `Presagio: ${current.omen.name}`
            : 'Caza: la arena está abierta',
          this.shownRound === 1 ? 3 : 2.4,
        );
      }
    }
    if ((stage.kind === 'playing' || stage.kind === 'waiting') && this.pickerShown) {
      this.pickerShown = false;
      this.deps.glyphPicker.hide();
      this.deps.controls.visible = stage.kind === 'playing';
      if (stage.kind === 'waiting')
        this.deps.hud.announce('Glifo elegido', 'Esperando a tu rival', 3);
    }
    // Jugando, los controles se ven salvo que hayas caído y estés mirando a otro.
    if (stage.kind === 'playing' && !this.resultShown)
      this.deps.controls.visible = this.deps.renderer.watchedOf(current) === null;
    if (stage.kind === 'choosing' && !this.pickerShown) {
      this.pickerShown = true;
      this.deps.hud.hideHighlight();
      this.deps.audio.setMood('menu');
      this.deps.controls.visible = false;
      const lost = current.series.roundsPlayed > 0 && this.lastWinner !== playerTeam;
      this.deps.glyphPicker.show(
        stage.options,
        current.glyphsOf(current.playerId),
        lost,
        stage.secondsLeft ?? null,
      );
    } else if (stage.kind === 'choosing' && stage.secondsLeft !== undefined) {
      this.deps.glyphPicker.setClock(stage.secondsLeft);
    }
    // En la pausa nada se mueve: los botones se guardan y dejan ver la jugada de la ronda.
    if (stage.kind === 'intermission') this.deps.controls.visible = false;
    if (stage.kind === 'intermission' && this.announcedPause !== current.series.roundsPlayed) {
      this.announcedPause = current.series.roundsPlayed;
      // Primero el cierre (quién cayó y quién se llevó la ronda); la mejor jugada, después.
      this.finale.start();
      this.pendingHighlight = stage.highlight
        ? this.highlightOf(stage.highlight, false, current, badges)
        : null;
      const winner = stage.roundWinner;
      this.lastWinner = winner;
      if (winner >= 0) this.deps.audio.say('voice.crisol.roundWon');
      this.announceRound(current, winner, badges);
    }
    // La mejor jugada de la ronda queda a la vista hasta que termina la pausa.
    if (stage.kind === 'intermission' && this.pendingHighlight && !this.finale.running) {
      this.deps.hud.showHighlight(this.pendingHighlight, Math.max(1, stage.ticksLeft / TICK_RATE));
      this.pendingHighlight = null;
    }
    // La última ronda también tiene su cierre: el resultado espera a que se entienda qué pasó.
    if (stage.kind === 'finished' && !this.resultShown && !this.finale.started) {
      this.finale.start();
      this.deps.controls.visible = false;
      const winner = current.series.winnerTeam ?? -1;
      this.lastWinner = winner;
      this.deps.audio.finish(winner === playerTeam);
      // El Crisol dice el resultado en el cierre y, con el resultado, tu maestro lo comenta.
      this.deps.audio.say(
        `voice.crisol.${winner === playerTeam ? 'victory' : winner < 0 ? 'draw' : 'defeat'}`,
      );
      this.announceRound(current, winner, badges);
    }
    if (stage.kind === 'finished' && !this.resultShown && !this.finale.running) {
      this.resultShown = true;
      const winner = current.series.winnerTeam ?? -1;
      const ffa = solo(current);
      const outcome: Outcome = winner === playerTeam ? 'win' : winner < 0 ? 'draw' : 'loss';
      const school = this.deps.school();
      // En la Historia, lo que dicen los maestros va en las escenas.
      const story = current.options.story;
      let master =
        school && !story
          ? masterQuote(
              school,
              outcome,
              current.series.wins,
              rules.round.roundsToWin,
              Math.random(),
            )
          : undefined;
      // Si perdiste el examen del tutorial, el maestro te anima a repetirlo (sin castigo).
      if (master && school && current.options.exam && outcome !== 'win') {
        master = {
          ...master,
          line: masterTutorial(school).exam.retry,
          voice: `voice.${school}.examRetry`,
        };
      }
      if (master) this.deps.audio.say(master.voice, true);
      const counsel = this.closeReading(current, outcome, school, rules);
      const players = this.resultPlayers(current, badges, winner);
      const best = this.matchHighlight(current, badges);
      const clip = current.replayClip?.() ?? null;
      // La Historia y el historial se guardan antes de mostrar: un logro puede venir de ahí.
      const path = story ? this.deps.story(winner === playerTeam) : undefined;
      this.addToProfile(current, outcome, players.find((p) => p.own)?.seals?.[0]?.id ?? null);
      const online = current.rematchStatus !== undefined;
      const unlocked = this.deps.unlocks({
        beatMaster:
          outcome === 'win' &&
          !online &&
          !current.options.exam &&
          current.options.botLevel === 'master',
      });
      this.deps.hud.showResult({
        outcome,
        detail:
          winner >= 0 && winner !== playerTeam
            ? `Ganó ${ffa ? this.teamName(current, winner, badges) : 'el equipo rival'}`
            : '',
        // Cada uno por su cuenta y con resumen: las rondas van en el cuadro de cada mago.
        teams: players.length > 0 && ffa ? [] : this.resultTeams(current, badges, winner),
        roundsToWin: rules.round.roundsToWin,
        players,
        master,
        path,
        highlight: best,
        replay: clip?.highlight != null,
        grimoire: this.forGrimoire(counsel),
        timeline: players.length > 0 && this.story ? timeline(this.story.data) : undefined,
        unlocked,
        progress: this.progress(players.length > 0),
      });
      this.deps.hud.showPerf(this.deps.diagnostics.report());
      this.reportPerformance(current);
      this.deps.controls.visible = false;
      // Primero la repetición, sola; el resultado aparece al terminar o al tocar Saltar.
      if (clip) this.deps.replay(clip, clip.highlight ? (best ?? null) : null);
    }
    if (stage.kind === 'finished' && this.resultShown)
      this.deps.hud.setRematch(current.rematchStatus?.() ?? null);
  }

  /**
   * El letrero del cierre: quién se llevó la ronda, grande y del color del resultado, con el
   * marcador para saber cómo va la serie.
   */
  private announceRound(
    current: MatchView,
    winner: number,
    badges: ReadonlyMap<number, WizardBadge>,
  ): void {
    const team = current.player.team;
    const wins = current.series.wins;
    const mine = wins[team] ?? 0;
    const theirs = Math.max(0, ...wins.filter((_, i) => i !== team));
    const score = `${mine} – ${theirs}`;
    if (winner < 0) this.deps.hud.announce('Ronda empatada', `Nadie suma · ${score}`, 3.5, 'draw');
    else if (winner === team) this.deps.hud.announce('Ganaste la ronda', score, 3.5, 'win');
    else
      this.deps.hud.announce(
        'Perdiste la ronda',
        solo(current) ? `Para ${this.teamName(current, winner, badges)} · ${score}` : score,
        3.5,
        'loss',
      );
  }

  /**
   * Cuánto llevas bajo cada estado de un rival (solo los que el Grimorio explica): se suma lo
   * que pasó desde el paso anterior, con tope por si la red trajo varios juntos.
   */
  private countStatuses(current: MatchView): void {
    const tick = current.state.tick;
    const step = this.statusTick < 0 ? 1 : Math.min(10, Math.max(0, tick - this.statusTick));
    this.statusTick = tick;
    if (step === 0 || current.stage.kind !== 'playing') return;
    const me = current.state.wizards.find((w) => w.id === current.playerId);
    if (!me) return;
    for (const status of Object.keys(me.statuses) as StatusId[]) {
      if (!statusElement(status)) continue;
      this.statusTicks.set(status, (this.statusTicks.get(status) ?? 0) + step);
    }
  }

  /**
   * La partida terminó: el maestro guarda lo que vio y elige su consejo (uno solo). En
   * Entrenamiento, en la Historia o sin Linaje no hay consejo.
   */
  private closeReading(
    current: MatchView,
    outcome: Outcome,
    school: ElementId | null,
    rules: GameRules,
  ): Counsel | null {
    const reading = this.reading;
    if (!reading || !current.matchSummary()) return null;
    const read = { ...reading.read, combos: Object.fromEntries(this.comboHits) };
    const mentor = this.deps.mentor;
    const advice =
      school && !current.options.story
        ? counsel({
            master: school,
            outcome,
            read,
            triad: this.deps.plans.active,
            known: ALL_WEAVES.filter((w) => this.deps.grimoire.has(w)),
            discovered: (combo) => this.deps.comboLog.isUnlocked(combo),
            takenOut: (w) => this.deps.plans.wasTakenOut(w),
            casts: this.casts,
            previous: mentor.counsel?.key ?? null,
            recent: mentor.recent,
            teach: Math.random() < TEACH_CHANCE,
            rules,
          })
        : null;
    mentor.add(outcome, read, advice);
    return advice;
  }

  /**
   * Lo que la partida deja para tu Grimorio: el consejo de tu maestro o, si no hay, la lección
   * (una sola), lo descubierto y los combos nuevos.
   */
  private forGrimoire(counsel: Counsel | null): ResultGrimoire {
    const lesson = chooseLesson({
      hurt: this.lastBlow?.hurt ?? new Map(),
      taken: this.lastBlow?.taken ?? 0,
      statusTicks: this.statusTicks,
      plan: this.deps.plans.active,
      casts: this.casts,
      comboHits: this.comboHits,
    });
    return {
      lesson,
      counsel,
      discovered: this.discovered.map((w) => ({ weave: w, name: spellName(w) })),
      combos: this.newCombos.map((c) => ({ id: c.id, name: c.name, steps: c.steps })),
    };
  }

  /** La mejor jugada de toda la partida, para la pantalla final. */
  private matchHighlight(
    current: MatchView,
    badges: ReadonlyMap<number, WizardBadge>,
  ): HighlightView | undefined {
    const best = current.matchSummary()?.highlight;
    return best ? this.highlightOf(best, true, current, badges) : undefined;
  }

  private highlightOf(
    highlight: Highlight,
    whole: boolean,
    current: MatchView,
    badges: ReadonlyMap<number, WizardBadge>,
  ): HighlightView {
    return highlightView(highlight, whole, {
      playerId: current.playerId,
      nameOf: (id) => badges.get(id)?.name ?? 'Hechicero',
      colorOf: (id) => badges.get(id)?.color ?? '#d8bf8a',
    });
  }

  /**
   * En red, al terminar la serie: el resumen de conexión y cuadros va al registro remoto, para
   * saber de dónde viene el lag sin pedir capturas.
   */
  private reportPerformance(current: MatchView): void {
    this.moments.roundEnded(this.roundTick);
    const lines = this.performanceLines(current, false);
    // Sin datos de red (una revancha que terminó al toque) no hay nada que contar.
    if (!lines) return;
    blackBox().clear();
    reportProblem('rendimiento', lines[0] ?? 'Resumen de la partida', lines.join('\n'));
    // Y se pregunta a cada uno cómo se jugó: lo que sintió junto a lo que midió su celular.
    const ping = lines[0] ?? '';
    this.deps.hud.askOpinion((opinion, comment) => {
      if (comment)
        reportProblem('opinion', `Comentario: ${comment}`, [opinion ?? '', ping].join('\n').trim());
      else if (opinion) reportProblem('opinion', `Se jugó: ${opinion}`, ping);
    });
  }

  /**
   * El resumen de la partida en red (null sin datos de red): conexión, la partida, los momentos
   * y los cuadros. `ongoing`: la partida sigue (para la caja negra).
   */
  private performanceLines(current: MatchView, ongoing: boolean): string[] | null {
    const network = current.networkSummary?.();
    if (!network || network.length === 0) return null;
    const series = current.series;
    const winner = series.winnerTeam ?? -1;
    const result = ongoing
      ? `en juego, ronda ${current.roundNumber}`
      : winner < 0
        ? 'empate'
        : winner === current.player.team
          ? 'ganó'
          : 'perdió';
    const game = `Partida: ${current.state.wizards.length} magos · ${series.roundsPlayed} rondas · ${result} · marcador ${series.wins.join('-')}`;
    return [...network, game, ...this.moments.report(), ...this.deps.diagnostics.fullReport()];
  }

  /**
   * Cada 10 s de partida en red, la caja negra guarda el resumen: si el celular se cae o alguien
   * cierra el juego a la mitad, el informe llega igual (ver platform/BlackBox.ts).
   */
  private keepBlackBox(current: MatchView): void {
    if (!current.networkSummary || this.resultShown) return;
    const now = performance.now();
    if (now - this.boxSavedAt < BLACK_BOX_EVERY_MS) return;
    this.boxSavedAt = now;
    const lines = this.performanceLines(current, true);
    if (!lines) return;
    const where = reportContext();
    blackBox().save(where.room, where.match, lines, document.hidden);
  }

  /** Los combos de hechizos del catálogo: su nombre sobre el blanco y, en partidas, el acierto. */
  private detectCombos(events: readonly GameEvent[], current: MatchView): void {
    if (this.detector?.playerId !== current.playerId) {
      this.detector = new ComboDetector(current.playerId);
    }
    const log = this.deps.comboLog;
    for (const hit of this.detector.onStep(events, current.state)) {
      const combo = hit.combo;
      const known = !!combo.reaction || log.isUnlocked(combo);
      const newForm = known && !current.endless && log.isNewForm(combo, hit.form);
      this.countCombo(combo, current, hit.form);
      // Lo que no está en el Grimorio no dice su nombre: deja una huella y cuánto lleva (en
      // Entrenamiento no cuenta, así que no dice cuánto). Al completarla, la celebración la nombra.
      // Una idea que ya conoces, hecha con hechizos nuevos, avisa que encontraste otra forma.
      if (newForm) this.deps.comboCallouts.showCombo(`${combo.name} · forma nueva`, hit.targetId);
      else if (known || log.isUnlocked(combo))
        this.deps.comboCallouts.showCombo(combo.name, hit.targetId);
      else if (current.endless) this.deps.comboCallouts.showTrace('Huella', hit.targetId);
      else {
        const text = `Huella · ${log.hitsOf(combo)} de ${combo.needed}`;
        this.deps.comboCallouts.showTrace(text, hit.targetId);
      }
    }
  }

  /**
   * Suma un acierto: solo en partidas, no en Entrenamiento (ahí basta con el nombre en
   * pantalla). Si con este el combo aparece en el Grimorio, se celebra.
   */
  private countCombo(combo: Combo, current: MatchView, form?: readonly SpellId[]): void {
    if (current.endless) return;
    this.comboHits.set(combo.id, (this.comboHits.get(combo.id) ?? 0) + 1);
    this.moments.combo();
    const unlocked = this.deps.comboLog.record(combo.id, form);
    if (!unlocked) return;
    this.newCombos.push(unlocked);
    this.deps.audio.discover();
    this.deps.hud.celebrateDiscovery(
      unlocked.name,
      comboStepsView(unlocked),
      this.deps.comboLog.unlockedCount,
      this.deps.comboLog.total,
      'Nuevo combo',
    );
  }

  /** Un cuadro por mago con lo que hizo: tú primero, después tu equipo y luego cada rival. */
  private resultPlayers(
    current: MatchView,
    badges: ReadonlyMap<number, WizardBadge>,
    winner: number,
  ): ResultPlayer[] {
    const summary = current.matchSummary();
    if (!summary) return [];
    const me = current.playerId;
    const myTeam = current.player.team;
    const teamOf = (id: number): number =>
      current.state.wizards.find((w) => w.id === id)?.team ?? -1;
    const rank = (id: number): number => {
      const team = teamOf(id);
      return id === me ? -2 : team === myTeam ? -1 : team;
    };
    const rows = [...summary.stats].sort((a, b) => rank(a.id) - rank(b.id) || a.id - b.id);
    const topDamage = Math.max(0, ...rows.map((r) => r.damage));
    const story = this.story?.data;
    const record = this.deps.stats.record;
    const seals = matchSeals(
      rows.map((row) => ({
        interrupts: story?.wizards.get(row.id)?.interrupts ?? 0,
        reactions: row.reactions,
        variety: variety(row),
        control: story?.wizards.get(row.id)?.control ?? 0,
        beasts: row.beasts,
      })),
    );
    return rows.map((row, i) => {
      const favorite = favoriteSpell(row);
      const weave = favorite ? SPELL_WEAVES[favorite] : null;
      return {
        name: badges.get(row.id)?.name ?? 'Hechicero',
        color: badges.get(row.id)?.color ?? '#d8bf8a',
        own: row.id === me,
        damage: row.damage,
        knockouts: row.knockouts,
        falls: row.falls,
        casts: row.casts,
        favorite: weave ? { name: spellName(weave), weave } : null,
        top: topDamage > 0 && row.damage === topDamage,
        taken: row.taken,
        reactions: row.reactions,
        beasts: row.beasts,
        spells: (Object.entries(row.spells) as [SpellId, number][])
          .sort((a, b) => b[1] - a[1])
          .slice(0, RESULT_SPELLS)
          .map(([id, count]) => ({
            name: spellName(SPELL_WEAVES[id]),
            weave: SPELL_WEAVES[id],
            count,
          })),
        story: story?.wizards.get(row.id),
        variety: variety(row),
        seals: seals[i] ?? [],
        records: row.id === me ? newRecords(record, row) : [],
        rounds: solo(current)
          ? {
              wins: current.series.wins[teamOf(row.id)] ?? 0,
              winner: teamOf(row.id) === winner,
            }
          : undefined,
      };
    });
  }

  /** Los logros que avanzaron en la partida (sin resumen, como en el entrenamiento, ninguno). */
  private progress(counted: boolean): AchievementStep[] {
    const before = this.achievementsBefore;
    if (!counted || !before) return [];
    return progressMade(before, this.deps.achievements());
  }

  /** Suma la partida a tu perfil (contra la IA o en red; el entrenamiento no tiene resumen). */
  private addToProfile(current: MatchView, outcome: Outcome, seal: SealId | null): void {
    const summary = current.matchSummary();
    if (!summary) return;
    const log = current.matchLog?.(__APP_VERSION__);
    if (log) sendMatchLog(summary.id, log);
    const online = current.rematchStatus !== undefined;
    const kind = current.options.mode.kind;
    const mode: ModeGroup = kind === 'duel' ? 'duel' : kind === 'teams' ? 'teams' : 'ffa';
    this.deps.stats.add({
      id: summary.id,
      outcome,
      mode,
      online,
      own: summary.stats.find((row) => row.id === current.playerId),
      plays: this.plays(current.playerId),
      bot:
        online || current.options.exam || current.options.story ? null : current.options.botLevel,
      seal,
    });
  }

  /** Lo que la partida suma a los logros de juego: combos, lecturas, control y levantadas. */
  private plays(me: number): MatchPlays {
    const story = this.story?.data.wizards.get(me);
    let chains = 0;
    for (const n of this.comboHits.values()) chains += n;
    return {
      chains,
      reads: this.deps.disarmed() + (story?.interrupts ?? 0),
      control: story?.control ?? 0,
      revives: this.revives,
    };
  }

  /** El marcador final: tu bando primero y después los demás, con su color y su nombre. */
  private resultTeams(
    current: MatchView,
    badges: ReadonlyMap<number, WizardBadge>,
    winner: number,
  ): ResultTeam[] {
    const playerTeam = current.player.team;
    const ffa = solo(current);
    const teams = current.series.wins.map((wins, team): ResultTeam => {
      const member = current.state.wizards.find((w) => w.team === team);
      const own = team === playerTeam;
      return {
        label: own
          ? ffa
            ? 'Tú'
            : 'Tu equipo'
          : ffa
            ? ((member && badges.get(member.id)?.name) ?? 'Rival')
            : 'Equipo rival',
        color: (member && badges.get(member.id)?.color) ?? '#d8bf8a',
        wins,
        own,
        winner: team === winner,
      };
    });
    return [...teams.filter((t) => t.own), ...teams.filter((t) => !t.own)];
  }
}

/** Cuántos hechizos de cada mago se muestran en la pestaña de Hechizos. */
const RESULT_SPELLS = 4;

/** El eje del tiempo del resumen: cuánto duró y dónde empezó cada ronda. */
function timeline(data: StoryData): ResultTimeline {
  return { duration: data.duration, rounds: data.rounds, sample: STORY_SAMPLE_SECONDS };
}

/** Cada mago por su cuenta (1v1 y todos contra todos): el marcador lleva nombres, no equipos. */
function solo(current: MatchView): boolean {
  return current.options.mode.kind !== 'teams';
}
