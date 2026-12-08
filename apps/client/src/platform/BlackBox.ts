/**
 * La caja negra de la partida en red: cada 10 s guarda en el celular el informe de cómo va la
 * partida (red y cuadros), el mismo que sale al terminar la serie.
 *
 * El informe normal solo sale al final. Si Safari cierra la pestaña por memoria, si el celular se
 * cuelga o si alguien cierra el juego a la mitad, ese informe se perdía, y son justo los casos que
 * más importan para la fluidez. Con la caja negra, al abrir el juego de nuevo sale lo último que
 * se guardó, con una línea "Corte:" que dice si la página murió a la vista (una caída) o estando
 * fuera de la app (la cerraron o el sistema la descartó). Si alguien sale a propósito a la mitad,
 * sale al tiro con "Corte: salió a mitad de partida".
 */

/** Dónde se guarda (una sola caja: la de la partida en curso). */
const STORAGE_KEY = 'crisol.cajaNegra';
/** Cada cuánto se guarda durante la partida. */
export const BLACK_BOX_EVERY_MS = 10_000;
/** Una caja más vieja que esto ya no dice nada útil y se descarta sin mandarla. */
const STALE_MS = 24 * 60 * 60 * 1000;

/** Lo que queda guardado. */
interface BoxEntry {
  /** Cuándo se guardó (`Date.now()`). */
  readonly at: number;
  readonly room: string;
  /** La partida, como la describe el registro (`red #2 · libre4 · ronda 3`). */
  readonly match: string;
  /** Si la página estaba fuera de la vista (otra app, pantalla apagada) la última vez que se supo. */
  readonly hidden: boolean;
  readonly lines: readonly string[];
}

/** Lo que se manda al registro con lo que quedó guardado. */
export interface BoxReport {
  readonly message: string;
  readonly detail: string;
  /** Dónde se jugaba (va en las columnas del registro, como el informe normal). */
  readonly room: string;
  readonly match: string;
}

/** Lo mínimo del almacenamiento (en las pruebas, uno de mentira). */
export interface BoxStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export class BlackBox {
  constructor(
    private readonly storage: BoxStorage | undefined,
    private readonly now: () => number = Date.now,
  ) {}

  /** Guarda cómo va la partida (reemplaza lo anterior). */
  save(room: string, match: string, lines: readonly string[], hidden: boolean): void {
    if (lines.length === 0) return;
    this.write({ at: this.now(), room, match, hidden, lines });
  }

  /**
   * La página se escondió o volvió a la vista: se anota en la caja, si hay una. Así, al abrir de
   * nuevo, se sabe si murió a la vista (caída) o afuera (la cerraron o la descartó el sistema).
   */
  markHidden(hidden: boolean): void {
    const entry = this.read();
    if (entry && entry.hidden !== hidden) this.write({ ...entry, hidden });
  }

  /** La partida terminó bien y su informe ya salió: la caja se vacía. */
  clear(): void {
    try {
      this.storage?.removeItem(STORAGE_KEY);
    } catch {
      // Sin almacenamiento no hay caja.
    }
  }

  /** Se salió a propósito a mitad de partida: lo guardado, listo para mandar (y la caja vacía). */
  takeLeft(): BoxReport | null {
    const entry = this.read();
    this.clear();
    if (!entry) return null;
    return report(entry, 'salió a mitad de partida', 'Salió a mitad de partida');
  }

  /**
   * Al abrir el juego: lo que quedó de una partida que no terminó (y la caja vacía). Null si no
   * quedó nada o si es de hace más de un día.
   */
  takeLeftover(): BoxReport | null {
    const entry = this.read();
    this.clear();
    if (!entry) return null;
    const ago = this.now() - entry.at;
    if (ago < 0 || ago > STALE_MS) return null;
    const minutes = Math.round(ago / 60_000);
    const back = minutes < 1 ? 'volvió a abrir al tiro' : `volvió a abrir ${minutes} min después`;
    // Una caída (Safari sin memoria, el celular colgado) no avisa al cerrarse: queda "a la vista".
    return entry.hidden
      ? report(
          entry,
          `se cerró o recargó, o el sistema la descartó fuera de la app · ${back}`,
          'Partida cortada',
        )
      : report(
          entry,
          `la página se cayó a la vista, sin cerrarse · ${back}`,
          'Partida caída a la vista',
        );
  }

  private read(): BoxEntry | null {
    try {
      const raw = this.storage?.getItem(STORAGE_KEY);
      if (!raw) return null;
      const entry = JSON.parse(raw) as Partial<BoxEntry>;
      if (typeof entry.at !== 'number' || !Array.isArray(entry.lines)) return null;
      return {
        at: entry.at,
        room: typeof entry.room === 'string' ? entry.room : '',
        match: typeof entry.match === 'string' ? entry.match : '',
        hidden: entry.hidden === true,
        lines: entry.lines.filter((line): line is string => typeof line === 'string'),
      };
    } catch {
      return null;
    }
  }

  private write(entry: BoxEntry): void {
    try {
      this.storage?.setItem(STORAGE_KEY, JSON.stringify(entry));
    } catch {
      // Lleno o sin almacenamiento: esta vez no queda caja.
    }
  }
}

/**
 * El informe con lo guardado: el título lleva el ping (como el informe normal) y la primera línea
 * dice cómo se cortó, en qué sala y en qué partida.
 */
function report(entry: BoxEntry, how: string, title: string): BoxReport {
  const ping = entry.lines.find((line) => line.startsWith('Ping '));
  return {
    message: ping ? `${title} · ${ping}` : title,
    detail: [`Corte: ${how}`, ...entry.lines].join('\n'),
    room: entry.room,
    match: entry.match,
  };
}

let shared: BlackBox | null = null;

/**
 * La caja negra de este celular (una por página). Anota cuando la página se esconde o se
 * cierra: lo que no alcanzó a anotarse fue una caída.
 */
export function blackBox(): BlackBox {
  if (shared) return shared;
  let storage: BoxStorage | undefined;
  try {
    storage = globalThis.localStorage;
  } catch {
    // Safari sin almacenamiento: no hay caja.
  }
  const box = new BlackBox(storage);
  shared = box;
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => box.markHidden(document.hidden));
    globalThis.addEventListener?.('pagehide', () => box.markHidden(true));
    globalThis.addEventListener?.('pageshow', () => box.markHidden(document.hidden));
  }
  return box;
}
