import { type BackupEntries, generateBackupCode, parseBackupEntries } from '@crisol/protocol';
import { accountUrl } from '../net/serverUrl';
import { isCarried } from './homeScreen';

/**
 * La cuenta del jugador en este celular (ver docs/cuentas.md). Para jugar hay que entrar con
 * nombre de usuario y contraseña; la sesión queda guardada aquí y no se vuelve a pedir. El
 * progreso vive en el servidor: al entrar en otro celular baja solo, y al abrir el juego se
 * revisa si se jugó en otro lado desde la última vez.
 *
 * La sesión vive en `crisol.cuenta`, que nunca viaja al ícono de inicio ni a los respaldos.
 */

const KEY = 'crisol.cuenta';
/** El código de respaldo del celular (ver backup.ts): es del celular, no del progreso. */
const CODE_KEY = 'crisol.respaldo';

interface StoredAccount {
  readonly token: string;
  readonly username: string;
  /** Cuándo guardó el servidor el progreso que tiene este celular (su reloj, tal cual). */
  readonly savedAt?: string;
  /** Si este celular conoce el código de recuperación de la cuenta. */
  readonly knowsCode?: boolean;
}

/** Lo que pasó al intentar entrar, crear la cuenta o recuperarla. */
export type AccountResult =
  | { readonly kind: 'ok'; readonly reload: boolean }
  | { readonly kind: 'invalid' | 'taken' | 'wrong' | 'missing' | 'offline' }
  | { readonly kind: 'locked'; readonly minutes: number };

interface SessionReply {
  token: string;
  username: string;
  entries: unknown;
  savedAt: string;
}

function readStored(): StoredAccount | null {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<StoredAccount> | null;
    if (typeof saved?.token !== 'string' || typeof saved.username !== 'string') return null;
    return {
      token: saved.token,
      username: saved.username,
      ...(typeof saved.savedAt === 'string' ? { savedAt: saved.savedAt } : {}),
      ...(saved.knowsCode === true ? { knowsCode: true } : {}),
    };
  } catch {
    return null;
  }
}

/** Todo el progreso del juego guardado en este celular (lo mismo que se sube a la cuenta). */
export function readProgress(): Record<string, string> {
  const all: Record<string, string> = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      const value = key === null ? null : localStorage.getItem(key);
      if (key !== null && value !== null && isCarried(key) && key !== CODE_KEY) all[key] = value;
    }
  } catch {
    // Sin almacenamiento no hay progreso.
  }
  return all;
}

/** Reemplaza el progreso de este celular por otro (el de la cuenta). */
export function replaceProgress(entries: BackupEntries): void {
  try {
    for (const key of Object.keys(readProgress())) localStorage.removeItem(key);
    for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value);
  } catch {
    // Sin almacenamiento no hay dónde ponerlo.
  }
}

function sameProgress(a: BackupEntries, b: BackupEntries): boolean {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => a[key] === b[key]);
}

async function post(action: string, body: unknown, keepalive = false): Promise<Response> {
  return fetch(accountUrl(action), {
    method: 'POST',
    // Texto plano: el navegador no pregunta antes, y `keepalive` llega aunque se cierre la app.
    headers: { 'Content-Type': 'text/plain' },
    body: JSON.stringify(body),
    keepalive,
  });
}

export class Account {
  private stored: StoredAccount | null = readStored();
  /** Avisa cuando la sesión deja de servir (se cerró en otro lado o cambió la contraseña). */
  onSignedOut: () => void = () => {};

  get signedIn(): boolean {
    return this.stored !== null;
  }

  get username(): string {
    return this.stored?.username ?? '';
  }

  get token(): string | null {
    return this.stored?.token ?? null;
  }

  get knowsCode(): boolean {
    return this.stored?.knowsCode === true;
  }

  private write(stored: StoredAccount | null): void {
    this.stored = stored;
    try {
      if (stored) localStorage.setItem(KEY, JSON.stringify(stored));
      else localStorage.removeItem(KEY);
    } catch {
      // Sin almacenamiento, la sesión dura solo esta visita.
    }
  }

  /**
   * Crea la cuenta. `code` es el código de respaldo de este celular (queda para recuperar la
   * contraseña). Con `bring`, en vez del progreso de aquí se trae el hechicero respaldado con
   * ese código desde otro celular.
   */
  async create(
    username: string,
    password: string,
    code: string,
    bring: boolean,
  ): Promise<AccountResult> {
    const body = bring
      ? { username, password, code }
      : { username, password, code, entries: readProgress() };
    return this.open('crear', body, true, bring);
  }

  async logIn(username: string, password: string): Promise<AccountResult> {
    return this.open('entrar', { username, password }, false, true);
  }

  async recover(username: string, code: string, password: string): Promise<AccountResult> {
    return this.open('recuperar', { username, code, password }, true, true);
  }

  /**
   * Pide una sesión y la guarda. `adopt`: el progreso de la cuenta reemplaza al de este
   * celular (y hay que recargar la página para que todo lo lea de nuevo).
   */
  private async open(
    action: string,
    body: Record<string, unknown>,
    knowsCode: boolean,
    adopt: boolean,
  ): Promise<AccountResult> {
    let response: Response;
    try {
      response = await post(action, body);
    } catch {
      return { kind: 'offline' };
    }
    if (response.status === 400) return { kind: 'invalid' };
    if (response.status === 401) return { kind: 'wrong' };
    if (response.status === 404) return { kind: 'missing' };
    if (response.status === 409) return { kind: 'taken' };
    if (response.status === 429) {
      const { retryIn } = (await response.json().catch(() => ({}))) as { retryIn?: number };
      return { kind: 'locked', minutes: Math.max(1, Math.ceil((retryIn ?? 60_000) / 60_000)) };
    }
    if (!response.ok) return { kind: 'offline' };
    const session = (await response.json()) as SessionReply;
    const entries = parseBackupEntries(session.entries) ?? {};
    const reload = adopt && !sameProgress(entries, readProgress());
    if (reload) replaceProgress(entries);
    this.write({
      token: session.token,
      username: session.username,
      savedAt: session.savedAt,
      knowsCode,
    });
    return { kind: 'ok', reload };
  }

  /**
   * Al abrir el juego: si se jugó con esta cuenta en otro celular desde la última vez, trae ese
   * progreso. Devuelve true si cambió algo (hay que recargar).
   */
  async refresh(): Promise<boolean> {
    const token = this.token;
    if (!token) return false;
    let response: Response;
    try {
      response = await post('leer', { token });
    } catch {
      return false;
    }
    if (response.status === 401) {
      this.expire();
      return false;
    }
    if (!response.ok || !this.stored) return false;
    const data = (await response.json()) as { entries?: unknown; savedAt?: string };
    if (data.savedAt === this.stored.savedAt) return false;
    const entries = parseBackupEntries(data.entries);
    this.write({ ...this.stored, ...(data.savedAt ? { savedAt: data.savedAt } : {}) });
    if (!entries || sameProgress(entries, readProgress())) return false;
    replaceProgress(entries);
    return true;
  }

  /**
   * Sube el progreso. Devuelve true si quedó guardado. Si la sesión ya no sirve, la cierra y
   * avisa.
   */
  async save(entries: BackupEntries, leaving: boolean): Promise<boolean> {
    const token = this.token;
    if (!token) return false;
    try {
      const response = await post('guardar', { token, entries }, leaving);
      if (response.status === 401) {
        this.expire();
        return false;
      }
      if (!response.ok) return false;
      const { savedAt } = (await response.json().catch(() => ({}))) as { savedAt?: string };
      if (this.stored && savedAt) this.write({ ...this.stored, savedAt });
      return true;
    } catch {
      return false;
    }
  }

  /** Crea un código de recuperación nuevo para la cuenta y lo devuelve (null si falló). */
  async newRecoveryCode(): Promise<string | null> {
    const token = this.token;
    if (!token) return null;
    const code = generateBackupCode((length) => crypto.getRandomValues(new Uint8Array(length)));
    try {
      const response = await post('codigo', { token, code });
      if (response.status === 401) this.expire();
      if (!response.ok || !this.stored) return null;
      this.write({ ...this.stored, knowsCode: true });
      return code;
    } catch {
      return null;
    }
  }

  /**
   * Cierra la sesión en este celular y borra de aquí el progreso (queda en la cuenta). Antes
   * hay que guardar lo último.
   */
  async logOut(): Promise<void> {
    const token = this.token;
    if (token) await post('salir', { token }).catch(() => undefined);
    replaceProgress({});
    try {
      // El código de este celular servía para recuperar esta cuenta: no se le deja al siguiente.
      localStorage.removeItem(CODE_KEY);
    } catch {
      // Sin almacenamiento no queda nada.
    }
    this.write(null);
  }

  private expire(): void {
    this.write(null);
    this.onSignedOut();
  }
}
