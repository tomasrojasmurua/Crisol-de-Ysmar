import {
  BACKUP_LIMITS,
  type BackupEntries,
  cleanUsername,
  isValidPassword,
  normalizeBackupCode,
  parseBackupEntries,
  SESSION_TOKEN_LENGTH,
  usernameKey,
} from '@crisol/protocol';
import { profileId } from './profiles';

/**
 * Cuentas de jugador en D1 (base `crisol-perfiles`, ver docs/cuentas.md). Cada cuenta tiene un
 * nombre de usuario, una contraseña y el progreso del hechicero (las mismas claves `crisol.*`
 * que antes viajaban en el respaldo con código). El celular guarda una sesión: un texto al azar
 * que manda en cada pedido. La base nunca ve la contraseña, la sesión ni el código de
 * recuperación, solo sus huellas.
 *
 * Todas las rutas son `POST /api/cuenta/<acción>` con texto plano y JSON en el cuerpo (sin
 * "preflight" del navegador, con `keepalive` al cerrar la app y sin secretos en la dirección):
 *
 * | Acción      | Cuerpo                                     | Respuesta                                   |
 * | ----------- | ------------------------------------------ | ------------------------------------------- |
 * | `crear`     | `{ username, password, code, entries? }`   | 201 sesión, 409 nombre usado, 404 sin código |
 * | `entrar`    | `{ username, password }`                   | 200 sesión, 401, 429 `{ retryIn }`          |
 * | `leer`      | `{ token }`                                | 200 `{ username, entries, savedAt }`, 401   |
 * | `guardar`   | `{ token, entries }`                       | 200 `{ savedAt }`, 401                      |
 * | `salir`     | `{ token }`                                | 204                                         |
 * | `recuperar` | `{ username, code, password }`             | 200 sesión, 401, 429                        |
 * | `codigo`    | `{ token, code }`                          | 204, 401                                    |
 *
 * "Sesión" es `{ token, username, entries, savedAt }`. En `crear`, `code` es el código de
 * respaldo del celular, que queda como llave para recuperar la contraseña; sin `entries`, el
 * progreso se trae del respaldo guardado con ese código (el hechicero de otro celular).
 */

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS accounts (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL,
    username_key TEXT NOT NULL UNIQUE,
    pass_hash TEXT NOT NULL,
    pass_salt TEXT NOT NULL,
    pass_iterations INTEGER NOT NULL,
    recovery_id TEXT NOT NULL,
    data TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    saves INTEGER NOT NULL,
    failed INTEGER NOT NULL DEFAULT 0,
    locked_until TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS sessions_account ON sessions (account_id)',
];

/**
 * Vueltas de PBKDF2 para cada contraseña: lo bastante para que probar contraseñas robadas de la
 * base sea lento, y lo bastante poco para el tope de CPU del plan gratis de Workers (~7 ms).
 * Cada cuenta guarda las suyas, así que se pueden subir más adelante sin romper las viejas.
 */
export const PASSWORD_ITERATIONS = 50_000;
/** Intentos fallidos seguidos antes de bloquear la cuenta un rato. */
export const MAX_FAILED = 8;
/** Cuánto dura el bloqueo. */
export const LOCK_MS = 15 * 60_000;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

const ready = new WeakMap<D1Database, Promise<unknown>>();

function ensureSchema(db: D1Database): Promise<unknown> {
  let pending = ready.get(db);
  if (!pending) {
    pending = db.batch(SCHEMA.map((sql) => db.prepare(sql)));
    pending.catch(() => ready.delete(db));
    ready.set(db, pending);
  }
  return pending;
}

function toHex(bytes: Uint8Array): string {
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function randomHex(length: number): string {
  return toHex(crypto.getRandomValues(new Uint8Array(length)));
}

/** La huella de una contraseña con su sal. */
export async function hashPassword(
  password: string,
  saltHex: string,
  iterations: number,
): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const salt = new Uint8Array(saltHex.match(/../g)?.map((pair) => Number.parseInt(pair, 16)) ?? []);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    key,
    256,
  );
  return toHex(new Uint8Array(bits));
}

/** Compara dos huellas sin delatar con el tiempo cuántas letras coinciden. */
function sameHash(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

interface AccountRow {
  id: string;
  username: string;
  pass_hash: string;
  pass_salt: string;
  pass_iterations: number;
  recovery_id: string;
  data: string;
  updated_at: string;
  failed: number;
  locked_until: string | null;
}

type Reply = Response;

function reply(status: number, body?: unknown): Reply {
  return body === undefined
    ? new Response(null, { status, headers: CORS })
    : Response.json(body, { status, headers: CORS });
}

async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  const length = Number(request.headers.get('Content-Length') ?? '0');
  if (length > BACKUP_LIMITS.bytes + 1_000) return null;
  const text = await request.text();
  if (text.length > BACKUP_LIMITS.bytes + 1_000) return null;
  try {
    const body: unknown = JSON.parse(text);
    return body && typeof body === 'object' ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function text(body: Record<string, unknown>, key: string): string {
  const value = body[key];
  return typeof value === 'string' ? value : '';
}

/** Las acciones que entiende `/api/cuenta/<acción>`. */
export const ACCOUNT_ACTIONS = [
  'crear',
  'entrar',
  'leer',
  'guardar',
  'salir',
  'recuperar',
  'codigo',
] as const;
export type AccountAction = (typeof ACCOUNT_ACTIONS)[number];

export class Accounts {
  constructor(
    private readonly db: D1Database,
    private readonly now: () => Date = () => new Date(),
    private readonly iterations = PASSWORD_ITERATIONS,
  ) {}

  async handle(action: AccountAction, body: Record<string, unknown>): Promise<Reply> {
    await ensureSchema(this.db);
    switch (action) {
      case 'crear':
        return this.create(body);
      case 'entrar':
        return this.logIn(body);
      case 'leer':
        return this.read(body);
      case 'guardar':
        return this.save(body);
      case 'salir':
        return this.logOut(body);
      case 'recuperar':
        return this.recover(body);
      case 'codigo':
        return this.setRecoveryCode(body);
    }
  }

  private async create(body: Record<string, unknown>): Promise<Reply> {
    const username = cleanUsername(text(body, 'username'));
    const password = text(body, 'password');
    const code = normalizeBackupCode(text(body, 'code'));
    if (!username || !isValidPassword(password) || !code) return reply(400);
    let entries: BackupEntries | null;
    if (body.entries === undefined) {
      // Sin progreso propio: se trae el hechicero respaldado con ese código.
      const saved = await this.db
        .prepare('SELECT data FROM profiles WHERE id = ?')
        .bind(await profileId(code))
        .first<{ data: string }>()
        .catch(() => null);
      if (!saved) return reply(404);
      entries = parseBackupEntries(JSON.parse(saved.data));
    } else {
      entries = parseBackupEntries(body.entries);
    }
    if (!entries) return reply(400);
    const key = usernameKey(username);
    const taken = await this.db
      .prepare('SELECT id FROM accounts WHERE username_key = ?')
      .bind(key)
      .first();
    if (taken) return reply(409);
    const salt = randomHex(16);
    const at = this.now().toISOString();
    const id = randomHex(16);
    try {
      await this.db
        .prepare(
          `INSERT INTO accounts (id, username, username_key, pass_hash, pass_salt, pass_iterations,
            recovery_id, data, created_at, updated_at, saves)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?9, 1)`,
        )
        .bind(
          id,
          username,
          key,
          await hashPassword(password, salt, this.iterations),
          salt,
          this.iterations,
          await profileId(code),
          JSON.stringify(entries),
          at,
        )
        .run();
    } catch {
      // Dos celulares pidiendo el mismo nombre a la vez: el segundo choca con UNIQUE.
      return reply(409);
    }
    return reply(201, await this.session(id, username, entries, at));
  }

  private async logIn(body: Record<string, unknown>): Promise<Reply> {
    const account = await this.find(text(body, 'username'));
    if (!account) return reply(401);
    const locked = this.lockedFor(account);
    if (locked > 0) return reply(429, { retryIn: locked });
    const hash = await hashPassword(
      text(body, 'password'),
      account.pass_salt,
      account.pass_iterations,
    );
    if (!sameHash(hash, account.pass_hash)) return this.failed(account);
    return this.welcome(account);
  }

  private async recover(body: Record<string, unknown>): Promise<Reply> {
    const account = await this.find(text(body, 'username'));
    const code = normalizeBackupCode(text(body, 'code'));
    const password = text(body, 'password');
    if (!isValidPassword(password)) return reply(400);
    if (!account || !code) return reply(401);
    const locked = this.lockedFor(account);
    if (locked > 0) return reply(429, { retryIn: locked });
    if (!sameHash(await profileId(code), account.recovery_id)) return this.failed(account);
    const salt = randomHex(16);
    await this.db.batch([
      this.db
        .prepare(
          `UPDATE accounts SET pass_hash = ?1, pass_salt = ?2, pass_iterations = ?3
           WHERE id = ?4`,
        )
        .bind(
          await hashPassword(password, salt, this.iterations),
          salt,
          this.iterations,
          account.id,
        ),
      // Con la contraseña nueva, se cierran las sesiones de todos los otros celulares.
      this.db.prepare('DELETE FROM sessions WHERE account_id = ?').bind(account.id),
    ]);
    return this.welcome(account);
  }

  private async read(body: Record<string, unknown>): Promise<Reply> {
    const account = await this.bySession(text(body, 'token'));
    if (!account) return reply(401);
    return reply(200, {
      username: account.username,
      entries: parseBackupEntries(JSON.parse(account.data)) ?? {},
      savedAt: account.updated_at,
    });
  }

  private async save(body: Record<string, unknown>): Promise<Reply> {
    const entries = parseBackupEntries(body.entries);
    if (!entries) return reply(400);
    const account = await this.bySession(text(body, 'token'));
    if (!account) return reply(401);
    const savedAt = this.now().toISOString();
    await this.db
      .prepare('UPDATE accounts SET data = ?1, updated_at = ?2, saves = saves + 1 WHERE id = ?3')
      .bind(JSON.stringify(entries), savedAt, account.id)
      .run();
    return reply(200, { savedAt });
  }

  private async logOut(body: Record<string, unknown>): Promise<Reply> {
    const token = text(body, 'token');
    if (token) {
      await this.db
        .prepare('DELETE FROM sessions WHERE id = ?')
        .bind(await profileId(token))
        .run();
    }
    return reply(204);
  }

  private async setRecoveryCode(body: Record<string, unknown>): Promise<Reply> {
    const code = normalizeBackupCode(text(body, 'code'));
    if (!code) return reply(400);
    const account = await this.bySession(text(body, 'token'));
    if (!account) return reply(401);
    await this.db
      .prepare('UPDATE accounts SET recovery_id = ?1 WHERE id = ?2')
      .bind(await profileId(code), account.id)
      .run();
    return reply(204);
  }

  private find(raw: string): Promise<AccountRow | null> {
    const username = cleanUsername(raw);
    if (!username) return Promise.resolve(null);
    return this.db
      .prepare('SELECT * FROM accounts WHERE username_key = ?')
      .bind(usernameKey(username))
      .first<AccountRow>();
  }

  private async bySession(token: string): Promise<AccountRow | null> {
    if (token.length !== SESSION_TOKEN_LENGTH * 2) return null;
    return this.db
      .prepare(
        'SELECT accounts.* FROM sessions JOIN accounts ON accounts.id = sessions.account_id WHERE sessions.id = ?',
      )
      .bind(await profileId(token))
      .first<AccountRow>();
  }

  /** Cuántos milisegundos le quedan al bloqueo de la cuenta (0 si no está bloqueada). */
  private lockedFor(account: AccountRow): number {
    if (!account.locked_until) return 0;
    return Math.max(0, Date.parse(account.locked_until) - this.now().getTime());
  }

  private async failed(account: AccountRow): Promise<Reply> {
    const failed = account.failed + 1;
    const lock = failed >= MAX_FAILED;
    await this.db
      .prepare('UPDATE accounts SET failed = ?1, locked_until = ?2 WHERE id = ?3')
      .bind(
        lock ? 0 : failed,
        lock ? new Date(this.now().getTime() + LOCK_MS).toISOString() : null,
        account.id,
      )
      .run();
    return lock ? reply(429, { retryIn: LOCK_MS }) : reply(401);
  }

  /** Entró bien: se olvidan los intentos fallidos y se abre una sesión. */
  private async welcome(account: AccountRow): Promise<Reply> {
    await this.db
      .prepare('UPDATE accounts SET failed = 0, locked_until = NULL WHERE id = ?')
      .bind(account.id)
      .run();
    const entries = parseBackupEntries(JSON.parse(account.data)) ?? {};
    return reply(
      200,
      await this.session(account.id, account.username, entries, account.updated_at),
    );
  }

  private async session(
    accountId: string,
    username: string,
    entries: BackupEntries,
    savedAt: string,
  ): Promise<{ token: string; username: string; entries: BackupEntries; savedAt: string }> {
    const token = randomHex(SESSION_TOKEN_LENGTH);
    await this.db
      .prepare('INSERT INTO sessions (id, account_id, created_at) VALUES (?1, ?2, ?3)')
      .bind(await profileId(token), accountId, this.now().toISOString())
      .run();
    return { token, username, entries, savedAt };
  }
}

/** Atiende `/api/cuenta/<acción>`. */
export async function handleAccount(
  request: Request,
  db: D1Database | undefined,
  action: string,
): Promise<Response> {
  if (request.method === 'OPTIONS') return reply(204);
  if (request.method !== 'POST') return reply(405);
  if (!(ACCOUNT_ACTIONS as readonly string[]).includes(action)) return reply(404);
  if (!db) return reply(503);
  const body = await readBody(request);
  if (!body) return reply(400);
  return new Accounts(db).handle(action as AccountAction, body);
}
