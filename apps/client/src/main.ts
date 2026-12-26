import {
  type AdventureBeat,
  type AdventureNpc,
  type AdventureZone,
  ALL_WEAVES,
  ARCHETYPES,
  COMBOS,
  DEFAULT_LOOK,
  DUEL_RULES,
  GAME_RULES,
  journalItem,
  masterOf,
  masterTutorial,
  NO_OMEN,
  PLAZA_ARENA_RADIUS,
  rulesForMode,
  STORY_CONTINUES,
  type StoryFight,
  schoolOf,
  schoolSpellbook,
  storyFor,
  umbraPrologue,
  WIZARD_NAMES,
} from '@crisol/content';
import {
  type ElementId,
  FixedStepClock,
  type GameRules,
  type Intent,
  roundPhase,
  SeededRng,
  SPELL_WEAVES,
  spellOf,
} from '@crisol/core';
import {
  isValidRoomCode,
  type PlayerInfo,
  QUICK_ROOM_SETTINGS,
  randomRoomCode,
} from '@crisol/protocol';
import { GameAudio } from './audio/GameAudio';
import { type AchievementCounts, achievementCounts } from './game/Achievements';
import { AdventureJournal } from './game/AdventureJournal';
import { AdventureMatch } from './game/AdventureMatch';
import { BattlePlans } from './game/BattlePlan';
import { ComboLog } from './game/ComboLog';
import { castOf, type OtherWizard, ownLook } from './game/cast';
import { Diagnostics } from './game/Diagnostics';
import { readDamageNumbers, saveDamageNumbers } from './game/damageNumbers';
import { ExamCoach } from './game/examCoach';
import { Grimoire } from './game/Grimoire';
import { GrimoireSeen, writtenPages } from './game/GrimoireSeen';
import { HitFeedback } from './game/HitFeedback';
import { LocalMatch, type MatchOptions, PLAYER_ID } from './game/LocalMatch';
import { type LoadingOrigin, loadingInfo, pickTip } from './game/loadingInfo';
import { MatchFlow } from './game/MatchFlow';
import { MatchLoader } from './game/MatchLoader';
import type { QualityName } from './game/MatchPerfLog';
import { MatchRenderer } from './game/MatchRenderer';
import type { MatchView } from './game/MatchView';
import { MentorMemory } from './game/MentorMemory';
import { OutfitUnlocks, outfitName, type UnlockCounts } from './game/OutfitUnlocks';
import { PlayerStats } from './game/PlayerStats';
import { PlayReader } from './game/PlayReader';
import { loadProfile, randomAppearance, saveProfile } from './game/Profile';
import type { ReplayClip } from './game/ReplayRecorder';
import { ReplayView } from './game/ReplayView';
import { StoryProgress } from './game/StoryProgress';
import { DUMMY_ID, SECOND_DUMMY_ID, TrainingMatch } from './game/TrainingMatch';
import {
  examSchool,
  GIFT_CHAPTER,
  type HudPart,
  Tutorial,
  tutorialChapters,
} from './game/Tutorial';
import { TutorialProgress } from './game/TutorialProgress';
import { blockBrowserGestures } from './input/blockBrowserGestures';
import { CameraDrag } from './input/CameraDrag';
import { HumanController } from './input/HumanController';
import { PlayerInput } from './input/PlayerInput';
import { TapToLock } from './input/TapToLock';
import { TouchControls } from './input/TouchControls';
import { leftRoom, recentRoomCode, roomToRejoin } from './net/lastRoom';
import type { NetMatch } from './net/NetMatch';
import { openRoom } from './net/openRoom';
import { chooseRoomServer, newRoomServer, quickMatchUrls, warmUpRooms } from './net/serverUrl';
import { Account } from './platform/account';
import { BackGuard } from './platform/BackGuard';
import { blackBox } from './platform/BlackBox';
import { BootScreen } from './platform/BootScreen';
import { ProfileBackup } from './platform/backup';
import { batterySaver, SAVER_FPS } from './platform/batterySaver';
import { confirmBoot } from './platform/bootGuard';
import { reportProblem, startErrorReports } from './platform/ErrorReporter';
import { gpuInfo } from './platform/gpuTier';
import { tap } from './platform/haptics';
import { adoptCarriedProgress } from './platform/homeScreen';
import { watchInstalledViewport } from './platform/installedViewport';
import { enterImmersive, ScreenAwake } from './platform/mobile';
import { AutoQuality } from './render/AutoQuality';
import { AdventureView } from './render/arena/AdventureView';
import { CALM_FPS, CapGuard, FrameLimiter, PLAY_FPS } from './render/FrameLimiter';
import { DRAWING_BACK, DRAWING_LOST, GameScene } from './render/GameScene';
import { MenuPortrait } from './render/MenuPortrait';
import { readQuality, saveQuality } from './render/Quality';
import { ScreenCap } from './render/ScreenCap';
import {
  preloadEveryWizard,
  preloadSkinnedWizard,
  uploadTexturesWith,
} from './render/wizard/SkinnedWizard';
import { AccountGate } from './ui/AccountGate';
import { AccountSheet } from './ui/AccountSheet';
import { AdventureToast } from './ui/AdventureToast';
import { BlindVeil } from './ui/BlindVeil';
import { CampTour } from './ui/CampTour';
import { ComboCallouts } from './ui/ComboCallouts';
import { GlyphPicker } from './ui/GlyphPicker';
import { GrimoireBook, type GrimoireOpening } from './ui/GrimoireBook';
import type { HighlightView } from './ui/HighlightCard';
import { Hud, PHASE_NAMES, type WizardBadge } from './ui/Hud';
import { HurtEdge } from './ui/HurtEdge';
import { Lobby } from './ui/Lobby';
import { LostDrawing } from './ui/LostDrawing';
import { MasterBubble } from './ui/MasterBubble';
import { MatchLoading } from './ui/MatchLoading';
import { Menu } from './ui/Menu';
import { MenuRest } from './ui/MenuRest';
import { Minimap } from './ui/Minimap';
import { PauseMenu } from './ui/PauseMenu';
import { PocketStrip, type Practice } from './ui/PocketStrip';
import { ProfileScreen } from './ui/ProfileScreen';
import { ReplayOverlay } from './ui/ReplayOverlay';
import type { ResultPath } from './ui/ResultScreen';
import { SchoolPicker } from './ui/SchoolPicker';
import { Screens } from './ui/Screens';
import { StoryScreen } from './ui/StoryScreen';
import { TrainingChooser } from './ui/TrainingChooser';
import { TrainingPanel } from './ui/TrainingPanel';
import { TutorialCard } from './ui/TutorialCard';
import { preloadTitleArt } from './ui/titleArt';
import { playTitleEntrance } from './ui/titleEntrance';
import { UiObstacles } from './ui/UiObstacles';
import { Wardrobe } from './ui/Wardrobe';
import { WeaveName } from './ui/WeaveName';
import { WorldLabels } from './ui/WorldLabels';

// Aquí se arma el juego: se crean las piezas, se conectan entre sí y corre el bucle. Lo que
// hace cada una vive en su archivo (escena, dibujo y curso de la partida, pantallas, sala).

// Lo primero: si algo falla de aquí en adelante, queda en el registro (ver docs/errores.md).
startErrorReports(() => ({ room: net?.code ?? '', match: describeMatch() }));
// Avisa al guardia de `index.html` que el código llegó; si antes tuvo que recargar, queda anotado.
const rebooted = confirmBoot();
if (rebooted) reportProblem('error', `Arranque: ${rebooted}; se recargó y ahora sí arrancó`);
// Una partida en red que no terminó la vez anterior (caída, cerrada a la mitad): su informe sale ahora.
const leftover = blackBox().takeLeftover();
if (leftover) {
  const { room, match: where } = leftover;
  reportProblem('rendimiento', leftover.message, leftover.detail, { room, match: where });
}
blockBrowserGestures();
// El iPhone puede abrir el juego desde el ícono de inicio con la página más baja que la pantalla.
watchInstalledViewport();
// Abierto desde el ícono recién agregado a inicio: trae el progreso que tenía Safari.
adoptCarriedProgress();
// Para jugar hace falta cuenta (ver docs/cuentas.md). Si con esta cuenta se jugó en otro celular
// desde la última vez, se trae ese progreso (y se abre de nuevo con él).
const account = new Account();
// Y el progreso se guarda en la cuenta cada vez que cambia.
const backup = new ProfileBackup(account);
const accountChecked = account.refresh().then((changed) => {
  if (!changed) return;
  // Lo de este celular quedó reemplazado: no se vuelve a subir al recargar (ver `freeze`).
  backup.freeze();
  location.reload();
});
backup.start(accountChecked);
const canvas = document.querySelector<HTMLCanvasElement>('#game');
const uiRoot = document.querySelector<HTMLElement>('#ui');
if (!canvas || !uiRoot) {
  throw new Error('Faltan el canvas o la capa de interfaz');
}
/** La capa de interfaz, ya comprobada (las funciones no ven el chequeo de arriba). */
const uiLayer: HTMLElement = uiRoot;

// ---------- Estado de la sesión ----------

/** Las reglas de la partida en curso: cambian de mapa entre el 1v1 (plaza) y los equipos (jungla). */
let rules: GameRules = GAME_RULES;
/** La partida a la vista (local, entrenamiento o en red), o null en los menús. */
let match: MatchView | null = null;
/** La sala en red, si estás jugando con amigos (también mientras se espera en la sala). */
let net: NetMatch | null = null;
/** Con la pausa abierta contra la IA, la partida se detiene; en red sigue corriendo. */
let paused = false;
/** Partidas empezadas en esta visita (para el registro de errores). */
let matchCount = 0;
/** El nombre y color de cada mago de la partida. */
let badges = new Map<number, WizardBadge>();
let profile = loadProfile();
let quality = readQuality();
/** Si se ven los números de daño en las partidas (en el entrenamiento, siempre). */
let damageNumbers = readDamageNumbers();
/** Una invitación que llegó antes de que eligieras nombre: se usa al salir del Vestidor. */
let pendingInvite = '';

// ---------- Piezas ----------

const view = new GameScene(canvas, rules, PLAYER_ID);
view.applyQuality(quality);
// Mientras se está en el menú, se preparan de a poco los hechizos de muestra para compilar
// sus sombreadores al empezar cada partida (ver `render/ShaderWarmup.ts`).
view.warmup.prepare(
  view.scene,
  view.camera,
  () => view.lightKey,
  () => match === null,
);
const { renderer, rig, resolution } = view;
/** Pasa solo a Gráficos livianos si el celular sigue lento con la resolución al mínimo. */
const autoQuality = new AutoQuality();
/** El menú se queda quieto tras un rato sin tocar la pantalla (ver `ui/MenuRest.ts`). */
const menuRest = new MenuRest();
// Al volver el dibujo (WebGL) el lienzo queda en blanco: se vuelve a dibujar aunque nadie toque.
canvas.addEventListener('webglcontextrestored', () => menuRest.touch());

function setQuality(next: QualityName): void {
  quality = next;
  saveQuality(quality);
  view.applyQuality(quality);
  menu.setLight(quality === 'liviana');
  if (match) diagnostics.qualityChanged(quality);
  else prewarmStudio();
}
const input = new PlayerInput();
const human = new HumanController(
  input,
  (screen) => rig.moveToGround(screen.right, screen.up),
  (screen) => rig.screenToGround(screen.right, screen.up),
  rules,
);
const audio = new GameAudio();
const grimoire = new Grimoire();
const comboLog = new ComboLog();
const playerStats = new PlayerStats();
const plans = new BattlePlans();
// Quien ya eligió linaje y nunca armó un plan parte con el de su linaje.
if (profile.school) plans.seed(schoolOf(profile.school), (combo) => comboLog.isUnlocked(combo));
const grimoireSeen = new GrimoireSeen(() => writtenPages(grimoire, comboLog));
// El modo Camino ya no existe (lo reemplazó la Historia): su avance guardado se borra, también
// del respaldo, que se sube sin él la próxima vez.
try {
  localStorage.removeItem('crisol.camino');
} catch {
  // Sin almacenamiento no hay nada que borrar.
}
/** Por dónde vas en la Historia de tu Linaje (se arma al elegirlo). */
let storyProgress: StoryProgress | null = null;
/**
 * La Historia como aventura (el prólogo de Umbra). Mientras se prueba la partida en red con
 * amigos el contenido nuevo está congelado: solo la ve quien abrió el juego una vez con
 * `?aventura` (y `?aventura=no` la apaga). Todos los demás siguen con la Historia de siempre.
 */
const ADVENTURE_FLAG = 'crisol.aventura.activa';
try {
  const asked = new URLSearchParams(location.search).get('aventura');
  if (asked === 'no') localStorage.removeItem(ADVENTURE_FLAG);
  else if (asked !== null) localStorage.setItem(ADVENTURE_FLAG, '1');
} catch {
  // Sin almacenamiento, la aventura no se enciende.
}
function adventureOn(): boolean {
  try {
    return localStorage.getItem(ADVENTURE_FLAG) === '1';
  } catch {
    return false;
  }
}
/** Se reintenta cuantas veces haga falta: perder en la aventura no devuelve al principio. */
const ADVENTURE_CONTINUES = 99;
let adventureRun: StoryProgress<AdventureBeat> | null = null;
function adventure(): StoryProgress<AdventureBeat> {
  adventureRun ??= new StoryProgress(umbraPrologue(), 'crisol.aventura', ADVENTURE_CONTINUES);
  return adventureRun;
}
const journal = new AdventureJournal();
/** Alguien habla en una zona: al terminar la escena, la zona sigue en vez de la Historia. */
let zoneTalk = false;
/** Los velos, las cosas que se recogen y la salida de la zona a la vista. */
let adventureView: AdventureView | null = null;
/**
 * Los hechiceros que te ganaste con logros. Quien ya jugaba se queda con el que lleva puesto y
 * con lo que su historial ya cumple.
 */
const outfitUnlocks = new OutfitUnlocks(unlockCounts, profile.look.outfit);
const obstacles = new UiObstacles(uiRoot);
const labels = new WorldLabels(uiRoot, obstacles);
const controls = new TouchControls(uiRoot, input);
const minimap = new Minimap(uiRoot, rules);
const menuPortrait = new MenuPortrait(rules);
const diagnostics = new Diagnostics(uiRoot, audio.engine, renderer);
const blindVeil = new BlindVeil(uiRoot);
const hurtEdge = new HurtEdge(uiRoot);
const comboCallouts = new ComboCallouts(uiRoot, obstacles);
const playReader = new PlayReader();
const hitFeedback = new HitFeedback({
  damage: (amount, targetId) => comboCallouts.showDamage(amount, targetId),
  status: (word, targetId) => comboCallouts.showStatus(word, targetId),
});
// Mirar a los lados (arrastrando en la pantalla o con ✦ sin tejido) suelta el duelo: la cámara
// queda libre.
function startLooking(): void {
  if (match && (match.present?.(match.player) ?? match.player).lockTarget !== null) {
    input.push({ type: 'lock', targetId: null });
  }
  tutorialCard.collapse();
  if (tutorial?.signal('look')) {
    stepDone();
    afterTutorialAdvance();
    tutorialCard.render();
  }
}
const cameraDrag = new CameraDrag(canvas, (radians) => rig.rotate(radians), startLooking);
const screenAwake = new ScreenAwake();
const hud = new Hud(uiRoot, rematch, () => showMenu());
const weaveName = new WeaveName(hud.layer, (weave) => grimoire.has(weave));
const pocketStrip = new PocketStrip(hud.playerColumn, plans);
preloadTitleArt();
// El Errante de Meshy baja en segundo plano: si no llega a tiempo, ese mago se arma en código.
// Al llegar, el retrato del menú se vuelve a armar por si lo lleva puesto.
const ownWizard = preloadSkinnedWizard([profile.look.outfit]);
void ownWizard.then(() => menuPortrait.setLook(ownLook(profile)));
// Las texturas de los hechiceros se suben al bajar, no en el cuadro en que aparecen. Los demás
// hechiceros bajan de fondo, de a uno, solo fuera de partida: así ninguno baja en plena pelea.
uploadTexturesWith();
preloadEveryWizard(() => match === null, 10_000);
const menu = new Menu(
  uiRoot,
  (options) => startMatch(options),
  () => openWardrobe(),
  () => openGrimoire(),
  () => openLobby(),
  () => trainingChooser.show(!comboLog.tutorialDone && tutorialProgress.count === 0),
  () => void quickMatch(),
  audio.engine,
  () => profileScreen.open(profile, playerStats.record, currentAchievements()),
);
menu.setLight(quality === 'liviana');
menu.onCampSound(
  (school) => audio.setCamp(school),
  () => audio.thunder(),
);
menu.onStory = () => openStory();
// El perfil va encima del menú, que queda detrás con tu mago (como la sala con amigos).
const profileScreen = new ProfileScreen(uiRoot, (open) => {
  if (open) menu.showBehind();
  else menu.visible = true;
});
const wardrobe = new Wardrobe(
  uiRoot,
  (draft, silhouette) => view.showPreview(ownLook(draft), rules, silhouette),
  (done) => {
    profile = done;
    saveProfile(profile);
    closeOverlays();
  },
  profile,
  () => accountSheet.open(),
);
wardrobe.outfits = outfitUnlocks;
const accountSheet = new AccountSheet(menu.side, uiRoot, account, backup);
const accountGate = new AccountGate(uiRoot, account, backup, () => profile.name);
accountGate.onDone = () => {
  accountSheet.refresh();
  welcome();
};
// Si la sesión deja de servir (se cerró o cambió la contraseña en otro celular), se vuelve a entrar.
account.onSignedOut = () => {
  accountSheet.close();
  accountGate.show();
};
const grimoireBook = new GrimoireBook(
  uiRoot,
  () => closeOverlays(),
  () => rules,
  plans,
  grimoireSeen,
);
grimoireBook.onRead = () => refreshGrimoireBadge();
grimoireBook.onTry = (practice) => tryFromGrimoire(practice);
grimoireBook.stats = () => playerStats.record;
const mentor = new MentorMemory();
grimoireBook.mentor = mentor;
refreshGrimoireBadge();
refreshWardrobeBadge();
const glyphPicker = new GlyphPicker(uiRoot, (glyph) => match?.chooseGlyph(glyph));
glyphPicker.plans = plans;
const trainingPanel = new TrainingPanel(
  uiRoot,
  hud.playerColumn,
  (on) => {
    if (match instanceof TrainingMatch) match.restless = on;
  },
  () => showMenu(),
);
const tutorialProgress = new TutorialProgress();
const trainingChooser = new TrainingChooser(
  uiRoot,
  (choice) =>
    choice.kind === 'tutorial'
      ? startTraining({ chapter: choice.chapter, onlyOne: choice.onlyOne })
      : startTraining(),
  (chapterId) => tutorialProgress.has(chapterId),
  () => schoolChapters(),
);

/** Los capítulos del tutorial de tu linaje, con el primer hechizo de tu tríada para leerlo. */
function schoolChapters() {
  const first = plans.filled.find((f) => f.slot.kind === 'spell')?.slot;
  const triadSpell = first?.kind === 'spell' ? spellOf(first.weave) : null;
  return tutorialChapters(profile.school ?? 'brasa', triadSpell);
}
const schoolPicker = new SchoolPicker(
  uiRoot,
  (school) => chooseSchool(school),
  (key) => audio.say(key),
);
const tutorialCard = new TutorialCard(
  uiRoot,
  () => freePlay(),
  () => {
    // Al terminar el tutorial: al Grimorio, en la pestaña de combos donde quedó el regalo.
    showMenu();
    openGrimoire({ tab: 'combos' });
  },
  () => afterTutorialAdvance(),
);
/** El tutorial en curso, si el entrenamiento es el tutorial. */
let tutorial: Tutorial | null = null;
/** El maestro que habla en el examen del tutorial (tu primera partida de verdad). */
const masterBubble = new MasterBubble(uiRoot);
// Si el celular le quita el dibujo a la página y no lo devuelve, se ofrece recargar.
const lostDrawing = new LostDrawing(uiRoot);
window.addEventListener(DRAWING_LOST, () => {
  lostDrawing.visible = true;
});
window.addEventListener(DRAWING_BACK, () => {
  lostDrawing.visible = false;
});
/** Qué dice el maestro en el examen y cuándo; null fuera del examen. */
let examCoach: ExamCoach | null = null;
/** El recorrido del campamento: el maestro muestra el menú tras ganar el examen. */
const campTour = new CampTour(uiRoot, () => uiRoot);
/** Si el recorrido del campamento espera (`pendiente`) o ya se hizo (`hecho`). */
const TOUR_KEY = 'crisol.tutorial.recorrido';
/** Lo que tarda en empezar el recorrido: que el menú termine de entrar. */
const TOUR_DELAY_MS = 1400;

function tourState(): string | null {
  try {
    return localStorage.getItem(TOUR_KEY);
  } catch {
    return null;
  }
}

function setTourState(value: 'pendiente' | 'hecho'): void {
  try {
    localStorage.setItem(TOUR_KEY, value);
  } catch {
    // Sin almacenamiento (modo privado): el recorrido se podría repetir, nada más.
  }
}

/** De vuelta en el menú tras ganar el examen: el maestro lo muestra, una sola vez. */
function maybeStartTour(): void {
  if (tourState() !== 'pendiente' || !profile.school) return;
  const school = profile.school;
  window.setTimeout(() => {
    if (!menu.shown || campTour.open || match !== null) return;
    campTour.start(school, () => setTourState('hecho'));
  }, TOUR_DELAY_MS);
}
const lobby = new Lobby(
  uiRoot,
  () => void createRoom(),
  (code) => joinRoom(code),
  () => showMenu(),
  () => net?.begin(),
  (settings) => net?.configure(settings),
);
const matchRenderer = new MatchRenderer(
  uiRoot,
  view,
  {
    hud,
    labels,
    minimap,
    controls,
    blindVeil,
    hurtEdge,
    comboCallouts,
    obstacles,
    weaveName,
    pocketStrip,
  },
  audio,
  input,
);
const flow = new MatchFlow({
  view,
  hud,
  audio,
  minimap,
  controls,
  glyphPicker,
  grimoire,
  comboLog,
  plans,
  mentor,
  comboCallouts,
  renderer: matchRenderer,
  diagnostics,
  stats: playerStats,
  school: () => profile.school,
  replay: (clip, card) => playReplay(clip, card),
  story: (won) => storyResult(won),
  unlocks: (match) => outfitUnlocks.afterMatch(match).map(outfitName),
  achievements: () => currentAchievements(),
  disarmed: () => playReader.counts.get('disarmed') ?? 0,
});

// ---------- Repetición ----------

/** La repetición en curso (se dibuja en vez de la partida terminada) y la última, para "Ver". */
let replay: ReplayView | null = null;
let lastReplay: { readonly clip: ReplayClip; readonly card: HighlightView | null } | null = null;
const replayOverlay = new ReplayOverlay(uiRoot, () => stopReplay(true));
hud.onGrimoire = (page) =>
  openGrimoireOver(
    page.kind === 'spell'
      ? { spell: page.weave }
      : page.kind === 'combo'
        ? { tab: 'combos' }
        : page.kind === 'rival'
          ? { rival: SPELL_WEAVES[page.spell] }
          : page.kind === 'status'
            ? { status: { status: page.status, element: page.element } }
            : page.kind === 'plan'
              ? { tab: 'plan' }
              : page.kind === 'counsel'
                ? { counsel: true }
                : {},
  );
hud.onReplay = () => {
  if (lastReplay) playReplay(lastReplay.clip, lastReplay.card);
};

/** Muestra la repetición sobre el resultado, que vuelve al terminar o al tocar Saltar. */
function playReplay(clip: ReplayClip, card: HighlightView | null): void {
  if (!match) return;
  lastReplay = { clip, card };
  replay = new ReplayView(clip, match);
  hud.setResultHidden(true);
  view.clearSpells();
  hitFeedback.reset();
  rig.snap();
  replayOverlay.show(card);
}

/** Termina la repetición; con `toResult`, vuelve el resultado (si no, se sale de la partida). */
function stopReplay(toResult: boolean): void {
  if (!replay) return;
  replay = null;
  replayOverlay.hide();
  view.clearSpells();
  if (toResult) hud.setResultHidden(false);
}

/** Un paso de la repetición: los mismos efectos y sonidos que en la partida. */
function stepReplay(current: ReplayView): void {
  const events = current.step();
  view.effects.onEvents(events, current.state, (id) => view.creatures.positionOf(id));
  audio.onEvents(events, current.state);
  if (damageNumbers) hitFeedback.onStep(events, current.state, current.playerId);
  for (const event of events) {
    if (event.type === 'combo') comboCallouts.show(event.combo, event.targetId);
    if (event.type === 'clash') comboCallouts.showClash(event.pos, event.survivorId !== null);
  }
}
const storyScreen = new StoryScreen(uiRoot, {
  sceneDone: () => {
    if (zoneTalk) {
      endZoneTalk();
      return;
    }
    if (adventureOn()) adventure().advance();
    else storyProgress?.advance();
    playStory();
  },
  fight: (fight) => startStoryFight(fight),
  restart: () => {
    if (adventureOn()) {
      adventure().restart();
      journal.clear();
    } else storyProgress?.restart();
    playStory();
  },
  close: () => {
    // Cerrar lo que se dice en una zona deja la zona: vuelve al menú, como Salir.
    if (zoneTalk || match instanceof AdventureMatch) {
      zoneTalk = false;
      showMenu();
      return;
    }
    refreshStory();
    menu.visible = true;
  },
});
const adventureToast = new AdventureToast(uiRoot);
const pauseMenu = new PauseMenu(
  uiRoot,
  audio.engine,
  {
    onPause: (value) => {
      paused = value;
      if (value && match && match !== net) controls.visible = false;
    },
    onMenu: () => showMenu(),
    onGrimoire: () =>
      openGrimoireOver({ canTry: match instanceof TrainingMatch && tutorial === null }),
    onDiagnostics: (on) => {
      diagnostics.enabled = on;
    },
    onDamageNumbers: (on) => {
      damageNumbers = on;
      saveDamageNumbers(on);
    },
    onLightGraphics: (on) => {
      // Lo que elige el jugador manda: no se vuelve a cambiar solo.
      autoQuality.stop();
      setQuality(on ? 'liviana' : 'alta');
    },
    onSound: () => menu.refreshSound(),
  },
  diagnostics.enabled,
  quality === 'liviana',
  damageNumbers,
);
menu.onSettings = () => pauseMenu.openSettings();
const screens = new Screens({
  view,
  menu,
  menuPortrait,
  wardrobe,
  grimoireBook,
  lobby,
  hud,
  labels,
  controls,
  minimap,
  blindVeil,
  hurtEdge,
  comboCallouts,
  glyphPicker,
  pauseMenu,
  trainingPanel,
  obstacles,
  cameraDrag,
  screenAwake,
  renderer: matchRenderer,
  diagnostics,
  audio,
});
// "Atrás" en plena partida abre la Pausa; en la sala de espera no hace nada.
const backGuard = new BackGuard(
  () => match !== null || net !== null,
  () => {
    if (match && !pauseMenu.isOpen) pauseMenu.open();
  },
);
const tapToLock = new TapToLock(
  canvas,
  view.camera,
  input,
  () =>
    match
      ? { state: match.state, player: match.present?.(match.player) ?? match.player, rules }
      : null,
  () => rig.forward(),
);
controls.onDuelButton = () => tapToLock.cycle();
controls.onTap = (x, y) => tapToLock.tapAt(x, y);
controls.onLookStart = startLooking;
controls.onLook = (radians) => rig.rotate(radians);

// ---------- Reacciones a lo que toca el jugador ----------

input.onAction((action) => {
  if (!match) return;
  // Tus notas suenan al tocar, con tu tejido tal como lo ves (predicción local incluida).
  const shown = match.present?.(match.player) ?? match.player;
  audio.playerAction(action, shown);
  // En red, el destello de lanzar sale al tocar ✦, sin esperar a la Sala.
  if (match === net && action.type === 'cast' && !shown.channel && shown.hp > 0) {
    view.effects.castFlash(match.interpolated(shown.id, shown.pos, lastAlpha), shown.weave);
  }
});
// Un clic suave en los botones de los menús (los del combate ya suenan con su nota).
uiRoot.addEventListener('click', (event) => {
  const button = (event.target as HTMLElement | null)?.closest('button');
  if (!button || button.closest('.element-button, .cast-button, .cancel-button, .duel-button')) {
    return;
  }
  // En el menú, las opciones suenan con la nota de tu Linaje y "Entrar al Crisol" con los cinco.
  const school = menu.campSchool;
  if (button.closest('.menu-play')) audio.enterCrisol();
  else if (school && button.closest('.menu-entry, .menu-tab, .menu-link')) audio.menuTouch(school);
  else audio.click();
  // Y un toque corto en la mano (Android; el iPhone no deja): las placas, un poco más firme.
  tap(button.classList.contains('primary') ? 12 : 6);
});
// Safari en iPhone solo pinta `:active` (los botones que se hunden) si alguien escucha el toque.
document.addEventListener('touchstart', () => {}, { passive: true });
// Si el celular cambia de app en plena partida contra la IA, queda en pausa.
document.addEventListener('visibilitychange', () => {
  if (document.hidden && match && match !== net) pauseMenu.open();
});
window.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  // Fuera de partida, Escape solo cierra los Ajustes del menú.
  if (!match) {
    if (pauseMenu.isOpen) pauseMenu.close();
    return;
  }
  // El Grimorio abierto encima se cierra primero (vuelve a la Pausa o al resultado).
  if (grimoireBook.visible) {
    grimoireBook.hide();
    return;
  }
  if (pauseMenu.isOpen) pauseMenu.close();
  else pauseMenu.open();
});
window.addEventListener('resize', () => view.resize());
// Al cerrar el teclado (el nombre, el código de sala), Safari en iPhone puede dejar la página
// corrida hacia arriba y los menús descuadrados: se vuelve a su lugar.
document.addEventListener('focusout', (event) => {
  if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) {
    window.scrollTo(0, 0);
  }
});

// ---------- Navegación ----------

/** Cambia el mapa que se dibuja y el que usan el minimapa y la vista. */
function useRules(next: GameRules): void {
  rules = next;
  view.useRules(next);
  minimap.setRules(next);
}

/** La práctica empezó con Probar desde el Grimorio del menú: Salir vuelve al libro. */
let backToGrimoire = false;

function showMenu(): void {
  masterBubble.hide();
  examCoach = null;
  // Salir a propósito de una sala: al recargar ya no se vuelve sola.
  if (net) {
    leftRoom();
    // A mitad de partida: lo que guardó la caja negra sale ya (al terminar ya se vació).
    const left = blackBox().takeLeft();
    if (left) {
      reportProblem('rendimiento', left.message, left.detail, {
        room: left.room,
        match: left.match,
      });
    }
  }
  net?.close();
  net = null;
  if (location.search) history.replaceState(null, '', location.pathname);
  paused = false;
  loader.cancel();
  stopReplay(false);
  lastReplay = null;
  match = null;
  adventureView?.dispose();
  adventureView = null;
  adventureToast.hide();
  uiLayer.classList.remove('adventure', 'talking');
  view.arena.setWild(false);
  zoneTalk = false;
  storyScreen.hide();
  endTutorial();
  useRules(GAME_RULES);
  screens.menu(profile, grimoire);
  pocketStrip.setPractice(null);
  refreshGrimoireBadge();
  // Lo que se gana fuera de una partida (el tutorial, un acto de la Historia) se abre aquí.
  outfitUnlocks.check();
  refreshWardrobeBadge();
  refreshStory();
  // De vuelta en el menú (al terminar una partida o el tutorial): se respalda lo nuevo.
  void backup.sync();
  if (backToGrimoire) {
    backToGrimoire = false;
    openGrimoire({ resume: true });
  }
  maybeStartTour();
}

/** La Historia de tu Linaje, armada la primera vez que se pide. */
function story(): StoryProgress | null {
  const school = profile.school;
  if (!school) return null;
  storyProgress ??= new StoryProgress(storyFor(school));
  return storyProgress;
}

/** En la tarjeta del menú: por dónde vas. */
function refreshStory(): void {
  if (adventureOn()) {
    menu.setStory(adventure().finished ? 'Prólogo' : 'Aventura');
    return;
  }
  const run = story();
  if (!run) {
    menu.setStory(null);
    return;
  }
  const beat = run.current;
  menu.setStory(
    run.finished ? 'Actos 1 y 2' : beat && beat.id !== 'preludio' ? `Acto ${beat.act}` : 'Empezar',
  );
}

/** Abre la Historia donde quedaste. */
function openStory(): void {
  if (!adventureOn() && !story()) return;
  enterImmersive();
  menu.visible = false;
  playStory();
  playTitleEntrance('Historia');
}

/** Muestra lo que toca: una escena, la tarjeta del combate o el final de lo que hay. */
function playStory(): void {
  if (adventureOn()) {
    playAdventure();
    return;
  }
  const run = story();
  if (!run) return;
  const beat = run.current;
  if (!beat || run.finished) storyScreen.showEnd();
  else if (beat.kind === 'scene') storyScreen.showScene(beat, run.wasSeen(beat.id));
  else storyScreen.showFight(beat, run.continuesLeft, STORY_CONTINUES);
}

/** Un combate de la Historia: contra la IA, con los personajes del guion. */
function startStoryFight(fight: StoryFight): void {
  startMatch({
    mode: fight.mode,
    deathRule: 'out',
    affinity: profile.affinity,
    botLevel: fight.botLevel,
    story: fight,
  });
  // En la aventura solo se ven los botones de lo que sabes tejer (y no la tríada de combos).
  controls.reveal(knownParts(fight.knows));
  if (fight.knows) pocketStrip.suppressed = true;
}

// ---------- Aventura ----------

/**
 * Lo que toca en la aventura: una escena (sin las líneas de lo que no llevas), una zona que se
 * recorre o un duelo, que empieza directo (la escena de antes ya lo presenta).
 */
function playAdventure(): void {
  const run = adventure();
  const beat = run.current;
  if (!beat || run.finished) {
    storyScreen.showEnd('Aquí termina el prólogo. El acto 1 llega pronto.');
  } else if (beat.kind === 'scene') {
    const lines = beat.lines.filter((line) => !line.needs || journal.has(line.needs));
    storyScreen.showScene({ ...beat, lines }, run.wasSeen(beat.id));
  } else if (beat.kind === 'fight') {
    storyScreen.hide();
    startStoryFight(beat);
  } else {
    storyScreen.hide();
    startZone(beat);
  }
}

/** Cómo se ve cada uno mientras no llegan sus modelos: por ahora, un mago con su túnica. */
function npcLook(npc: AdventureNpc): { readonly name: string; readonly look: typeof profile.look } {
  const robe = { adult: 'lino', old: 'ceniza', child: 'oxido', veiled: 'abismo' }[npc.figure];
  return { name: npc.name, look: { ...DEFAULT_LOOK, robe } };
}

/** Entra a una zona de la aventura (o la empieza de nuevo, si caíste). */
function startZone(zone: AdventureZone): void {
  enterImmersive();
  masterBubble.hide();
  menu.visible = false;
  const seed = (Math.random() * 2 ** 32) >>> 0;
  const current = new AdventureMatch(zone, GAME_RULES, human, journal, profile.affinity, seed);
  useRules(current.rules);
  beginMatch(current, (id) => {
    const npc = current.npcs.get(id);
    if (npc) return npcLook(npc);
    const foe = current.foes.get(id);
    return { name: foe?.foe.name ?? 'Hebra', look: { ...DEFAULT_LOOK, robe: 'carbon' } };
  });
  labels.bare(current.npcs.keys());
  view.arena.setWild(true);
  uiLayer.classList.add('adventure');
  pocketStrip.suppressed = true;
  adventureView?.dispose();
  adventureView = new AdventureView(zone);
  view.scene.add(adventureView.group);
  controls.reveal(knownParts(zone.knows));
  adventureToast.show(zone.name);
  obstacles.invalidate();
  afterZoneStep(current);
}

/** Los botones de lo que sabes tejer (y ✦ y deshacer); sin `knows`, todos. */
function knownParts(knows: StoryFight['knows']): ReadonlySet<HudPart> | null {
  if (!knows) return null;
  return new Set<HudPart>([...knows.elements, 'cast', 'undo']);
}

/** Lo que pasó en la zona: alguien habla, algo entra al diario, se llega a la salida o se cae. */
function afterZoneStep(current: AdventureMatch): void {
  for (const happening of current.takeHappenings()) {
    if (happening.kind === 'hint') {
      adventureToast.show(happening.text);
    } else if (happening.kind === 'gain') {
      const item = journalItem(happening.item);
      if (item) adventureToast.show(item.name, item.image);
      audio.discover();
    } else if (happening.kind === 'lines') {
      current.paused = true;
      zoneTalk = true;
      uiLayer.classList.add('talking');
      const over = !happening.lines.some((line) => line.style === 'silence');
      storyScreen.showScene(
        { kind: 'scene', id: 'zona', act: 0, lines: happening.lines },
        false,
        over,
      );
    } else if (happening.kind === 'fell') {
      // Caíste: la zona empieza de nuevo (lo que ya llevas se queda).
      window.setTimeout(() => {
        if (match === current) startZone(current.zone);
      }, 1500);
    } else {
      leaveZone();
      adventure().advance();
      playAdventure();
    }
  }
}

/** Terminó lo que se decía: la zona sigue. */
function endZoneTalk(): void {
  zoneTalk = false;
  uiLayer.classList.remove('talking');
  storyScreen.hide();
  if (match instanceof AdventureMatch) match.paused = false;
}

/** Deja la zona sin pasar por el menú (sigue la aventura). */
function leaveZone(): void {
  adventureView?.dispose();
  adventureView = null;
  uiLayer.classList.remove('adventure');
  view.arena.setWild(false);
  pocketStrip.suppressed = false;
  adventureToast.hide();
  match = null;
  controls.reveal(null);
  useRules(GAME_RULES);
}

/** Terminó un combate de la Historia: se guarda y se dice cómo sigue. */
function storyResult(won: boolean): ResultPath {
  if (adventureOn()) return adventureResult(won);
  const run = story();
  const beat = run?.current;
  const title = beat?.kind === 'fight' ? `Combate ${beat.number} · ${beat.title}` : 'Historia';
  if (!run || won) {
    run?.advance();
    return {
      title,
      passed: true,
      status: 'ganado',
      note: 'La historia sigue',
      again: 'Seguir',
      back: 'Menú',
    };
  }
  const loss = run.lose();
  if (loss.kind === 'retry') {
    return {
      title,
      passed: false,
      status: 'perdido',
      note:
        loss.left === 0
          ? 'Era tu última continuación: si vuelves a perder, empiezas el acto de nuevo'
          : `Te quedan ${loss.left} ${loss.left === 1 ? 'continuación' : 'continuaciones'}`,
      again: 'Reintentar',
      back: 'Menú',
    };
  }
  return {
    title,
    passed: false,
    status: 'perdido',
    note: `Se acabaron las continuaciones: vuelves al inicio del acto ${loss.act}`,
    again: 'Volver al acto',
    back: 'Menú',
  };
}

/** Terminó un duelo de la aventura: si ganas sigue; si pierdes, se reintenta sin límite. */
function adventureResult(won: boolean): ResultPath {
  const run = adventure();
  const beat = run.current;
  const title = beat?.kind === 'fight' ? beat.title : 'Aventura';
  if (won) {
    run.advance();
    return { title, passed: true, status: 'ganado', note: '', again: 'Seguir', back: 'Menú' };
  }
  run.lose();
  return {
    title,
    passed: false,
    status: 'perdido',
    note: 'Sabe lo mismo que tú',
    again: 'Reintentar',
    back: 'Menú',
  };
}

/**
 * Deja compilado lo que dibuja el Vestidor mientras se está en el menú, para que abra al tiro
 * (ver `GameScene.prewarmStudio`). En partida o con el Vestidor abierto no hace nada.
 */
function prewarmStudio(): void {
  if (match !== null || view.previewing) return;
  void view.prewarmStudio(ownLook(profile), rules, () => match === null);
}

function openWardrobe(): void {
  menu.visible = false;
  wardrobe.show(profile);
  view.showPreview(ownLook(profile), rules);
  // Lo recién ganado ya se ve marcado en la lista: deja de ser nuevo.
  outfitUnlocks.markSeen();
  refreshWardrobeBadge();
}

/** Hechiceros recién ganados, en el enlace del Vestidor. */
function refreshWardrobeBadge(): void {
  menu.setWardrobeNew(outfitUnlocks.freshCount);
}

/** Lo que cuenta para los logros del Vestidor, con lo que el juego ya guarda. */
/** Cuánto llevas de cada logro con niveles, con tu historial y tu Grimorio de ahora. */
function currentAchievements(): AchievementCounts {
  return achievementCounts(playerStats.record, {
    spells: grimoire.count,
    greatSpells: ALL_WEAVES.filter((weave) => weave.length === 3 && grimoire.has(weave)).length,
    combos: comboLog.unlockedCount,
    masterWins: outfitUnlocks.masterWins,
  });
}

function unlockCounts(): UnlockCounts {
  const record = playerStats.record;
  return {
    tutorial: comboLog.tutorialDone,
    wins: record.wins,
    spells: grimoire.count,
    greatSpells: ALL_WEAVES.filter((weave) => weave.length === 3 && grimoire.has(weave)).length,
    combos: comboLog.unlockedCount,
    beasts: record.beasts,
    online: record.online.played,
    storyActs: story()?.actsDone ?? 0,
    bestStreak: record.bestStreak,
    reactions: record.reactions,
    masterWins: 0,
  };
}

/**
 * El Grimorio desde el menú: ahí se puede ir a probar lo que leas. El menú queda detrás con su
 * campamento, como con la sala: el libro tapa casi todo y así no se dibuja la arena 3D entera
 * detrás de él (la primera vez, medio segundo de pantalla congelada al abrirlo).
 */
function openGrimoire(opening: GrimoireOpening = {}): void {
  menu.showBehind();
  grimoireBook.show(grimoire, comboLog, profile.school ? schoolOf(profile.school) : null, {
    canTry: true,
    ...opening,
  });
}

/** El Grimorio encima de la Pausa o del resultado: Volver regresa ahí mismo. */
function openGrimoireOver(opening: GrimoireOpening): void {
  grimoireBook.show(grimoire, comboLog, profile.school ? schoolOf(profile.school) : null, {
    ...opening,
    over: true,
    onClose: opening.onClose ?? (() => grimoireBook.hide()),
  });
}

/** El Grimorio abierto mientras mirabas a los demás: se cierra solo cuando dejas de mirar. */
let grimoireWhileOut = false;
lobby.onGrimoire = () => openGrimoireOver({});
matchRenderer.onGrimoire = () => {
  grimoireWhileOut = true;
  openGrimoireOver({
    onClose: () => {
      grimoireWhileOut = false;
      grimoireBook.hide();
    },
  });
};
matchRenderer.onWatchEnd = () => {
  if (!grimoireWhileOut) return;
  grimoireWhileOut = false;
  grimoireBook.hide();
};

/** Cuántas páginas nuevas del Grimorio faltan por leer, en el botón del menú. */
function refreshGrimoireBadge(): void {
  menu.setGrimoireNew(grimoireSeen.unread(writtenPages(grimoire, comboLog)));
}

/**
 * Probar desde el Grimorio: a Práctica libre con eso a la vista en vez del bolsillo. Si ya
 * estabas practicando (el Grimorio abierto desde la Pausa), se sigue ahí mismo.
 */
function tryFromGrimoire(practice: Practice): void {
  grimoireBook.hide();
  if (match instanceof TrainingMatch && tutorial === null) {
    pauseMenu.close();
  } else {
    startTraining();
    // Se vino desde el libro: al salir de la práctica se vuelve a él, en la misma página.
    backToGrimoire = true;
  }
  pocketStrip.setPractice(practice);
}

function closeOverlays(): void {
  wardrobe.hide();
  grimoireBook.hide();
  view.hidePreview();
  screens.refreshIdentity(profile, grimoire);
  refreshGrimoireBadge();
  void backup.sync();
  // Recién creado el hechicero (o un perfil de antes): falta elegir linaje.
  if (profile.name && !profile.school) {
    schoolPicker.show();
    return;
  }
  menu.visible = true;
  if (pendingInvite && profile.name) {
    const code = pendingInvite;
    pendingInvite = '';
    joinRoom(code);
  }
}

/**
 * Eligió linaje: queda para siempre y su elemento pasa a ser su Afinidad (en el Vestidor la
 * puede cambiar). Si nunca hizo el tutorial, entra directo; si venía de una invitación, a la sala.
 */
function chooseSchool(school: ElementId): void {
  profile = { ...profile, school, affinity: school };
  saveProfile(profile);
  // Tu primera tríada sale de tu linaje: el tutorial te enseña a leerla.
  plans.seed(schoolOf(school), (combo) => comboLog.isUnlocked(combo));
  screens.refreshIdentity(profile, grimoire);
  refreshStory();
  if (pendingInvite) {
    menu.visible = true;
    const code = pendingInvite;
    pendingInvite = '';
    joinRoom(code);
  } else if (tutorialProgress.count === 0 && !comboLog.tutorialDone) {
    startTraining({ chapter: 0, onlyOne: false });
  } else {
    menu.visible = true;
  }
}

function openLobby(): void {
  enterImmersive();
  menu.showBehind();
  lobby.showChoice(recentRoomCode());
}

// ---------- Partidas ----------

/** La pantalla antes de cada partida, mientras se baja y se prepara lo que hace falta. */
const loader = new MatchLoader(new MatchLoading(uiRoot), view);
/** El último consejo que se mostró (el siguiente es otro). */
let lastTip = '';

/**
 * Tapa la partida recién armada con la pantalla de carga hasta que esté lista. Contra la IA la
 * partida espera quieta detrás; en red la Sala espera a que todos terminen de cargar.
 */
function loadMatch(current: MatchView, origin: LoadingOrigin): void {
  const jungle = rules.arenaRadius > PLAZA_ARENA_RADIUS;
  lastTip = pickTip(jungle, lastTip, Math.random);
  const info = loadingInfo(
    {
      mode: current.options.mode,
      map: jungle ? 'jungle' : 'plaza',
      playerId: current.playerId,
      wizards: current.state.wizards,
      badges,
      omen: current.omen.id === NO_OMEN.id ? null : current.omen,
      origin,
    },
    lastTip,
  );
  const outfits = [...view.wizardLooks.values()].map((look) => look.outfit);
  void loader.run(info, outfits, current === net ? net : null).then((shown) => {
    if (shown) obstacles.invalidate();
  });
}

/** Contra la IA. */
function startMatch(options: MatchOptions): void {
  enterImmersive();
  if (!options.exam) examCoach = null;
  masterBubble.hide();
  const seed = (Math.random() * 2 ** 32) >>> 0;
  // En la Historia, el combate dice si es en la plaza o en la jungla.
  const arena = options.story?.arena;
  useRules(arena ? (arena === 'plaza' ? DUEL_RULES : GAME_RULES) : rulesForMode(options.mode));
  const current = new LocalMatch(options, rules, human, seed);
  // Nombres y aspecto de los rivales y aliados, sin repetir, elegidos con la semilla.
  const rng = new SeededRng(seed);
  const names = [...WIZARD_NAMES];
  const others = new Map(
    current.state.wizards
      .filter((w) => w.id !== PLAYER_ID)
      .map((w) => [
        w.id,
        {
          name: names.splice(rng.int(0, names.length - 1), 1)[0] ?? 'Hechicero',
          look: randomAppearance(rng),
        },
      ]),
  );
  // En la Historia, cada personaje con su nombre; los maestros, además, con su cara.
  for (const [id, seat] of current.seats) {
    const before = others.get(id);
    const master = seat.master && seat.school ? masterOf(seat.school) : null;
    const face = master ? ARCHETYPES.find((a) => a.id === master.archetype)?.look : undefined;
    // Un personaje con nombre se ve siempre igual: su aspecto sale de su nombre.
    const look =
      face ?? (seat.name ? randomAppearance(new SeededRng(nameSeed(seat.name))) : undefined);
    others.set(id, {
      name: seat.name || (before?.name ?? 'Hechicero'),
      look: look ?? before?.look ?? profile.look,
    });
  }
  beginMatch(current, (id) => others.get(id) ?? { name: 'Hechicero', look: profile.look });
  loadMatch(current, options.story ? { kind: 'story', fight: options.story } : { kind: 'ai' });
}

/** Una semilla fija a partir de un nombre. */
function nameSeed(name: string): number {
  let hash = 2166136261;
  for (const char of name) hash = Math.imul(hash ^ (char.codePointAt(0) ?? 0), 16777619);
  return hash >>> 0;
}

/**
 * El modo entrenamiento: tú contra un muñeco, con el panel de lo que estás tejiendo. Con
 * `lesson`, la tarjeta del tutorial guía paso a paso desde ese capítulo (o solo ese) y los
 * elementos descansan.
 */
function startTraining(lesson?: { readonly chapter: number; readonly onlyOne: boolean }): void {
  enterImmersive();
  useRules(rulesForMode({ kind: 'duel' }));
  const current = new TrainingMatch(rules, human, profile.affinity);
  useRules(current.rules);
  beginMatch(current, (id) => ({
    name: id === SECOND_DUMMY_ID ? 'Otro muñeco' : 'Muñeco',
    look: { ...DEFAULT_LOOK, robe: 'hueso' },
  }));
  trainingPanel.visible = true;
  if (lesson) {
    current.restless = false;
    trainingPanel.tutorial = true;
    const school = profile.school ?? 'brasa';
    tutorial = new Tutorial(
      current.playerId,
      DUMMY_ID,
      schoolChapters(),
      lesson.chapter,
      lesson.onlyOne,
    );
    tutorial.master = masterTutorial(school);
    current.examSpellbook = schoolSpellbook(examSchool(school).element);
    current.setDummy(tutorial.dummy);
    current.setSecondDummy(tutorial.secondDummy);
    tutorialCard.show(tutorial, school);
  }
  showTutorialHud();
  obstacles.invalidate();
}

/**
 * El examen del tutorial: deja el muñeco y entra a tu primera partida de verdad, un duelo al
 * mejor de 3 en la plaza contra un Aprendiz del linaje siguiente que solo teje su set, con su
 * pantalla de carga, sus rondas, sus Glifos y su resultado (con el consejo de tu maestro). El
 * maestro comenta la primera vez que pasa cada cosa. Si pierdes, Revancha lo repite.
 */
function startExam(): void {
  const school = profile.school ?? 'brasa';
  // Lo que se aprendió hasta aquí queda guardado (y el combo, regalado) antes de salir.
  for (const chapterId of tutorial?.finished ?? []) {
    if (chapterId !== 'examen') tutorialProgress.add(chapterId);
  }
  endTutorial();
  trainingPanel.visible = false;
  examCoach = new ExamCoach(masterTutorial(school).exam);
  startMatch({
    mode: { kind: 'duel' },
    deathRule: 'out',
    affinity: profile.affinity,
    botLevel: 'apprentice',
    exam: { rival: examSchool(school).element },
  });
}

/** Terminado el tutorial, seguir practicando con el mismo muñeco (otra vez quieto). */
function freePlay(): void {
  endTutorial();
  trainingPanel.tutorial = false;
  if (match instanceof TrainingMatch) {
    match.restless = true;
    match.setDummy('idle');
    match.setSecondDummy(false);
  }
}

/**
 * Después de que el tutorial avanzó: guarda los capítulos terminados, entrega los 3 combos al
 * cerrar el capítulo de combos y le dice al muñeco qué hacer ahora.
 */
function afterTutorialAdvance(): void {
  if (!tutorial) return;
  // El paso del examen lleva a la partida de verdad: queda hecho recién al ganarla.
  if (tutorial.finished.includes('examen')) {
    startExam();
    return;
  }
  for (const chapterId of tutorial.finished) {
    if (tutorialProgress.has(chapterId)) continue;
    tutorialProgress.add(chapterId);
    const gift = profile.school ? schoolOf(profile.school).combo : null;
    if (chapterId === GIFT_CHAPTER && gift && !comboLog.isGifted(gift)) {
      comboLog.gift(gift);
      const combo = COMBOS.find((c) => c.id === gift);
      if (combo) plans.placeGift(combo);
      audio.discover();
    }
  }
  // El maestro cierra la lección (o felicita): un momento bajo la guía.
  const line = tutorial.takeSpeech();
  if (line) tutorialCard.speak(line);
  if (match instanceof TrainingMatch) {
    match.setDummy(tutorial.dummy);
    match.setSecondDummy(tutorial.secondDummy);
  }
  showTutorialHud();
}

/**
 * La barra de botones que deja ver el tutorial y el botón que brilla (sin tutorial: todo). La
 * tríada aparece desde su lección y brilla cuando el maestro la señala; el detalle de lo que
 * tejes de Entrenamiento no va en el tutorial, donde la guía ya dice qué tocar.
 */
function showTutorialHud(): void {
  guided = tutorialPress();
  controls.reveal(tutorial?.hud ?? null, guided);
  pocketStrip.suppressed = tutorial !== null && !tutorial.showsTriad;
  pocketStrip.focused = tutorial?.step?.triad === true;
  trainingPanel.guided = tutorial !== null && !tutorial.done;
}

/** El botón que brilla ahora en el tutorial (ver `Tutorial.press`). */
let guided: HudPart | null = null;

/** El botón que toca apretar, según lo que llevas tejido en el entrenamiento. */
function tutorialPress(): HudPart | null {
  if (!tutorial) return null;
  const me = match instanceof TrainingMatch ? match.player : null;
  return tutorial.press(me?.weave ?? [], Boolean(me?.channel));
}

/** Cumpliste un paso del tutorial jugando: un ✓ y una campanita. */
function stepDone(): void {
  tutorialCard.celebrate();
  audio.stepDone();
}

function endTutorial(): void {
  tutorial = null;
  tutorialCard.hide();
  showTutorialHud();
}

/** Empieza (o reempieza) una partida en red: los nombres y el aspecto vienen de la sala. */
function startNetMatch(current: NetMatch): void {
  useRules(current.rules);
  const info = (id: number): PlayerInfo | undefined => current.roster.find((p) => p.id === id);
  beginMatch(current, (id) => ({
    name: info(id)?.name ?? 'Rival',
    look: info(id)?.look ?? profile.look,
  }));
  loadMatch(current, { kind: 'room', quick: current.quick });
}

/** Prepara la pantalla para una partida: magos, nombres, colores y HUD. */
function beginMatch(current: MatchView, other: OtherWizard): void {
  // Una carga a medias de otra partida ya no sirve (la que sigue pone la suya, si lleva).
  loader.cancel();
  backGuard.arm();
  backToGrimoire = false;
  pocketStrip.setPractice(null);
  stopReplay(false);
  lastReplay = null;
  match = current;
  matchCount++;
  view.effects.playerId = current.playerId;
  view.effects.ownCastShown = current === net;
  const cast = castOf(current, profile, other);
  badges = cast.badges;
  view.wizardLooks.clear();
  for (const [id, look] of cast.looks) view.wizardLooks.set(id, look);
  matchRenderer.setWizards(cast.looks, rules);
  view.clearSpells();
  labels.reset(badges, current.playerId);
  hitFeedback.reset();
  playReader.reset();
  flow.begin();
  // Una sala sin Presagio no muestra ninguno.
  if (current.omen.id === NO_OMEN.id) hud.setOmen(null);
  else hud.setOmen(current.omen.name, current.omen.description);
  hud.setPlayerName(profile.name);
  screens.match(current.endless === true, current === net);
  // Los sombreadores de todos los hechizos, sin bloquear (si ya estaban, no hace nada).
  void view.warmUp();
  resolution.restart();
  autoQuality.restart();
  diagnostics.matchStarted(resolution.pixelRatio, quality, screenCap.capped);
  // Si el tope ya se quitó en una partida anterior, el informe de esta también lo dice.
  if (capGuard.released) diagnostics.capReleased();
  capNoticeAt = elapsed + CAP_NOTICE_DELAY_S;
}

/** El botón Revancha del resultado: en red se pide a la sala; contra la IA, empieza otra. */
function rematch(): void {
  if (net) {
    // El resultado queda a la vista con el botón en espera: Menú sigue a mano si el otro se fue.
    net.requestRematch();
  } else if (match?.options.story) {
    // En la Historia, Revancha dice "Seguir" o "Reintentar": se vuelve a la Historia.
    showMenu();
    openStory();
  } else startMatch(match?.options ?? menu.options);
}

/**
 * Entra a una sala (nueva o de un amigo) y espera a que empiece. Los ajustes (modo, tiempo,
 * rondas…) los elige en la sala quien la creó, a la vista de todos.
 */
/**
 * Partida rápida: el servidor de salas dice a qué sala pública ir (una que espera gente, una en
 * su primera ronda con un mago de la IA libre, o una nueva). Si no responde, se juega lo mismo
 * contra la IA.
 */
async function quickMatch(): Promise<void> {
  enterImmersive();
  menu.showBehind();
  lobby.showRoom('', true);
  lobby.setStatus('Buscando partida…');
  try {
    const roomCode = await findQuickRoom();
    // Si volvió al menú mientras se buscaba, no se lo saca de ahí.
    if (!lobby.visible) return;
    joinRoom(roomCode, true);
  } catch {
    if (!lobby.visible) return;
    lobby.hide();
    startMatch({
      mode: QUICK_ROOM_SETTINGS.mode,
      deathRule: 'out',
      affinity: profile.affinity,
      botLevel: QUICK_ROOM_SETTINGS.botLevel,
    });
    hud.announce('No pudimos conectar con el servidor', 'Juegas contra la IA', 3);
  }
}

/**
 * Pide sala de Partida rápida: primero a Santiago y, si no contesta o está lleno, a Cloudflare
 * (ver net/serverUrl.ts).
 */
async function findQuickRoom(): Promise<string> {
  for (const url of await quickMatchUrls()) {
    try {
      const response = await fetch(url, { method: 'POST', signal: AbortSignal.timeout(5000) });
      const { roomCode } = (await response.json()) as { roomCode?: unknown };
      if (typeof roomCode === 'string' && isValidRoomCode(roomCode)) return roomCode;
    } catch {
      // Se prueba el siguiente.
    }
  }
  throw new Error('Sin sala');
}

/** Crea una sala para invitar amigos, en el servidor que la pueda recibir ahora. */
async function createRoom(): Promise<void> {
  joinRoom(randomRoomCode(Math.random, await newRoomServer()));
}

/** Cuántas veces se pidió entrar a una sala: si pide otra mientras se elige servidor, gana esa. */
let joinAttempt = 0;

function joinRoom(code: string, quick = false): void {
  net?.close();
  net = null;
  menu.showBehind();
  lobby.showRoom(code, quick);
  history.replaceState(null, '', `?sala=${code}`);
  backGuard.arm();
  const attempt = ++joinAttempt;
  void chooseRoomServer(code).then(() => {
    // Volvió al menú o entró a otra sala mientras tanto.
    if (attempt !== joinAttempt || !lobby.visible) return;
    connectRoom(code, quick);
  });
}

function connectRoom(code: string, quick: boolean): void {
  net = openRoom(
    code,
    {
      name: profile.name || 'Hechicero',
      look: profile.look,
      affinity: profile.affinity,
      ...(quick ? { quick: true } : {}),
    },
    {
      lobby,
      hud,
      diagnostics,
      human,
      current: () => net,
      playing: () => match !== null,
      onStart: startNetMatch,
    },
  );
}

/** Qué se está jugando, para el registro de errores ("red #2 · free4 · ronda 3"). */
function describeMatch(): string {
  const current = match;
  if (!current) return net ? 'sala de espera' : 'menú';
  const where = current === net ? 'red' : current instanceof TrainingMatch ? 'entrenamiento' : 'IA';
  const mode = current.options.mode;
  const label =
    mode.kind === 'duel'
      ? '1v1'
      : mode.kind === 'teams'
        ? `${mode.size}v${mode.size}`
        : `libre ${mode.players}`;
  return `${where} #${matchCount} · ${label} · ronda ${current.roundNumber}`;
}

// ---------- Bucle ----------

// La simulación avanza en pasos fijos; el dibujo interpola entre ellos.
const clock = new FixedStepClock();
/** Tope de cuadros por segundo: menos calor y batería sin que se note. */
const limiter = new FrameLimiter();
const capGuard = new CapGuard(gpuInfo().modest);
let lastFrame = performance.now();
let elapsed = 0;
let lastAlpha = 1;
/** Si el celular frena la pantalla a 30 cuadros por segundo (Modo de bajo consumo). */
const screenCap = new ScreenCap();
/** El aviso del bajo consumo sale una vez por visita, pasado el anuncio de la ronda. */
const CAP_NOTICE_DELAY_S = 5;
let capNoticeAt = Number.POSITIVE_INFINITY;
let capNoticeShown = false;

/** Dibuja la partida en curso con lo que cambia de partida en partida. */
function renderMatch(current: MatchView, alpha: number, delta: number): void {
  if (current instanceof AdventureMatch && adventureView) {
    const inSight = new Set(current.pickupsInSight().map((p) => p.item));
    adventureView.update(current.state, inSight, current.exitOpen, elapsed, delta);
    adventureView.guide(
      current.guide,
      current.interpolated(current.playerId, current.player.pos, alpha),
      elapsed,
    );
  }
  if (examCoach && current instanceof LocalMatch) {
    const line = examCoach.onFrame(current.stage.kind);
    if (line) masterBubble.say(profile.school ?? 'brasa', line);
  }
  matchRenderer.render(current, alpha, delta, {
    rules,
    badges,
    covered: flow.finished || glyphPicker.isOpen,
    // La repetición va a su propio ritmo; el cierre de la ronda, solo a la partida.
    slowMotion: current === replay ? 1 : flow.slowMotion,
    finaleFocus: (id) => (current === replay ? null : flow.finaleFocus(id)),
  });
}

/** Si lo que mandó tu dedo es jugar: moverte, tejer o lanzar (no quedarse quieto). */
function playing(intent: Intent): boolean {
  return intent.kind === 'move' ? intent.x !== 0 || intent.z !== 0 : intent.kind !== 'lockTarget';
}

/** Avanza la partida un paso fijo y reparte lo que pasó a quien lo muestra o lo hace sonar. */
function stepMatch(current: MatchView): void {
  const events = current.step();
  view.effects.onEvents(events, current.state, (id) => view.creatures.positionOf(id));
  flow.announce(events, current, badges, rules);
  audio.onEvents(events, current.state);
  if (examCoach && current instanceof LocalMatch && current.options.exam) {
    const line = examCoach.onStep(events, current.stage.kind);
    if (line) masterBubble.say(profile.school ?? 'brasa', line);
    // Ganar el examen cierra el tutorial.
    const won = current.series.winnerTeam === current.player.team;
    if (current.stage.kind === 'finished' && won && !tutorialProgress.has('examen')) {
      tutorialProgress.add('examen');
      masterBubble.hide();
      if (tourState() !== 'hecho') setTourState('pendiente');
    }
  }
  if (damageNumbers || current instanceof TrainingMatch) {
    hitFeedback.onStep(events, current.state, current.playerId);
  }
  // Las jugadas que piden leer al rival solo se cuentan (para el resultado): no se avisan.
  playReader.onStep(events, current.state, current.playerId);
  for (const event of events) {
    if (event.type === 'combo') comboCallouts.show(event.combo, event.targetId);
    if (event.type === 'clash') comboCallouts.showClash(event.pos, event.survivorId !== null);
  }
  if (current instanceof TrainingMatch && tutorial && !tutorial.done) {
    // Al empezar a jugar, la guía se recoge a una línea para dejar ver la partida.
    if (current.lastIntents.some(playing)) tutorialCard.collapse();
    if (tutorial.onStep(events, current.state, current.lastIntents)) {
      stepDone();
      afterTutorialAdvance();
      tutorialCard.render();
    } else if (tutorialCard.refreshProgress() || tutorialPress() !== guided) {
      // Brilla el botón que toca apretar ahora: cambia con cada elemento que tejes.
      showTutorialHud();
    }
  }
  if (current instanceof TrainingMatch && tutorial && tutorialCard.anchoring) {
    // La mano del gesto sigue al muñeco (tocarlo) o se pone sobre ✦ (arrastrarlo).
    const head = labels.screenOf(DUMMY_ID);
    const cast = document.querySelector('.cast-button:not([hidden])')?.getBoundingClientRect();
    tutorialCard.place(
      head ? { x: head.x, y: head.y + 44 } : null,
      cast && cast.width > 0
        ? { x: cast.left + cast.width / 2, y: cast.top + cast.height / 2 }
        : null,
    );
  }
  if (current instanceof TrainingMatch) {
    for (const event of events) {
      if (event.type === 'release' && event.wizardId === current.playerId) {
        trainingPanel.cast(event.spell, rules);
      }
    }
  }
  if (current instanceof AdventureMatch) afterZoneStep(current);
}

renderer.setAnimationLoop((now) => {
  // Fuera de la partida en vivo (menús, pausa contra la IA, resultado) basta la mitad.
  // La repetición se ve como la partida: a cuadros completos.
  // Con la pantalla de carga encima tampoco: sus cuadros largos (compilar, subir texturas) no
  // cuentan como lentitud de la partida ni bajan la nitidez.
  const loading = loader.loading;
  const live =
    match !== null && !loading && !(paused && match !== net) && (!flow.finished || replay !== null);
  // Con "Ahorro de batería" la partida va a 30 (ver `platform/batterySaver.ts`).
  const playFps = batterySaver.on
    ? SAVER_FPS
    : capGuard.released
      ? Number.POSITIVE_INFINITY
      : PLAY_FPS;
  const due = limiter.ready(now, live ? playFps : CALM_FPS);
  // En los menús el juego casi no trabaja: si la pantalla igual llama cada 33 ms, la frena el
  // celular (ver render/ScreenCap.ts).
  if (match === null) screenCap.sample(limiter.screenIntervalMs);
  if (!due) return;
  // Nadie toca la pantalla hace un rato fuera de partida: todo se queda quieto y no se dibuja
  // (la última imagen sigue a la vista). El Vestidor no, que el mago gira con el dedo.
  const resting = match === null && !loading && !view.previewing && menuRest.resting(now);
  menu.resting = resting;
  if (resting) {
    lastFrame = now;
    return;
  }
  let simMs = 0;
  const frameMs = Math.min(now - lastFrame, 250);
  lastFrame = now;
  diagnostics.beginFrame(frameMs);
  // Con el tope de los menús los cuadros son largos a propósito: no cuentan como lentitud.
  // Con el celular frenado a 30, ir a 30 es ir a tope: no se baja nitidez por eso.
  // Con el ahorro de batería, ir a 30 también es ir a tope.
  const judgedMs =
    live && batterySaver.on
      ? Math.min(screenCap.judged(frameMs), (frameMs * SAVER_FPS) / PLAY_FPS)
      : screenCap.judged(frameMs);
  const newRatio = live ? resolution.sample(judgedMs) : null;
  if (newRatio !== null) {
    view.resize();
    diagnostics.resolutionChanged(newRatio);
  }
  if (live && quality === 'alta' && autoQuality.sample(judgedMs, resolution.canLower)) {
    setQuality('liviana');
    pauseMenu.setLightGraphics(true);
    hud.announce('Gráficos livianos', 'Tu celular iba lento: se cambia en Pausa', 2.6);
  }
  const delta = frameMs / 1000;
  elapsed += delta;
  // En el tutorial el aviso esperaría encima de la guía: sale después.
  if (live && screenCap.capped && !capNoticeShown && elapsed >= capNoticeAt && !tutorial) {
    capNoticeShown = true;
    hud.announce(
      'Tu celular va a 30 cuadros',
      '¿Modo de bajo consumo? Apágalo para ir más fluido',
      4,
    );
  }

  const current = match;
  // En red, entre el aviso de partida nueva (una revancha) y su primer estado no hay magos:
  // no hay nada que anunciar ni dibujar todavía. Un Samsung se caía justo ahí.
  const ready = current !== null && current.state.wizards.length > 0;
  // Contra la IA, la partida espera quieta detrás de la pantalla de carga.
  const pausedHere = (paused || loading) && current !== null && current !== net;
  if (current && pausedHere) {
    if (ready) renderMatch(current, lastAlpha, 0);
  } else if (current) {
    const { steps, alpha } = clock.advance(frameMs);
    const simStart = performance.now();
    lastAlpha = alpha;
    for (let i = 0; i < steps; i++) {
      stepMatch(current);
      if (replay) stepReplay(replay);
    }
    simMs = performance.now() - simStart;
    if (current.state.wizards.length > 0) {
      // El anuncio de la ronda espera a que se levante la pantalla de carga.
      if (!loading) {
        flow.advanceFinale(delta);
        flow.update(current, badges, rules);
      }
      renderMatch(replay ?? current, alpha, delta);
    }
    if (replay) {
      replayOverlay.setProgress(replay.progress);
      if (replay.done) stopReplay(true);
    }
  } else if (view.previewing) {
    view.updatePreview(elapsed, delta, rules, wardrobe.stageWidth, wardrobe.turntable);
    view.zone.update(rules.arenaRadius, elapsed);
  } else {
    rig.orbit(elapsed, delta);
    view.zone.update(rules.arenaRadius, elapsed);
    view.arena.setPhase('hunt');
  }

  // En el menú con campamento la pintura tapa la arena 3D entera: no se dibuja (solo el retrato).
  // Mientras la pintura carga o aparece tampoco: no tiene sentido subir la arena para taparla.
  const hidden = !current && !view.previewing && (menu.campCovers || menu.campComing);
  // Mientras se compila lo de la partida nueva, la escena no se dibuja (ver `game/MatchLoader.ts`).
  if (!hidden && loader.stage !== 'hidden') {
    view.render(
      elapsed,
      delta,
      pausedHere ? 0 : delta * (replay ? 1 : flow.slowMotion),
      current && current.state.wizards.length > 0 ? (replay ?? current).player.pos : null,
    );
  }
  if (current && !pausedHere && !flow.finished && !loading) {
    const moment =
      current.stage.kind === 'playing'
        ? PHASE_NAMES[roundPhase(current.state.tick, rules)]
        : 'Entre rondas';
    // Lo que debía durar el cuadro: un cuadro de pantalla por cada uno que el tope deja pasar.
    const expectedMs = limiter.screenIntervalMs * limiter.every;
    diagnostics.matchFrame(frameMs, simMs, view.load, moment, expectedMs);
    diagnostics.screenRate(limiter.screenIntervalMs);
    if (capGuard.sample(frameMs, limiter.every > 1)) diagnostics.capReleased();
  }
  // Tu mago en la tarjeta del menú, encima de la arena, solo mientras el menú está a la vista.
  const portraitRect = menu.portraitRect;
  // Más fino solo mientras la arena no se dibuja: así el retrato sale nítido sin costo extra.
  view.setMenuSharp(hidden && portraitRect !== null);
  if (portraitRect) {
    menuPortrait.render(renderer, portraitRect, elapsed, delta, menu.portraitBackdrop);
  }
});

// ---------- Inicio ----------

/**
 * Cuánto se espera, con tu mago ya bajado, para preparar el Vestidor. Esa preparación dibuja la
 * escena entera una vez y sube sus texturas: a los 1,5 s caía justo cuando el menú recién
 * aparecía y se iba a tocar (con el procesador 4 veces más lento, casi un segundo trabado).
 * Más tarde casi siempre ya se está en partida (y ahí no se hace) o mirando el menú tranquilo.
 */
const STUDIO_PREWARM_DELAY_MS = 8000;

// Un enlace de invitación (…?sala=K7QF) entra directo a la sala del amigo. Se lee antes de
// mostrar el menú, que limpia la dirección: antes se leía después y el enlace no servía.
// Sin invitación, si la página se recargó o cerró en plena partida, se vuelve a esa sala.
const invited =
  new URLSearchParams(location.search).get('sala')?.toUpperCase() || roomToRejoin() || '';
warmUpRooms();
showMenu();
// La pantalla de arranque se queda hasta que el menú se ve completo (ver platform/BootScreen.ts).
const boot = new BootScreen();
boot.track('Tejiendo la Trama…', 1, document.fonts.ready);
boot.track('Encendiendo el campamento…', 2, menu.campReady);
boot.track('Llamando a tu hechicero…', 3, ownWizard);
boot.finish(() => menu.replayEntrance());
// Con tu hechicero ya bajado y el menú a la vista, se prepara el Vestidor en un rato libre.
void ownWizard.then(() => setTimeout(prewarmStudio, STUDIO_PREWARM_DELAY_MS));
if (isValidRoomCode(invited)) pendingInvite = invited;
// Sin sesión en este celular, primero se entra o se crea la cuenta.
if (account.signedIn) welcome();
else accountGate.show();

/**
 * Con la cuenta abierta: la primera vez eliges nombre y personaje, y después tu linaje (también
 * los perfiles de antes). Si venías de una invitación, a la sala.
 */
function welcome(): void {
  if (!profile.name) openWardrobe();
  else if (!profile.school) {
    menu.visible = false;
    schoolPicker.show();
  } else if (pendingInvite) {
    const code = pendingInvite;
    pendingInvite = '';
    joinRoom(code);
  }
}

// Solo en desarrollo: acceso a la partida desde la consola para probar pantallas.
if (import.meta.env.DEV) {
  Object.assign(window, {
    crisol: { match: () => match, replay: () => replay, view, start: startMatch, autoQuality },
  });
}
