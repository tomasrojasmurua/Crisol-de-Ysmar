import { type BackupEntries, generateBackupCode, normalizeBackupCode } from '@crisol/protocol';
import type { Account } from './account';
import { isCarried } from './homeScreen';

/**
 * El progreso se guarda en la cuenta del jugador (ver docs/cuentas.md): cada vez que cambia
 * algo, se sube todo lo que el juego guarda aquí (Grimorio, combos, Vestidor, Linaje, tutorial).
 * Si no hay red no pasa nada: se reintenta más tarde.
 *
 * El código de 12 letras de antes (docs/respaldo.md) sigue viviendo en `crisol.respaldo`: al
 * crear la cuenta queda como su código de recuperación de la contraseña.
 */

const STATE_KEY = 'crisol.respaldo';
/** Cada cuánto se revisa si hay algo nuevo que subir, con la app a la vista. */
const CHECK_EVERY_MS = 45_000;
/** La primera revisión, un rato después de abrir (sin competir con la carga del juego). */
const FIRST_CHECK_MS = 8_000;

interface BackupState {
  readonly code: string;
  /** La huella de lo último que se subió bien, para no subir lo mismo dos veces. */
  readonly sent?: string;
  /** Cuándo se subió por última vez (milisegundos). */
  readonly savedAt?: number;
}

/** Huella corta de un texto (FNV-1a de 32 bits): basta para saber si algo cambió. */
export function fingerprint(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

/** Lo que va en el respaldo: el progreso que viaja, sin el propio código. */
export function backupEntries(all: Readonly<Record<string, string>>): Record<string, string> {
  const entries: Record<string, string> = {};
  for (const key of Object.keys(all).sort()) {
    const value = all[key];
    if (value !== undefined && isCarried(key) && key !== STATE_KEY) entries[key] = value;
  }
  return entries;
}

/** Si el respaldo tiene un hechicero con nombre (sin él no vale la pena guardarlo). */
export function heroName(entries: BackupEntries): string {
  try {
    const profile = JSON.parse(entries['crisol.perfil'] ?? '{}') as { name?: unknown };
    return typeof profile.name === 'string' ? profile.name.trim() : '';
  } catch {
    return '';
  }
}

function readAll(): Record<string, string> {
  const all: Record<string, string> = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      const value = key === null ? null : localStorage.getItem(key);
      if (key !== null && value !== null) all[key] = value;
    }
  } catch {
    // Sin almacenamiento: no hay nada que respaldar.
  }
  return all;
}

function readState(): BackupState | null {
  try {
    const saved = JSON.parse(localStorage.getItem(STATE_KEY) ?? 'null') as Partial<BackupState>;
    const code = typeof saved?.code === 'string' ? normalizeBackupCode(saved.code) : null;
    if (!code) return null;
    return {
      code,
      ...(typeof saved?.sent === 'string' ? { sent: saved.sent } : {}),
      ...(typeof saved?.savedAt === 'number' ? { savedAt: saved.savedAt } : {}),
    };
  } catch {
    return null;
  }
}

function writeState(state: BackupState): void {
  try {
    localStorage.setItem(STATE_KEY, JSON.stringify(state));
  } catch {
    // Sin almacenamiento: el código dura solo esta visita.
  }
}

export class ProfileBackup {
  private state: BackupState | null = readState();
  private sending = false;
  /** Hasta que no se revise si hay progreso más nuevo en la cuenta, no se sube nada. */
  private checked: Promise<unknown> = Promise.resolve();
  /** Ya terminó esa revisión (y no trajo progreso nuevo que obligue a recargar). */
  private ready = false;
  /** Se trajo el progreso de la cuenta y la página se recarga: no se sube nada más. */
  private frozen = false;
  /** Avisa cuando cambia lo que muestra la tarjeta de la cuenta. */
  onChange: () => void = () => {};

  constructor(private readonly account: Account) {}

  /**
   * Empieza a guardar solo: al rato de abrir, cada tanto y al dejar la app. `checked`: la
   * revisión de la cuenta al abrir, que tiene que terminar antes del primer envío.
   */
  start(checked: Promise<unknown>): void {
    this.checked = checked;
    void checked.then(() => {
      this.ready = true;
    });
    setTimeout(() => void this.sync(), FIRST_CHECK_MS);
    setInterval(() => {
      if (!document.hidden) void this.sync();
    }, CHECK_EVERY_MS);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) void this.sync(true);
    });
    window.addEventListener('pagehide', () => void this.sync(true));
  }

  /**
   * Se trajo el progreso de la cuenta y la página va a recargarse: desde ya no se sube nada. Si
   * no, al recargar se subía (al dejar la página) ese mismo progreso, la cuenta cambiaba su hora
   * de guardado sin que el celular alcanzara a saberlo, y al abrir de nuevo, si algo del arranque
   * había tocado el progreso (un hechicero regalado), se volvía a traer y a recargar sin fin.
   */
  freeze(): void {
    this.frozen = true;
  }

  /** El código de respaldo de este celular (se inventa la primera vez que se pide). */
  get code(): string {
    if (!this.state) {
      this.state = {
        code: generateBackupCode((length) => crypto.getRandomValues(new Uint8Array(length))),
      };
      writeState(this.state);
    }
    return this.state.code;
  }

  /** Adopta otro código (el de recuperación de la cuenta, cuando se conoce). */
  useCode(code: string): void {
    const clean = normalizeBackupCode(code);
    if (!clean) return;
    this.state = { ...this.state, code: clean };
    writeState(this.state);
    this.onChange();
  }

  /** Cuándo se guardó por última vez, o null si nunca. */
  get savedAt(): number | null {
    return this.state?.savedAt ?? null;
  }

  /**
   * Sube el progreso si cambió desde la última vez. `leaving`: la app se está cerrando.
   * Devuelve true si la cuenta quedó al día.
   */
  async sync(leaving = false): Promise<boolean> {
    if (this.sending || this.frozen || !this.account.signedIn) return false;
    // Al dejar la app no hay tiempo de esperar la revisión: sin ella no se sube, porque podría
    // pisar en la cuenta el progreso más nuevo de otro celular con el viejo de este.
    if (leaving && !this.ready) return false;
    if (!leaving) await this.checked;
    if (this.frozen) return false;
    const entries = backupEntries(readAll());
    if (!heroName(entries)) return true;
    const sent = fingerprint(`${this.account.username}\n${JSON.stringify(entries)}`);
    if (sent === this.state?.sent) return true;
    this.sending = true;
    try {
      if (!(await this.account.save(entries, leaving))) return false;
      this.state = { code: this.code, sent, savedAt: Date.now() };
      writeState(this.state);
      this.onChange();
      return true;
    } finally {
      this.sending = false;
    }
  }
}
