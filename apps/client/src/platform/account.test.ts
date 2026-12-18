import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Account, readProgress } from './account';

/** Un localStorage de mentira, con la misma forma que el del navegador. */
function fakeStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    key: (index: number) => [...data.keys()][index] ?? null,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
    clear: () => data.clear(),
  };
}

const HERO = { 'crisol.perfil': '{"name":"Ilvar"}' };
let replies: Response[];
let sent: { url: string; body: Record<string, unknown> }[];

beforeEach(() => {
  vi.stubGlobal('localStorage', fakeStorage());
  replies = [];
  sent = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    sent.push({ url, body: JSON.parse(String(init.body)) });
    return replies.shift() ?? new Response(null, { status: 500 });
  });
});

afterEach(() => vi.unstubAllGlobals());

const session = (entries: Record<string, string>, savedAt = 'a') =>
  Response.json({ token: 't'.repeat(64), username: 'Ilvar', entries, savedAt });

describe('cuenta en el celular', () => {
  it('al crear la cuenta sube el progreso de aquí y no recarga', async () => {
    localStorage.setItem('crisol.perfil', HERO['crisol.perfil']);
    localStorage.setItem('crisol.respaldo', '{"code":"K7QFM9XA2RHT"}');
    replies.push(session(HERO));
    const account = new Account();
    const result = await account.create('Ilvar', '123456', 'K7QFM9XA2RHT', false);
    expect(result).toEqual({ kind: 'ok', reload: false });
    expect(sent[0]?.url).toMatch(/\/api\/cuenta\/crear$/);
    // El código del celular no viaja como progreso.
    expect(sent[0]?.body.entries).toEqual(HERO);
    expect(account.signedIn).toBe(true);
    expect(account.knowsCode).toBe(true);
  });

  it('al entrar trae el progreso de la cuenta en vez del de este celular', async () => {
    localStorage.setItem('crisol.perfil', '{"name":"Otro"}');
    localStorage.setItem('crisol.grimorio', '[]');
    replies.push(session(HERO));
    const account = new Account();
    expect(await account.logIn('ilvar', '123456')).toEqual({ kind: 'ok', reload: true });
    expect(readProgress()).toEqual(HERO);
    expect(account.username).toBe('Ilvar');
    expect(account.knowsCode).toBe(false);
  });

  it('explica los rechazos del servidor', async () => {
    const account = new Account();
    replies.push(new Response(null, { status: 401 }));
    expect(await account.logIn('x', 'y')).toEqual({ kind: 'wrong' });
    replies.push(Response.json({ retryIn: 14 * 60_000 + 1 }, { status: 429 }));
    expect(await account.logIn('x', 'y')).toEqual({ kind: 'locked', minutes: 15 });
    replies.push(new Response(null, { status: 409 }));
    expect(await account.create('x', 'y', 'z', false)).toEqual({ kind: 'taken' });
    expect(account.signedIn).toBe(false);
  });

  it('al abrir trae lo jugado en otro celular, y si la sesión murió avisa', async () => {
    replies.push(session(HERO, 'a'));
    const account = new Account();
    await account.logIn('Ilvar', '123456');
    // Mismo guardado que la última vez: nada que traer.
    replies.push(Response.json({ entries: HERO, savedAt: 'a' }));
    expect(await account.refresh()).toBe(false);
    const newer = { ...HERO, 'crisol.grimorio': '["brasa"]' };
    replies.push(Response.json({ entries: newer, savedAt: 'b' }));
    expect(await account.refresh()).toBe(true);
    expect(readProgress()).toEqual(newer);

    const signedOut = vi.fn();
    account.onSignedOut = signedOut;
    replies.push(new Response(null, { status: 401 }));
    expect(await account.save(newer, false)).toBe(false);
    expect(signedOut).toHaveBeenCalled();
    expect(account.signedIn).toBe(false);
  });

  it('al cerrar sesión borra el progreso, la sesión y el código de este celular', async () => {
    replies.push(session(HERO));
    const account = new Account();
    await account.logIn('Ilvar', '123456');
    localStorage.setItem('crisol.respaldo', '{"code":"K7QFM9XA2RHT"}');
    replies.push(new Response(null, { status: 204 }));
    await account.logOut();
    expect(localStorage.length).toBe(0);
    expect(sent.at(-1)?.url).toMatch(/\/salir$/);
  });
});
