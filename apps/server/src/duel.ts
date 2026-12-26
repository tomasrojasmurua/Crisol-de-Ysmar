import {
  AFFINITY_RULES,
  BOT_PROFILES,
  blindedFrom,
  cleanLook,
  GLYPHS,
  type Glyph,
  HIGHLIGHT_RULES,
  NO_OMEN,
  OMENS,
  type Omen,
  randomLook,
  rulesForRoom,
  veiledFromTeam,
  WIZARD_NAMES,
} from '@crisol/content';
import {
  affinityPatch,
  BotController,
  canAct,
  combineMods,
  createHighlightTracker,
  createLogRound,
  createMatch,
  createMatchStats,
  createSeries,
  ELEMENT_IDS,
  type ElementId,
  finishHighlightRound,
  type GameEvent,
  type GameMode,
  type GameRules,
  type Highlight,
  type HighlightTracker,
  type Intent,
  isElementId,
  liveRules,
  type MatchLogRound,
  type MatchState,
  type MatchStats,
  modeSetup,
  playerCount,
  recordHighlights,
  recordLogRound,
  recordMatchStats,
  recordRound,
  SeededRng,
  type SeriesState,
  stepMatch,
  TICK_MS,
  TICK_RATE,
  teamCount,
  type Vec2,
  vec2,
  type Wizard,
  walkTarget,
} from '@crisol/core';
import {
  cleanRoomSettings,
  DEFAULT_ROOM_SETTINGS,
  type MatchLog,
  modeKey,
  type NetStage,
  type PlayerInfo,
  type PlayerLook,
  PROTOCOL_VERSION,
  QUICK_ROOM_SETTINGS,
  type RoomSettings,
  type StateFrame,
  sameMode,
} from '@crisol/protocol';

/** Pausa entre rondas, en pasos: tiempo para leer quién ganó (igual que en el celular). */
export const INTERMISSION_TICKS = TICK_RATE * 4;
/** Si alguien no elige Glifo en este tiempo, se le elige uno al azar. */
export const CHOOSE_TICKS = TICK_RATE * 25;
/**
 * Lo más que la Sala espera, al empezar una partida, a que cada celular termine su pantalla de
 * carga (hechiceros, sombreadores y hechizos cebados). Si alguien no avisa en este tiempo (sin
 * señal, un celular muy lento), la partida empieza igual y lo suyo sigue cargando.
 */
export const LOADING_TICKS = TICK_RATE * 15;
/** Glifos que se ofrecen entre rondas; quien perdió la ronda ve uno más. */
const GLYPH_OPTIONS = 3;
/** Mensajes de toques que se guardan por jugador (2 s): lo más viejo se descarta. */
const MAX_PENDING = 60;
/**
 * Mensajes que pueden quedar esperando después de jugar uno. Si hay más (la red los juntó), se
 * juegan juntos para no atrasar tus toques: el camino de esos pasos se junta en uno.
 */
const INPUT_BACKLOG = 2;
/** Un mensaje de toques: lo que tocó el celular en uno de sus pasos y su número. */
interface PendingInput {
  readonly seq: number;
  readonly intents: readonly Intent[];
}

/**
 * Cuántos pasos puede caminar la Sala "a cuenta" por un jugador cuyos toques no llegaron a tiempo
 * (medio segundo). Más que eso ya es un corte: se sigue caminando, pero sin anotarlo.
 */
export const MAX_CREDIT = 15;

/** Lo que juega este paso un jugador (ver `takeInputs`). */
export interface TakenInputs {
  readonly intents: Intent[];
  /**
   * Pasos de más que caminar antes del paso de la simulación, uno por cada mensaje juntado de
   * más: el núcleo camina una vez por paso, y el celular caminó una vez por mensaje.
   */
  readonly extraMoves: Vec2[];
}

/** Lo de un jugador que usa `takeInputs`. */
export interface InputSlot {
  pending: PendingInput[];
  acked: number;
  /** Pasos que la Sala ya caminó por mensajes que todavía no llegan (ver `takeInputs`). */
  credit: number;
}

/**
 * Lo que juega este paso un jugador: un mensaje de toques, como el celular los mandó, uno por
 * paso, así la Sala camina con tu mago exactamente una vez por cada paso que caminó el celular.
 * - **Llegó tarde** (la red lo atrasó): este paso sigue en la última dirección, como si hubiera
 *   llegado, y se anota en `credit`. Cuando llega, sus toques se juegan pero no se vuelve a
 *   caminar por él, y el celular, que lo sabe por el estado, tampoco lo repite al predecir.
 *   Antes, esa caminata de más dejaba a la Sala un paso adelante del celular y luego, al juntar
 *   mensajes, uno atrás: tu mago se corregía adelante y atrás unas 50 veces por minuto en una
 *   red con vaivén.
 * - **Se juntaron** (más de `INPUT_BACKLOG` esperando): se juegan juntos para no atrasar tus
 *   toques, y los pasos de esos mensajes se caminan igual (`extraMoves`), no se pierden.
 */
export function takeInputs(slot: InputSlot): TakenInputs {
  const intents: Intent[] = [];
  const extraMoves: Vec2[] = [];
  // Los que llegan tarde ya se caminaron a cuenta: solo sus toques.
  while (slot.credit > 0 && slot.pending.length > 0) {
    const late = slot.pending.shift();
    if (!late) break;
    intents.push(...late.intents);
    slot.acked = Math.max(slot.acked, late.seq);
    slot.credit--;
  }
  const first = slot.pending.shift();
  if (!first) {
    // Este paso se camina por el próximo mensaje, que todavía no llega.
    if (slot.acked > 0 && slot.credit < MAX_CREDIT) slot.credit++;
    return { intents, extraMoves };
  }
  intents.push(...first.intents);
  let seq = first.seq;
  let last = first;
  while (slot.pending.length > INPUT_BACKLOG) {
    const next = slot.pending.shift();
    if (!next) break;
    extraMoves.push(moveOf(last));
    intents.push(...next.intents);
    seq = next.seq;
    last = next;
  }
  slot.acked = Math.max(slot.acked, seq);
  return { intents, extraMoves };
}

/**
 * Camina los pasos de más de los mensajes juntados (ver `takeInputs`), igual que la predicción
 * del celular: con `walkTarget` del núcleo y solo si el mago puede moverse por su cuenta.
 */
export function walkAhead(
  state: MatchState,
  wizard: Wizard,
  moves: readonly Vec2[],
  roomRules: GameRules,
): void {
  if (wizard.hp <= 0 || wizard.fallen || wizard.leap || !canAct(wizard)) return;
  const rules = liveRules(state, roomRules);
  for (const move of moves) {
    const input = vec2.clampLength(move, 1);
    if (vec2.length(input) === 0) continue;
    wizard.pos = walkTarget(state, wizard, input, rules);
    if (!wizard.channel) wizard.facing = vec2.normalize(input, wizard.facing);
  }
}

/** Hacia dónde caminó el celular en ese mensaje (el último `move`; sin él, quieto). */
function moveOf(input: PendingInput): Vec2 {
  for (let i = input.intents.length - 1; i >= 0; i--) {
    const intent = input.intents[i];
    if (intent?.kind === 'move') return { x: intent.x, z: intent.z };
  }
  return { x: 0, z: 0 };
}

/** Jugando, si un jugador conectado no manda nada en este tiempo, la IA lo cubre (2 s). */
export const SILENT_TICKS = TICK_RATE * 2;
/**
 * En la sala de espera, quien se corta (por ejemplo, al irse a WhatsApp a mandar el enlace)
 * conserva su lugar este rato. Antes se lo borraba en el acto y volvía como otro jugador.
 */
export const LOBBY_GRACE_TICKS = TICK_RATE * 60;
/**
 * En la sala de espera, si de quien manda no llega nada en este tiempo (ni el ping de cada 2 s:
 * se le colgó la señal o está en WhatsApp), manda el siguiente. Cuando vuelve, recupera el mando.
 * Antes, si quien creó la sala quedaba colgado, nadie más podía empezar.
 */
export const HOST_SILENT_TICKS = TICK_RATE * 20;
/**
 * Partida rápida: la sala pública empieza sola este rato después de que entra el primero (o
 * apenas se llena) y la IA ocupa los puestos libres.
 */
export const QUICK_START_TICKS = TICK_RATE * 10;
/** A qué modo crece la sala si llega alguien y no hay puesto. */
const GROWS_TO: readonly (readonly [GameMode, GameMode])[] = [
  [{ kind: 'duel' }, { kind: 'teams', size: 2 }],
  [
    { kind: 'teams', size: 2 },
    { kind: 'teams', size: 3 },
  ],
  [
    { kind: 'ffa', players: 3 },
    { kind: 'ffa', players: 4 },
  ],
  [
    { kind: 'ffa', players: 4 },
    { kind: 'ffa', players: 5 },
  ],
  [
    { kind: 'ffa', players: 5 },
    { kind: 'ffa', players: 6 },
  ],
];
const NAME_MAX = 14;

/** Lo que manda un celular al entrar. */
export interface JoinRequest {
  readonly name: string;
  readonly look?: PlayerLook | undefined;
  readonly affinity?: ElementId | null | undefined;
  readonly token?: string | undefined;
  /** Entra por Partida rápida: si la sala está vacía, queda pública (ver `makeQuick`). */
  readonly quick?: boolean | undefined;
}

interface Slot {
  readonly id: number;
  readonly token: string;
  /** Puesto que ocupa la IA porque nadie lo tomó al empezar. */
  readonly bot: boolean;
  /** Orden de llegada, para repartir los puestos de nuevo si cambia el modo. */
  readonly arrival: number;
  name: string;
  look: PlayerLook;
  affinity: ElementId | null;
  connected: boolean;
  /** Salió de la app (pestaña oculta) o se quedó sin señal: la IA juega por él. */
  away: boolean;
  /** Paso en que llegó su último mensaje de toques. */
  heardAt: number;
  /** Paso en que llegó su último mensaje de cualquier tipo (también el ping). */
  aliveAt: number;
  /** Mensajes de toques que esperan su paso: se juega uno por paso (ver `takeInputs`). */
  pending: PendingInput[];
  /** El número del último mensaje de toques recibido y el del último ya jugado. */
  received: number;
  acked: number;
  /** Pasos caminados a cuenta de toques que no llegaron a tiempo (ver `takeInputs`). */
  credit: number;
  glyphs: Glyph[];
  options: Glyph[];
  chosen: boolean;
  rematch: boolean;
  /** Paso en que se cortó (para soltar su lugar en la sala de espera). */
  leftAt: number;
  /** Terminó la pantalla de carga de la partida que empieza (ver `loaded`). */
  loaded: boolean;
}

type Stage =
  | { kind: 'lobby' }
  /** La partida ya está armada y la Sala espera a que todos terminen de cargar. */
  | { kind: 'loading'; ticksLeft: number }
  | { kind: 'playing' }
  | { kind: 'intermission'; roundWinner: number; ticksLeft: number }
  | { kind: 'choosing'; ticksLeft: number }
  | { kind: 'finished' };

/**
 * La partida de una Sala, de 2 a 6 magos: duelo, equipos o todos contra todos. La Sala la corre
 * y es la única verdad. Es pura: no sabe de sockets ni de relojes; quien la usa le pasa las
 * intenciones y la hace avanzar paso a paso. En la sala de espera, quien la creó elige el modo, el
 * tiempo por ronda, cuántas rondas y si hay Glifos y Presagio, a la vista de todos; empieza cuando
 * quiere y la IA ocupa los puestos libres. Si alguien se desconecta, la IA juega por él.
 */
export class DuelHost {
  settings: RoomSettings = DEFAULT_ROOM_SETTINGS;
  rules: GameRules = rulesForRoom(DEFAULT_ROOM_SETTINGS);
  private arrivals = 0;
  private readonly moved = new Map<number, number>();
  /** El puesto de quien manda en la sala de espera (el primero que entró y sigue). */
  hostId = 0;
  /** Por qué no pudo entrar el último que lo intentó. */
  joinError = '';
  private readonly slots = new Map<number, Slot>();
  private readonly rng: SeededRng;
  private stage: Stage = { kind: 'lobby' };
  private series: SeriesState = createSeries(2);
  /** Lo que hizo cada mago en la serie en curso: sale en el resumen del final. */
  private stats: MatchStats = [];
  /** El registro de cada ronda de la serie en curso y quiénes jugaron alguna vez en persona. */
  private logRounds: MatchLogRound[] = [];
  private readonly humans = new Set<number>();
  /** Recibe el registro de la serie al terminar (ver docs/partidas.md). */
  onMatchLog: ((log: MatchLog) => void) | null = null;
  /** La mejor jugada de cada ronda y de la partida: la Sala la elige y la manda a todos. */
  private highlights: HighlightTracker = createHighlightTracker(HIGHLIGHT_RULES);
  private roundHighlight: Highlight | null = null;
  private omen: Omen = OMENS[0] as Omen;
  private bots = new Map<number, BotController>();
  /** Lo que tardó la IA en decidir en el último paso (ms), para el informe de la Sala. */
  botMs = 0;
  /** Dónde vio cada jugador por última vez a cada rival (para los que ahora no ve). */
  private readonly lastSeen = new Map<string, Vec2>();
  private seed: number;
  /** Pasos desde que se creó la Sala, para saber hace cuánto habló cada jugador. */
  private clock = 0;
  state: MatchState | null = null;
  /** Se pone en true cuando empieza una partida; quien lo usa avisa y lo vuelve a false. */
  startedNew = false;
  /** Sala pública de Partida rápida: ajustes fijos y empieza sola. */
  quick = false;
  /** Lo más que se espera la carga de todos al empezar (0: se juega al tiro, en las pruebas). */
  loadingTicks = LOADING_TICKS;
  /** Paso en que la Partida rápida empieza sola (0: nadie la está esperando). */
  private quickStartAt = 0;

  constructor(
    seed: number,
    private readonly makeToken: () => string,
  ) {
    this.seed = seed >>> 0;
    this.rng = new SeededRng(this.seed ^ 0x2545f491);
  }

  /** Entra un jugador, o vuelve uno que se había ido (con su token). Null si la Sala está llena. */
  join(request: JoinRequest): { playerId: number; token: string } | null {
    if (request.quick) this.makeQuick();
    if (this.quick && this.stage.kind === 'lobby' && this.connectedCount === 0) {
      // Una Partida rápida que quedó vacía (la Sala no corre su reloj sin nadie) parte de cero.
      this.slots.clear();
      this.hostId = 0;
      this.quickStartAt = 0;
    }
    const name = cleanName(request.name);
    // Vuelve con su pase. Sin pase (otro navegador, por ejemplo el de WhatsApp en vez de
    // Chrome), se le devuelve el lugar de un jugador desconectado con su mismo nombre.
    const back =
      (request.token
        ? [...this.slots.values()].find((s) => s.token === request.token)
        : undefined) ??
      // El nombre por defecto ("Hechicero") lo pueden tener varios: no sirve para reconocer a nadie.
      (name && !name.startsWith('Hechicero')
        ? [...this.slots.values()].find(
            // Desconectado, o callado (su socket viejo puede seguir colgado sin cerrarse).
            // En la sala de espera nadie manda toques: ahí solo cuenta estar desconectado.
            (s) =>
              !s.bot &&
              s.name === name &&
              (!s.connected || (this.stage.kind !== 'lobby' && this.isAway(s))),
          )
        : undefined);
    if (back && !back.bot) {
      back.connected = true;
      back.away = false;
      back.heardAt = this.clock;
      back.aliveAt = this.clock;
      back.pending = [];
      back.received = 0;
      back.acked = 0;
      back.credit = 0;
      if (name) back.name = name;
      return { playerId: back.id, token: back.token };
    }
    if (this.stage.kind !== 'lobby') {
      // Llegó tarde: toma el lugar de un mago de la IA, si queda alguno.
      const seat = this.takeBotSeat(name, request);
      if (seat) return seat;
      this.joinError = 'La partida ya empezó y no quedan lugares';
      return null;
    }
    let id = this.seatOrder().find((n) => !this.slots.has(n));
    if (id === undefined) id = this.makeRoom();
    if (id === undefined) {
      this.joinError = 'La sala está llena';
      return null;
    }
    const slot: Slot = {
      id,
      bot: false,
      arrival: ++this.arrivals,
      token: this.makeToken(),
      name: name || `Hechicero ${id}`,
      look: cleanLook(request.look),
      affinity: request.affinity && isElementId(request.affinity) ? request.affinity : null,
      connected: true,
      away: false,
      heardAt: this.clock,
      aliveAt: this.clock,
      pending: [],
      received: 0,
      credit: 0,
      acked: 0,
      glyphs: [],
      options: [],
      chosen: false,
      rematch: false,
      leftAt: 0,
      loaded: false,
    };
    this.slots.set(id, slot);
    // Si quien mandaba se cortó y no queda nadie más, manda el que llega.
    if (this.hostId === 0 || !this.slots.get(this.hostId)?.connected) this.hostId = id;
    if (this.quick) {
      // El primero echa a andar la cuenta; si se llena, se empieza en el próximo paso.
      if (this.quickStartAt === 0) this.quickStartAt = this.clock + QUICK_START_TICKS;
      if (this.slots.size >= playerCount(this.settings.mode)) this.quickStartAt = this.clock + 1;
    }
    return { playerId: id, token: slot.token };
  }

  /**
   * Un amigo que abre el enlace con la partida en marcha (o terminada, esperando la revancha)
   * toma el lugar de un mago de la IA: sigue con su vida, sus Glifos y su equipo. Antes veía
   * "La partida ya empezó" y no podía entrar ni para la revancha.
   */
  private takeBotSeat(
    name: string,
    request: JoinRequest,
  ): { playerId: number; token: string } | null {
    const bot = this.seatOrder()
      .map((id) => this.slots.get(id))
      .find((s) => s?.bot);
    if (!bot) return null;
    const slot: Slot = {
      ...bot,
      bot: false,
      token: this.makeToken(),
      name: name || bot.name,
      look: cleanLook(request.look),
      // La afinidad ya está puesta en el mago de esta ronda: la suya entra desde la próxima.
      affinity: request.affinity && isElementId(request.affinity) ? request.affinity : bot.affinity,
      connected: true,
      away: false,
      heardAt: this.clock,
      aliveAt: this.clock,
      pending: [],
      received: 0,
      credit: 0,
      acked: 0,
      rematch: false,
      leftAt: 0,
      loaded: false,
    };
    this.slots.set(slot.id, slot);
    return { playerId: slot.id, token: slot.token };
  }

  /**
   * Llegó alguien y el modo elegido ya no tiene puestos: la sala crece al modo siguiente
   * (1 vs 1 → 2 vs 2 → 3 vs 3; todos contra todos de 3 → 4 → 5 → 6). Antes el tercer amigo que abría el
   * enlace veía "La sala está llena" si quien creó la sala no había cambiado el modo antes.
   * Ya en el máximo, se libera el lugar de quien lleva más rato cortado. Devuelve el puesto libre.
   */
  private makeRoom(): number | undefined {
    // La Partida rápida no crece: siempre es de 4.
    const bigger = this.quick
      ? undefined
      : GROWS_TO.find(([from]) => sameMode(from, this.settings.mode))?.[1];
    if (bigger) {
      this.settings = { ...this.settings, mode: bigger };
      this.rules = rulesForRoom(this.settings);
      for (const [from, to] of this.reseat()) this.moved.set(from, to);
    } else {
      const ghost = [...this.slots.values()]
        .filter((s) => !s.connected)
        .sort((a, b) => a.leftAt - b.leftAt)[0];
      if (ghost) this.slots.delete(ghost.id);
    }
    return this.seatOrder().find((n) => !this.slots.has(n));
  }

  /** Los puestos que cambiaron de número al crecer la sala (para avisarles); se vacía al leerlo. */
  takeMoved(): Map<number, number> {
    const moved = new Map(this.moved);
    this.moved.clear();
    return moved;
  }

  /** El pase de un puesto (para avisarle si cambió de número). */
  tokenOf(id: number): string | undefined {
    return this.slots.get(id)?.token;
  }

  get gameMode(): GameMode {
    return this.settings.mode;
  }

  /**
   * Quien manda cambia los ajustes en la sala de espera. Un modo con menos puestos que la gente
   * que ya está no se acepta. Si cambia el modo, los puestos se reparten de nuevo por orden de
   * llegada: devuelve los que cambiaron de número (puesto viejo → nuevo) para avisarles.
   */
  configure(playerId: number, raw: unknown): Map<number, number> | null {
    if (this.stage.kind !== 'lobby' || playerId !== this.hostId || this.quick) return null;
    const next = cleanRoomSettings(raw);
    if (playerCount(next.mode) < this.slots.size) return null;
    const modeChanged = !sameMode(next.mode, this.settings.mode);
    this.settings = next;
    this.rules = rulesForRoom(next);
    return modeChanged ? this.reseat() : new Map();
  }

  /** Reparte los puestos del modo actual por orden de llegada. */
  private reseat(): Map<number, number> {
    const people = [...this.slots.values()].sort((a, b) => a.arrival - b.arrival);
    const order = this.seatOrder();
    const moved = new Map<number, number>();
    this.slots.clear();
    people.forEach((slot, index) => {
      const id = order[index] ?? slot.id;
      if (id !== slot.id) moved.set(slot.id, id);
      this.slots.set(id, { ...slot, id });
    });
    this.hostId = moved.get(this.hostId) ?? this.hostId;
    return moved;
  }

  /**
   * La sala pasa a ser una Partida rápida: pública, con los ajustes fijos de `QUICK_ROOM_SETTINGS`
   * (todos contra todos de 4, IA Adepta) y sin que nadie los cambie. Solo una sala vacía que
   * no ha empezado: una sala de amigos no se vuelve pública porque alguien entre así.
   */
  makeQuick(): void {
    if (this.quick || this.stage.kind !== 'lobby' || this.slots.size > 0) return;
    this.quick = true;
    this.settings = QUICK_ROOM_SETTINGS;
    this.rules = rulesForRoom(this.settings);
  }

  /** Cuánto falta para que la Partida rápida empiece sola (ms), o null si no hay cuenta. */
  get quickStartsIn(): number | null {
    if (!this.quick || this.stage.kind !== 'lobby' || this.quickStartAt === 0) return null;
    return Math.max(0, this.quickStartAt - this.clock) * TICK_MS;
  }

  /**
   * Si a esta Partida rápida le cabe alguien que llega: `lobby` si espera y tiene puestos;
   * `late` si va en la primera ronda y queda un mago de la IA que tomar; null si no.
   */
  get quickOpening(): 'lobby' | 'late' | null {
    if (!this.quick) return null;
    if (this.stage.kind === 'lobby') {
      return this.slots.size < playerCount(this.settings.mode) ? 'lobby' : null;
    }
    const firstRound = this.series.roundsPlayed === 0 && this.stage.kind === 'playing';
    const bots = [...this.slots.values()].some((s) => s.bot);
    return firstRound && bots ? 'late' : null;
  }

  /** Quien manda empieza sin esperar: la IA ocupa los puestos libres. */
  begin(playerId: number): boolean {
    if (this.stage.kind !== 'lobby' || playerId !== this.hostId) return false;
    this.fillAndStart();
    return true;
  }

  /** La IA ocupa los puestos libres y empieza la partida. */
  private fillAndStart(): void {
    this.quickStartAt = 0;
    const names = WIZARD_NAMES.filter((n) => ![...this.slots.values()].some((s) => s.name === n));
    for (const id of this.seatOrder()) {
      if (this.slots.has(id)) continue;
      const [name] = names.splice(this.rng.int(0, Math.max(0, names.length - 1)), 1);
      this.slots.set(id, {
        id,
        bot: true,
        arrival: ++this.arrivals,
        token: this.makeToken(),
        name: name ?? `Hechicero ${id}`,
        look: randomLook(this.rng),
        affinity: ELEMENT_IDS[this.rng.int(0, ELEMENT_IDS.length - 1)] ?? null,
        connected: false,
        away: false,
        heardAt: this.clock,
        aliveAt: this.clock,
        pending: [],
        received: 0,
        credit: 0,
        acked: 0,
        glyphs: [],
        options: [],
        chosen: false,
        rematch: false,
        leftAt: 0,
        loaded: false,
      });
    }
    this.startSeries();
  }

  /**
   * En qué orden se ocupan los puestos: en equipos se alterna (1, 4, 2, 5…) para repartir a los
   * amigos entre los dos bandos; en duelo y todos contra todos, en orden.
   */
  private seatOrder(): number[] {
    const mode = this.settings.mode;
    const total = playerCount(mode);
    if (mode.kind !== 'teams') return Array.from({ length: total }, (_, i) => i + 1);
    const size = mode.size;
    return Array.from({ length: size }, (_, i) => [i + 1, i + 1 + size]).flat();
  }

  /** El equipo de un puesto, como lo arma el núcleo. */
  private teamOf(id: number): number {
    const mode = this.settings.mode;
    if (mode.kind === 'teams') return id <= mode.size ? 0 : 1;
    return id - 1;
  }

  /** Se cortó la conexión de un jugador: en la sala de espera deja su lugar; jugando, lo toma la IA. */
  leave(playerId: number): void {
    const slot = this.slots.get(playerId);
    if (!slot) return;
    slot.connected = false;
    slot.pending = [];
    slot.leftAt = this.clock;
    if (this.stage.kind === 'lobby' && this.hostId === playerId) {
      // Manda el siguiente que sigue conectado; si no hay nadie, el lugar espera a quien vuelva.
      const next = [...this.slots.values()]
        .filter((s) => s.connected)
        .sort((a, b) => a.id - b.id)[0];
      if (next) this.hostId = next.id;
    }
  }

  /** Cuántos jugadores siguen conectados. */
  get connectedCount(): number {
    return [...this.slots.values()].filter((s) => s.connected).length;
  }

  get players(): PlayerInfo[] {
    return [...this.slots.values()]
      .sort((a, b) => a.id - b.id)
      .map((s) => ({
        id: s.id,
        team: this.teamOf(s.id),
        name: s.name,
        bot: s.bot,
        look: s.look,
        affinity: s.affinity,
        connected: s.connected,
        away: s.connected && this.isAway(s),
      }));
  }

  get omenId(): string {
    return this.omen.id;
  }

  get inLobby(): boolean {
    return this.stage.kind === 'lobby';
  }

  /** Salió de la app o volvió. Devuelve si cambió (para avisar a los demás). */
  setAway(playerId: number, away: boolean): boolean {
    const slot = this.slots.get(playerId);
    if (!slot?.connected || slot.away === away) return false;
    slot.away = away;
    slot.pending = [];
    slot.heardAt = this.clock;
    return true;
  }

  /** Si la IA juega por él aunque siga conectado: fuera de la app o callado hace rato. */
  isAway(slot: { away: boolean; heardAt: number }): boolean {
    return slot.away || (this.stage.kind === 'playing' && this.clock - slot.heardAt > SILENT_TICKS);
  }

  /** Quién está fuera ahora, para avisar cuando cambia. */
  get awayKey(): string {
    return [...this.slots.values()].map((s) => (s.connected && this.isAway(s) ? 1 : 0)).join('');
  }

  /** Si a este jugador hay que mandarle el estado (no, mientras está fuera de la app). */
  wantsState(playerId: number): boolean {
    const slot = this.slots.get(playerId);
    return !slot?.away;
  }

  /** Llegó algo de este jugador (cualquier mensaje): su conexión está viva. */
  heard(playerId: number): void {
    const slot = this.slots.get(playerId);
    if (slot) slot.aliveAt = this.clock;
  }

  /** Lo que tocó un jugador desde el último paso; `seq` numera sus mensajes. */
  intents(playerId: number, intents: readonly Intent[], seq = 0): void {
    const slot = this.slots.get(playerId);
    if (!slot?.connected) return;
    slot.heardAt = this.clock;
    if (Number.isFinite(seq) && seq > slot.received) slot.received = seq;
    if (this.stage.kind !== 'playing') {
      slot.acked = slot.received;
      slot.credit = 0;
      return;
    }
    // Lo muy atrasado se descarta (quedan los últimos): así no se juega un rato del pasado.
    if (slot.pending.length >= MAX_PENDING) slot.pending.shift();
    slot.pending.push({ seq: Number.isFinite(seq) ? seq : 0, intents: intents.filter(isIntent) });
  }

  /** El jugador eligió su Glifo entre los que le ofrecieron. */
  chooseGlyph(playerId: number, glyphId: string): void {
    const slot = this.slots.get(playerId);
    if (!slot || this.stage.kind !== 'choosing' || slot.chosen) return;
    const pick = slot.options.find((g) => g.id === glyphId);
    if (!pick) return;
    slot.glyphs.push(pick);
    slot.chosen = true;
    this.maybeNextRound();
  }

  /**
   * Pide la revancha; cuando la piden todos los que están (o el otro ya no está), empieza otra
   * partida. Quien está fuera de la app no la frena: antes, un amigo con el juego en segundo
   * plano dejaba a todos esperando la revancha.
   */
  rematch(playerId: number): void {
    const slot = this.slots.get(playerId);
    if (!slot || this.stage.kind !== 'finished') return;
    slot.rematch = true;
    this.maybeRematch();
  }

  private maybeRematch(): void {
    const humans = [...this.slots.values()].filter((s) => !s.bot);
    if (!humans.some((s) => s.rematch)) return;
    if (humans.every((s) => s.rematch || !s.connected || s.away)) this.startSeries();
  }

  /** Avanza un paso. */
  tick(): void {
    this.clock++;
    // Fuera de juego el estado queda quieto: sus eventos son los del último paso y ya se
    // mandaron. Se vacían para no reenviarlos con cada estado de las pausas.
    if (this.stage.kind !== 'playing' && this.state && this.state.events.length > 0) {
      this.state.events = [];
    }
    switch (this.stage.kind) {
      case 'lobby':
        this.releaseLobbySeats();
        this.refreshHost();
        this.maybeQuickStart();
        return;
      case 'loading':
        if (--this.stage.ticksLeft <= 0 || this.everyoneLoaded()) this.beginPlaying();
        return;
      case 'finished':
        // Si quien faltaba se fue o salió de la app, los que pidieron la revancha no esperan más.
        this.maybeRematch();
        return;
      case 'intermission':
        if (--this.stage.ticksLeft <= 0) this.offerGlyphs(this.stage.roundWinner);
        return;
      case 'choosing':
        // Quien no está o no alcanzó a elegir, recibe uno al azar.
        if (--this.stage.ticksLeft <= 0) {
          for (const slot of this.slots.values()) if (!slot.chosen) this.autoPick(slot);
          this.maybeNextRound();
        } else {
          for (const slot of this.slots.values())
            if (!slot.connected && !slot.chosen) this.autoPick(slot);
          this.maybeNextRound();
        }
        return;
      case 'playing':
        this.stepRound();
        return;
    }
  }

  /** En la sala de espera, el lugar de quien lleva más de un minuto cortado queda libre. */
  /** La Partida rápida empieza sola al cumplirse la cuenta, si queda alguien esperando. */
  private maybeQuickStart(): void {
    if (this.quickStartAt === 0 || this.clock < this.quickStartAt) return;
    if (this.connectedCount > 0) {
      this.fillAndStart();
    } else {
      // Se fueron todos: la cuenta parte de nuevo con el próximo que llegue.
      this.quickStartAt = 0;
    }
  }

  private releaseLobbySeats(): void {
    // En la Partida rápida nadie espera a un desconocido que se fue: su lugar se libera al tiro.
    const grace = this.quick ? 0 : LOBBY_GRACE_TICKS;
    for (const slot of [...this.slots.values()]) {
      if (slot.connected || this.clock - slot.leftAt < grace) continue;
      this.slots.delete(slot.id);
      if (this.hostId === slot.id) {
        this.hostId = [...this.slots.keys()].sort((a, b) => a - b)[0] ?? 0;
      }
    }
  }

  /**
   * Manda quien llegó primero entre los que siguen respondiendo: si quien creó la sala se cuelga,
   * manda el siguiente, y cuando vuelve recupera el mando.
   */
  private refreshHost(): void {
    const reachable = [...this.slots.values()]
      .filter((s) => !s.bot && s.connected && this.clock - s.aliveAt <= HOST_SILENT_TICKS)
      .sort((a, b) => a.arrival - b.arrival)[0];
    if (reachable) this.hostId = reachable.id;
  }

  /** La etapa vista por un jugador: sus opciones de Glifo son solo suyas. */
  stageFor(playerId: number): NetStage {
    const slot = this.slots.get(playerId);
    switch (this.stage.kind) {
      case 'lobby':
        return { kind: 'lobby' };
      case 'loading':
        return { kind: 'loading' };
      case 'playing':
        return { kind: 'playing' };
      case 'intermission':
        return {
          kind: 'intermission',
          roundWinner: this.stage.roundWinner,
          ticksLeft: this.stage.ticksLeft,
          highlight: this.roundHighlight,
        };
      case 'choosing':
        return {
          kind: 'choosing',
          options: slot?.options.map((g) => g.id) ?? [],
          chosen: slot?.chosen ?? true,
          ticksLeft: this.stage.ticksLeft,
        };
      case 'finished':
        return {
          kind: 'finished',
          rematch: [...this.slots.values()].filter((s) => s.rematch).map((s) => s.id),
          seriesId: this.seed,
          stats: this.stats,
          highlight: this.highlights.matchBest,
        };
    }
  }

  /** El último mensaje de toques de este jugador que ya entró a la simulación. */
  ackOf(playerId: number): number {
    return this.slots.get(playerId)?.acked ?? 0;
  }

  /** Pasos que la Sala caminó por este jugador a cuenta de toques que no llegan (ver `takeInputs`). */
  creditOf(playerId: number): number {
    return this.slots.get(playerId)?.credit ?? 0;
  }

  /**
   * El paso tal como lo ve un jugador, a partir de una copia del estado que nadie más modifica.
   * Los rivales que no ve (escondidos o por su Ceguera) llegan quietos donde los vio por última
   * vez, sin tejido ni canalización, y sin los avisos que delatarían lo que hacen.
   */
  frameFor(playerId: number, snapshot: MatchState): StateFrame {
    const viewer = snapshot.wizards.find((w) => w.id === playerId);
    const hidden: number[] = [];
    let wizards: readonly Wizard[] = snapshot.wizards;
    if (viewer) {
      wizards = snapshot.wizards.map((enemy) => {
        if (enemy.team === viewer.team) return enemy;
        const key = `${playerId}:${enemy.id}`;
        const unseen =
          veiledFromTeam(snapshot, viewer.team, enemy.id, this.rules) ||
          blindedFrom(viewer, enemy, this.rules);
        if (!unseen) {
          this.lastSeen.set(key, enemy.pos);
          return enemy;
        }
        hidden.push(enemy.id);
        return { ...enemy, pos: this.lastSeen.get(key) ?? enemy.pos, weave: [], channel: null };
      });
    }
    const state: MatchState =
      hidden.length === 0
        ? snapshot
        : {
            ...snapshot,
            wizards: wizards as Wizard[],
            events: snapshot.events.filter((e) => !revealsHidden(e, hidden)),
          };
    const series = this.seriesInfo();
    return {
      ack: this.ackOf(playerId),
      ...(this.creditOf(playerId) > 0 ? { credit: this.creditOf(playerId) } : {}),
      state,
      stage: structuredClone(this.stageFor(playerId)),
      wins: [...series.wins],
      roundsPlayed: series.roundsPlayed,
      seriesWinner: series.seriesWinner,
      glyphs: series.glyphs,
      hidden,
      best: this.highlights.matchBest,
    };
  }

  /** Lo de la serie que va en cada estado. */
  seriesInfo(): {
    wins: readonly number[];
    roundsPlayed: number;
    seriesWinner: number | null;
    glyphs: Record<number, string[]>;
  } {
    const glyphs: Record<number, string[]> = {};
    for (const slot of this.slots.values()) glyphs[slot.id] = slot.glyphs.map((g) => g.id);
    return {
      wins: this.series.wins,
      roundsPlayed: this.series.roundsPlayed,
      seriesWinner: this.series.winnerTeam,
      glyphs,
    };
  }

  private startSeries(): void {
    this.seed = (this.seed + 0x9e3779b9) >>> 0;
    this.series = createSeries(teamCount(this.settings.mode));
    this.omen = this.settings.omen
      ? (OMENS[this.rng.int(0, OMENS.length - 1)] ?? (OMENS[0] as Omen))
      : NO_OMEN;
    for (const slot of this.slots.values()) {
      slot.glyphs = [];
      slot.options = [];
      slot.chosen = false;
      slot.rematch = false;
      slot.pending = [];
      slot.loaded = false;
    }
    this.logRounds = [];
    this.humans.clear();
    this.state = this.startRound();
    this.stats = createMatchStats(this.state.wizards.map((w) => w.id));
    this.highlights = createHighlightTracker(HIGHLIGHT_RULES);
    this.roundHighlight = null;
    // Antes de jugar, cada celular termina su pantalla de carga: así nadie parte con tirones ni
    // con los demás ya corriendo (como sincronizar a los jugadores antes de partir).
    this.stage = { kind: 'loading', ticksLeft: this.loadingTicks };
    if (this.loadingTicks <= 0) this.beginPlaying();
    this.startedNew = true;
  }

  /**
   * Un celular terminó su pantalla de carga. Cuando terminan todos los que están (quien se cortó
   * o salió de la app no frena a los demás), empieza la partida.
   */
  loaded(playerId: number): void {
    const slot = this.slots.get(playerId);
    if (!slot || this.stage.kind !== 'loading') return;
    slot.loaded = true;
    if (this.everyoneLoaded()) this.beginPlaying();
  }

  private everyoneLoaded(): boolean {
    return [...this.slots.values()].every((s) => s.bot || s.loaded || !s.connected || s.away);
  }

  private beginPlaying(): void {
    // La carga no cuenta como silencio: nadie manda toques detrás de la pantalla de carga.
    for (const slot of this.slots.values()) {
      slot.heardAt = this.clock;
      slot.pending = [];
    }
    this.stage = { kind: 'playing' };
  }

  private stepRound(): void {
    const state = this.state;
    if (!state) return;
    const intents = new Map<number, Intent[]>();
    this.botMs = 0;
    for (const wizard of state.wizards) {
      const slot = this.slots.get(wizard.id);
      if (slot?.connected && !this.isAway(slot)) {
        this.humans.add(wizard.id);
        const taken = takeInputs(slot);
        intents.set(wizard.id, taken.intents);
        if (taken.extraMoves.length > 0) walkAhead(state, wizard, taken.extraMoves, this.rules);
      } else {
        // Mientras la IA juega por él, lo que llegue no se guarda para después.
        if (slot) {
          slot.pending.length = 0;
          slot.acked = slot.received;
          slot.credit = 0;
        }
        const started = performance.now();
        intents.set(wizard.id, [...(this.bots.get(wizard.id)?.intentsFor(state, wizard) ?? [])]);
        this.botMs += performance.now() - started;
      }
    }
    stepMatch(state, intents, this.rules);
    recordMatchStats(this.stats, state);
    recordHighlights(this.highlights, state);
    const logRound = this.logRounds[this.logRounds.length - 1];
    if (logRound) recordLogRound(logRound, state);
    const roundWinner = state.winnerTeam;
    if (roundWinner !== null) {
      this.roundHighlight = finishHighlightRound(this.highlights);
      recordRound(this.series, roundWinner, this.rules.round);
      this.stage =
        this.series.winnerTeam === null
          ? { kind: 'intermission', roundWinner, ticksLeft: INTERMISSION_TICKS }
          : { kind: 'finished' };
      if (this.series.winnerTeam !== null) this.sendMatchLog(state, this.series.winnerTeam);
    }
  }

  private offerGlyphs(roundWinner: number): void {
    if (!this.settings.glyphs) {
      // Sala sin Glifos: de la pausa se pasa directo a la ronda siguiente.
      this.state = this.startRound();
      this.stage = { kind: 'playing' };
      return;
    }
    for (const slot of this.slots.values()) {
      const lost = roundWinner !== this.teamOf(slot.id);
      slot.options = this.glyphOptions(slot, GLYPH_OPTIONS + (lost ? 1 : 0));
      slot.chosen = slot.options.length === 0;
    }
    this.stage = { kind: 'choosing', ticksLeft: CHOOSE_TICKS };
    this.maybeNextRound();
  }

  private autoPick(slot: Slot): void {
    const pick = slot.options[this.rng.int(0, slot.options.length - 1)];
    if (pick) slot.glyphs.push(pick);
    slot.chosen = true;
  }

  private maybeNextRound(): void {
    if (this.stage.kind !== 'choosing') return;
    if (![...this.slots.values()].every((s) => s.chosen)) return;
    this.state = this.startRound();
    this.stage = { kind: 'playing' };
  }

  /** Glifos al azar que el mago todavía no tiene. */
  private glyphOptions(slot: Slot, count: number): Glyph[] {
    const owned = new Set(slot.glyphs.map((g) => g.id));
    const pool = GLYPHS.filter((g) => !owned.has(g.id));
    const options: Glyph[] = [];
    while (options.length < count && pool.length > 0) {
      const [pick] = pool.splice(this.rng.int(0, pool.length - 1), 1);
      if (pick) options.push(pick);
    }
    return options;
  }

  /** Arma el registro de la serie que terminó y se lo pasa a quien lo guarda. */
  private sendMatchLog(state: Readonly<MatchState>, winnerTeam: number): void {
    // Sin nadie en persona no hay nada que aprender de la gente.
    if (!this.onMatchLog || this.humans.size === 0) return;
    this.onMatchLog({
      format: 1,
      source: 'red',
      mode: modeKey(this.settings.mode),
      botLevel: this.settings.botLevel,
      wizards: state.wizards.map((w) => ({ id: w.id, team: w.team, human: this.humans.has(w.id) })),
      rounds: this.logRounds,
      winnerTeam,
      version: `protocolo ${PROTOCOL_VERSION}`,
    });
  }

  private startRound(): MatchState {
    this.lastSeen.clear();
    // Entre rondas nadie manda toques: se cuenta desde ahora. Si no, al empezar cada ronda todos
    // parecían callados y la IA los tomaba un instante (con aviso de "se fue" para todos).
    for (const slot of this.slots.values()) slot.heardAt = this.clock;
    const roundSeed = (this.seed + this.series.roundsPlayed * 0x9e3779b1) >>> 0;
    const deathRule = this.settings.lives ? 'lives' : 'out';
    // Cada ronda se parte desde otro punto del borde (girada entera, sigue siendo pareja).
    const setup = modeSetup(this.settings.mode, roundSeed, deathRule, this.rules, {
      matchSeed: this.seed,
      index: this.series.roundsPlayed,
    });
    const wizards = setup.wizards.map((w, index) => {
      const slot = this.slots.get(index + 1);
      const affinity = slot?.affinity ?? null;
      const patches = (slot?.glyphs ?? []).map((g) => g.mods);
      if (affinity) {
        patches.push(
          affinityPatch(
            affinity,
            AFFINITY_RULES.ownFatigueMultiplier,
            AFFINITY_RULES.opposingFatigueMultiplier,
          ),
        );
      }
      return { ...w, affinity, mods: combineMods(this.omen.mods, ...patches) };
    });
    const state = createMatch({ ...setup, wizards }, this.rules);
    this.logRounds.push(createLogRound());
    this.bots = new Map(
      state.wizards.map((w) => [
        w.id,
        new BotController(
          (roundSeed ^ Math.imul(w.id, 0x5bd1e995)) >>> 0,
          this.rules,
          BOT_PROFILES[this.settings.botLevel],
        ),
      ]),
    );
    return state;
  }
}

function cleanName(raw: unknown): string {
  return typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim().slice(0, NAME_MAX) : '';
}

const finite = (n: unknown): boolean => typeof n === 'number' && Number.isFinite(n);

/** Una intención bien formada; lo demás se ignora (nadie manda basura al núcleo). */
function isIntent(value: unknown): value is Intent {
  if (!value || typeof value !== 'object' || !('kind' in value)) return false;
  const v = value as Record<string, unknown>;
  switch (v.kind) {
    case 'move':
      return finite(v.x) && finite(v.z) && Math.hypot(v.x as number, v.z as number) <= 1.5;
    case 'weave':
      return typeof v.element === 'string' && isElementId(v.element);
    case 'cancelWeave':
      return true;
    case 'cast':
      return finite(v.dirX) && finite(v.dirZ) && (v.reach === undefined || finite(v.reach));
    case 'lockTarget':
      return v.targetId === null || finite(v.targetId);
    default:
      return false;
  }
}

/** Avisos que dicen dónde está o qué hace un rival escondido. */
function revealsHidden(event: GameEvent, hidden: readonly number[]): boolean {
  switch (event.type) {
    case 'cast':
    case 'release':
    case 'blink':
    case 'fizzle':
    case 'vine':
      return hidden.includes(event.wizardId);
    default:
      return false;
  }
}
