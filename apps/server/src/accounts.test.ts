import { beforeEach, describe, expect, it } from 'vitest';
import { type AccountAction, Accounts, handleAccount, LOCK_MS, MAX_FAILED } from './accounts';
import { saveProfile } from './profiles';

/**
 * Una D1 de verdad en memoria: el SQLite que trae Node, con la misma forma que D1 (prepare, bind,
 * first, run, batch). Así las pruebas corren las mismas sentencias que el Worker.
 */
async function sqliteD1(): Promise<D1Database> {
  // Se importa por nombre armado: el Worker no tiene tipos de Node.
  const { DatabaseSync } = await import(['node', 'sqlite'].join(':'));
  const sqlite = new DatabaseSync(':memory:');
  const statement = (sql: string, args: unknown[] = []) => ({
    bind: (...next: unknown[]) => statement(sql, next),
    first: async () => sqlite.prepare(sql).get(...args) ?? null,
    run: async () => {
      sqlite.prepare(sql).run(...args);
      return {};
    },
    all: async () => ({ results: sqlite.prepare(sql).all(...args) }),
  });
  return {
    prepare: (sql: string) => statement(sql),
    batch: async (list: { run: () => Promise<unknown> }[]) => {
      const out = [];
      for (const item of list) out.push(await item.run());
      return out;
    },
  } as unknown as D1Database;
}

const CODE = 'K7QFM9XA2RHT';
const HERO = { 'crisol.perfil': '{"name":"Ilvar"}', 'crisol.grimorio': '["brasa"]' };

interface Session {
  token: string;
  username: string;
  entries: Record<string, string>;
}

let db: D1Database;
let clock: number;
let accounts: Accounts;

async function call(action: AccountAction, body: Record<string, unknown>) {
  const response = await accounts.handle(action, body);
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
}

beforeEach(async () => {
  db = await sqliteD1();
  clock = Date.parse('2026-12-18T12:00:00Z');
  // Pocas vueltas de PBKDF2 para que las pruebas vayan rápido.
  accounts = new Accounts(db, () => new Date(clock), 1_000);
});

describe('cuentas', () => {
  it('crea una cuenta con el progreso del celular y entra con ella en otro', async () => {
    const created = await call('crear', {
      username: 'Tomás',
      password: 'secreto1',
      code: CODE,
      entries: HERO,
    });
    expect(created.status).toBe(201);
    expect((created.body as Session).token).toHaveLength(64);

    const other = await call('entrar', { username: 'TOMAS', password: 'secreto1' });
    expect(other.status).toBe(200);
    const session = other.body as Session;
    expect(session.username).toBe('Tomás');
    expect(session.entries).toEqual(HERO);
    expect(session.token).not.toBe((created.body as Session).token);
  });

  it('guarda el progreso con la sesión y lo devuelve', async () => {
    const { body } = await call('crear', {
      username: 'Ana',
      password: '123456',
      code: CODE,
      entries: {},
    });
    const token = (body as Session).token;
    const saved = await call('guardar', { token, entries: HERO });
    expect(saved.status).toBe(200);
    expect(saved.body.savedAt).toBe('2026-12-18T12:00:00.000Z');
    const read = await call('leer', { token });
    expect(read.status).toBe(200);
    expect(read.body.entries).toEqual(HERO);
    expect(read.body.username).toBe('Ana');
  });

  it('una sesión inventada o cerrada no sirve', async () => {
    const { body } = await call('crear', {
      username: 'Ana',
      password: '123456',
      code: CODE,
      entries: {},
    });
    const token = (body as Session).token;
    expect((await call('leer', { token: 'f'.repeat(64) })).status).toBe(401);
    expect((await call('guardar', { token: 'x', entries: HERO })).status).toBe(401);
    expect((await call('salir', { token })).status).toBe(204);
    expect((await call('leer', { token })).status).toBe(401);
  });

  it('no deja repetir un nombre, aunque cambien tildes o mayúsculas', async () => {
    await call('crear', { username: 'Tomás', password: '123456', code: CODE, entries: {} });
    const again = await call('crear', {
      username: 'tomas',
      password: 'otra123',
      code: CODE,
      entries: {},
    });
    expect(again.status).toBe(409);
  });

  it('rechaza nombres, contraseñas y códigos mal formados', async () => {
    const base = { username: 'Ana', password: '123456', code: CODE, entries: {} };
    expect((await call('crear', { ...base, username: 'a' })).status).toBe(400);
    expect((await call('crear', { ...base, password: '123' })).status).toBe(400);
    expect((await call('crear', { ...base, code: 'ABC' })).status).toBe(400);
    expect((await call('crear', { ...base, entries: { 'otra.cosa': 'x' } })).status).toBe(400);
  });

  it('trae al hechicero respaldado con código si la cuenta se crea sin progreso', async () => {
    await saveProfile(db, CODE, HERO, new Date(clock));
    const created = await call('crear', { username: 'Ilvar', password: '123456', code: CODE });
    expect(created.status).toBe(201);
    expect((created.body as Session).entries).toEqual(HERO);
    const missing = await call('crear', {
      username: 'Otro',
      password: '123456',
      code: 'ABCDABCDABCD',
    });
    expect(missing.status).toBe(404);
  });

  it('una contraseña equivocada no entra y muchas seguidas bloquean un rato', async () => {
    await call('crear', { username: 'Ana', password: '123456', code: CODE, entries: {} });
    expect((await call('entrar', { username: 'Nadie', password: '123456' })).status).toBe(401);
    for (let i = 1; i < MAX_FAILED; i++) {
      expect((await call('entrar', { username: 'Ana', password: 'mala123' })).status).toBe(401);
    }
    expect((await call('entrar', { username: 'Ana', password: 'mala123' })).status).toBe(429);
    // Bloqueada, ni la correcta entra.
    const locked = await call('entrar', { username: 'Ana', password: '123456' });
    expect(locked.status).toBe(429);
    expect(locked.body.retryIn).toBeGreaterThan(0);
    clock += LOCK_MS + 1;
    expect((await call('entrar', { username: 'Ana', password: '123456' })).status).toBe(200);
  });

  it('con el código de recuperación se cambia la contraseña y se cierran las otras sesiones', async () => {
    const { body } = await call('crear', {
      username: 'Ana',
      password: '123456',
      code: CODE,
      entries: HERO,
    });
    const old = (body as Session).token;
    expect(
      (await call('recuperar', { username: 'Ana', code: 'ABCDABCDABCD', password: 'nueva123' }))
        .status,
    ).toBe(401);
    const recovered = await call('recuperar', {
      username: 'ana',
      code: 'k7qf-m9xa-2rht',
      password: 'nueva123',
    });
    expect(recovered.status).toBe(200);
    expect(recovered.body.entries).toEqual(HERO);
    expect((await call('leer', { token: old })).status).toBe(401);
    expect((await call('entrar', { username: 'Ana', password: '123456' })).status).toBe(401);
    expect((await call('entrar', { username: 'Ana', password: 'nueva123' })).status).toBe(200);
  });

  it('se puede cambiar el código de recuperación con la sesión', async () => {
    const { body } = await call('crear', {
      username: 'Ana',
      password: '123456',
      code: CODE,
      entries: {},
    });
    const token = (body as Session).token;
    expect((await call('codigo', { token, code: 'ABCDABCDABCD' })).status).toBe(204);
    expect(
      (await call('recuperar', { username: 'Ana', code: CODE, password: 'nueva123' })).status,
    ).toBe(401);
    expect(
      (await call('recuperar', { username: 'Ana', code: 'ABCDABCDABCD', password: 'nueva123' }))
        .status,
    ).toBe(200);
  });

  it('la base nunca guarda la contraseña ni la sesión', async () => {
    const { body } = await call('crear', {
      username: 'Ana',
      password: 'clave-unica',
      code: CODE,
      entries: {},
    });
    const row = await db.prepare('SELECT * FROM accounts').first<Record<string, unknown>>();
    const session = await db.prepare('SELECT * FROM sessions').first<Record<string, unknown>>();
    const dump = JSON.stringify([row, session]);
    expect(dump).not.toContain('clave-unica');
    expect(dump).not.toContain((body as Session).token);
    expect(dump).not.toContain(CODE);
  });
});

describe('rutas de cuenta', () => {
  it('responde 404 a acciones que no existen y 503 sin base', async () => {
    const post = (body: unknown) =>
      new Request('https://x', { method: 'POST', body: JSON.stringify(body) });
    expect((await handleAccount(post({}), db, 'borrar')).status).toBe(404);
    expect((await handleAccount(post({}), undefined, 'entrar')).status).toBe(503);
    expect(
      (await handleAccount(new Request('https://x', { method: 'POST', body: 'no' }), db, 'entrar'))
        .status,
    ).toBe(400);
  });
});
