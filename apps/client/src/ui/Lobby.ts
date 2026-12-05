import { playerCount } from '@crisol/core';
import {
  isValidRoomCode,
  type PlayerInfo,
  ROOM_CODE_LENGTH,
  type RoomSettings,
} from '@crisol/protocol';
import { Dropdown } from './Dropdown';
import { el, query } from './dom';
import { replayEntrance } from './entrance';
import { LOBBY_HTML, playerItem } from './lobbyMarkup';
import { modeLabel, SETTING_ROWS, type SettingRow } from './lobbySettings';
import { applyTitleArt, setTitle } from './titleArt';
import { playTitleEntrance } from './titleEntrance';

/**
 * Jugar con amigos: creas una sala y los invitas por WhatsApp, o entras con su código. En la sala
 * de espera todos ven el código, quiénes están y los ajustes (modo, tiempo por ronda, rondas,
 * Glifos y Presagio). Solo quien la creó los cambia y decide cuándo empezar: la IA ocupa los
 * puestos libres.
 */
export class Lobby {
  private readonly root: HTMLElement;
  private readonly choose: HTMLElement;
  private readonly waiting: HTMLElement;
  private readonly codeLabel: HTMLElement;
  private readonly status: HTMLElement;
  private readonly codeInput: HTMLInputElement;
  private readonly joinError: HTMLElement;
  private readonly share: HTMLAnchorElement;
  private readonly copy: HTMLButtonElement;
  private readonly copyText: HTMLElement;
  private readonly settingLines: {
    readonly line: HTMLElement;
    readonly row: SettingRow;
    readonly picker: Dropdown;
  }[] = [];
  private settings: RoomSettings | null = null;
  private readonly roster: HTMLElement;
  private readonly modeTitle: HTMLElement;
  private readonly beginButton: HTMLButtonElement;
  private readonly beginLabel: HTMLElement;
  private link = '';
  /** Partida rápida: sala pública, sin invitar ni ajustes, que empieza sola. */
  private quick = false;
  /** Cuándo empieza sola (`performance.now()`), o null si no corre la cuenta. */
  private startsAt: number | null = null;
  private countdown: ReturnType<typeof setInterval> | null = null;
  private modeName = 'Duelo 1 contra 1';
  /** Leer el Grimorio mientras esperas (se cierra solo al empezar la partida). */
  onGrimoire: (() => void) | null = null;

  constructor(
    parent: HTMLElement,
    private readonly onCreate: () => void,
    private readonly onJoin: (code: string) => void,
    private readonly onCancel: () => void,
    private readonly onBegin: () => void,
    private readonly onSettings: (settings: RoomSettings) => void,
  ) {
    this.root = el('div', 'lobby');
    this.root.hidden = true;
    this.root.innerHTML = LOBBY_HTML;
    applyTitleArt(this.root);
    parent.append(this.root);
    this.choose = query(this.root, '.lobby-choose');
    this.waiting = query(this.root, '.lobby-waiting');
    this.codeLabel = query(this.root, '.lobby-code');
    this.status = query(this.root, '.lobby-status');
    this.codeInput = query(this.root, '.lobby-code-input') as HTMLInputElement;
    this.joinError = query(this.root, '.lobby-error');
    this.share = query(this.root, '.lobby-share') as HTMLAnchorElement;
    this.copy = query(this.root, '.lobby-copy') as HTMLButtonElement;
    this.copyText = query(this.root, '.lobby-copy-text');
    this.roster = query(this.root, '.lobby-roster');
    this.modeTitle = query(this.root, '.lobby-mode');
    this.beginButton = query(this.root, '.lobby-begin') as HTMLButtonElement;
    this.beginLabel = query(this.beginButton, 'span');
    this.beginButton.addEventListener('click', () => {
      this.beginButton.disabled = true;
      this.onBegin();
    });
    const settingsBox = query(this.root, '.lobby-settings');
    for (const row of SETTING_ROWS) {
      const line = el('div', 'lobby-setting');
      line.append(el('span', 'lobby-setting-title', row.title));
      // La lista se abre en un cuadro propio sobre la columna de los ajustes, como en el menú.
      const picker = new Dropdown({
        title: row.title,
        host: this.root,
        options: row.options.map((option, index) => ({ id: String(index), label: option.label })),
        onPick: (id) => {
          const option = row.options[Number(id)];
          if (this.settings && option) this.onSettings(option.pick(this.settings));
        },
      });
      line.append(picker.root);
      settingsBox.append(line);
      this.settingLines.push({ line, row, picker });
    }

    query(this.root, '.lobby-create').addEventListener('click', () => this.onCreate());
    query(this.root, '.lobby-join-button').addEventListener('click', () => this.tryJoin());
    this.codeInput.addEventListener('input', () => {
      this.codeInput.value = this.codeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
      this.joinError.hidden = true;
    });
    this.codeInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') this.tryJoin();
      // Que las teclas del juego (1-5, espacio) no tejan mientras escribes.
      event.stopPropagation();
    });
    this.copy.addEventListener('click', () => {
      void navigator.clipboard?.writeText(this.link).then(
        () => {
          this.copyText.textContent = 'Copiado';
        },
        () => {
          this.copyText.textContent = this.link;
        },
      );
    });
    query(this.root, '.lobby-grimoire').addEventListener('click', () => this.onGrimoire?.());
    query(this.root, '.lobby-cancel').addEventListener('click', () => this.onCancel());
    query(this.root, '.lobby-leave').addEventListener('click', () => this.onCancel());
  }

  /** La pantalla para crear o unirse. `recentCode`, la última sala, queda escrita para volver. */
  showChoice(recentCode = ''): void {
    this.applyQuick(false);
    this.open(false);
    this.joinError.hidden = true;
    this.codeInput.value = recentCode;
  }

  /**
   * Ya estás en una sala: muestra el código y cómo invitar. En la Partida rápida (`quick`) no se
   * invita ni se eligen ajustes: se ve quién llegó y cuánto falta para empezar.
   */
  showRoom(code: string, quick = false): void {
    this.applyQuick(quick);
    this.startsAt = null;
    this.open(true);
    this.codeLabel.textContent = code;
    this.link = `${location.origin}${location.pathname}?sala=${code}`;
    this.updateShare();
    this.copyText.textContent = 'Copiar enlace';
    this.status.textContent = 'Conectando…';
    this.roster.replaceChildren();
    this.modeTitle.textContent = '';
    this.beginButton.hidden = true;
    this.beginButton.disabled = false;
  }

  /** Muestra la sala (al elegir o esperando); si venía de afuera, entra con su animación. */
  private open(waiting: boolean): void {
    const fresh = this.root.hidden || this.waiting.hidden === waiting;
    this.root.hidden = false;
    this.choose.hidden = waiting;
    this.waiting.hidden = !waiting;
    // Abajo a la izquierda: al elegir, Volver; en la sala, Salir y el Grimorio.
    query(this.root, '.lobby-cancel').hidden = waiting;
    query(this.root, '.lobby-leave').hidden = !waiting;
    query(this.root, '.lobby-grimoire').hidden = !waiting;
    if (fresh) {
      replayEntrance(this.root);
      playTitleEntrance(query(this.root, '.lobby-title'));
    }
  }

  /** La Partida rápida no invita ni deja elegir ajustes: solo quién llegó y cuánto falta. */
  private applyQuick(quick: boolean): void {
    this.quick = quick;
    this.root.classList.toggle('quick', quick);
    setTitle(query(this.root, '.lobby-title'), quick ? 'Partida rápida' : 'Con amigos');
    query(this.root, '.lobby-code-box').hidden = quick;
    query(this.root, '.lobby-settings').hidden = quick;
  }

  private updateShare(): void {
    const text = `¡Te desafío en el Crisol de Ysmar (${this.modeName})! Entra aquí: ${this.link}`;
    this.share.href = `https://wa.me/?text=${encodeURIComponent(text)}`;
  }

  /** Quiénes están en la sala, de qué equipo y quién puede empezar. */
  setPlayers(
    players: readonly PlayerInfo[],
    me: number,
    settings: RoomSettings,
    hostId: number,
    /** Si es una Partida rápida (la Sala lo dice: vale también al volver con `?sala=`). */
    quick = false,
    /** Partida rápida: cuándo empieza sola (`performance.now()`), o null. */
    startsAt: number | null = null,
  ): void {
    if (quick !== this.quick) this.applyQuick(quick);
    this.startsAt = startsAt;
    const mode = settings.mode;
    this.settings = settings;
    this.modeName = modeLabel(mode);
    const host = players.find((p) => p.id === hostId);
    const isHost = me === hostId;
    for (const { line, row, picker } of this.settingLines) {
      line.hidden = !(row.shown?.(settings, players.length) ?? true);
      picker.value = String(row.options.findIndex((option) => option.chosen(settings)));
      picker.setDisabled((id) => !(row.options[Number(id)]?.fits?.(players.length) ?? true));
      // Solo quien creó la sala cambia los ajustes; los demás los ven igual.
      picker.setLocked(!isHost);
    }
    this.updateShare();
    const total = playerCount(mode);
    // En la columna angosta, el todos contra todos va abreviado para no partirse en dos líneas.
    const shortName = mode.kind === 'ffa' ? 'Todos vs todos' : this.modeName;
    this.modeTitle.textContent = `${shortName} · ${players.length} de ${total}`;
    const teams = mode.kind === 'teams';
    // Con más de 3, la lista va en dos columnas para que "Salir" siga a la vista.
    this.roster.classList.toggle('many', players.length > 3);
    this.roster.replaceChildren(
      ...[...players]
        .sort((a, b) => (teams ? a.team - b.team : 0) || a.id - b.id)
        .map((p) => playerItem(p, me, hostId, teams)),
    );
    const free = total - players.length;
    this.beginButton.hidden = !isHost;
    this.beginButton.disabled = false;
    // La placa dice solo "Empezar": cuántos puestos ocupa la IA va en la línea de arriba.
    this.beginLabel.textContent = 'Empezar';
    if (this.quick) {
      // Cualquiera de los que esperan puede no querer esperar: quien llegó primero empieza ya.
      this.beginLabel.textContent = 'Empezar ya';
      this.tickCountdown();
      this.countdown ??= setInterval(() => this.tickCountdown(), 250);
      return;
    }
    const who = host?.name ?? 'quien creó la sala';
    if (isHost) {
      this.status.textContent =
        free <= 0
          ? 'Sala llena. Empieza cuando quieras.'
          : free === 1
            ? 'Falta 1: si empiezas, la IA ocupa su puesto.'
            : `Faltan ${free}: si empiezas, la IA ocupa sus puestos.`;
    } else {
      this.status.textContent = `Esperando al anfitrión: ${who} elige los ajustes y empieza la partida.`;
    }
  }

  setStatus(text: string): void {
    this.stopCountdown();
    this.status.textContent = text;
  }

  /** Partida rápida: "Empieza en 7 s…", cada cuarto de segundo. */
  private tickCountdown(): void {
    if (this.root.hidden || !this.quick) {
      this.stopCountdown();
      return;
    }
    if (this.startsAt === null) {
      this.status.textContent = 'Buscando rivales…';
      return;
    }
    const seconds = Math.max(0, Math.ceil((this.startsAt - performance.now()) / 1000));
    this.status.textContent =
      seconds > 0 ? `Empieza en ${seconds} s. La IA ocupa los puestos libres.` : 'Empezando…';
  }

  private stopCountdown(): void {
    if (this.countdown) clearInterval(this.countdown);
    this.countdown = null;
  }

  hide(): void {
    Dropdown.closeAll();
    this.stopCountdown();
    this.root.hidden = true;
  }

  get visible(): boolean {
    return !this.root.hidden;
  }

  private tryJoin(): void {
    const code = this.codeInput.value.trim().toUpperCase();
    if (!isValidRoomCode(code)) {
      this.joinError.textContent = `El código tiene ${ROOM_CODE_LENGTH} letras o números`;
      this.joinError.hidden = false;
      return;
    }
    this.onJoin(code);
  }
}
