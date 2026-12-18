import { describe, expect, it } from 'vitest';
import { cleanUsername, isValidPassword, usernameKey } from './account';

describe('nombres de usuario', () => {
  it('acepta nombres con tildes, ñ, números y espacios, sin espacios de más', () => {
    expect(cleanUsername('  Tomás  Rojas ')).toBe('Tomás Rojas');
    expect(cleanUsername('Ñandú_99')).toBe('Ñandú_99');
  });

  it('rechaza nombres cortos, largos o con símbolos', () => {
    expect(cleanUsername('ab')).toBeNull();
    expect(cleanUsername('a'.repeat(17))).toBeNull();
    expect(cleanUsername('hola!')).toBeNull();
    expect(cleanUsername('-hola')).toBeNull();
    expect(cleanUsername('<b>yo</b>')).toBeNull();
  });

  it('la llave ignora tildes, mayúsculas, espacios y guiones', () => {
    expect(usernameKey('Tomás')).toBe(usernameKey('TOMAS'));
    expect(usernameKey('El Mago')).toBe(usernameKey('el_mago'));
    expect(usernameKey('Ana')).not.toBe(usernameKey('Ane'));
  });
});

describe('contraseñas', () => {
  it('pide entre 6 y 64 letras', () => {
    expect(isValidPassword('12345')).toBe(false);
    expect(isValidPassword('123456')).toBe(true);
    expect(isValidPassword('x'.repeat(65))).toBe(false);
  });
});
