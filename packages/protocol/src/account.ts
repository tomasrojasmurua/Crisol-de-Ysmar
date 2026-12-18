/**
 * Cuentas de jugador (ver docs/cuentas.md). Cada jugador entra con un nombre de usuario y una
 * contraseña; su progreso vive en el servidor y baja a cualquier celular donde inicie sesión.
 * El código de 12 letras de antes (ver backup.ts) queda como llave para recuperar la contraseña.
 */

export const ACCOUNT_LIMITS = {
  /** Largo del nombre de usuario, en letras. */
  usernameMin: 3,
  usernameMax: 16,
  /** Largo de la contraseña. Corta para un juego entre amigos, pero nunca de una o dos letras. */
  passwordMin: 6,
  passwordMax: 64,
} as const;

/** Letras (con tildes y ñ), números, espacio, guion y guion bajo. */
const USERNAME_PATTERN = /^[\p{L}\p{N}][\p{L}\p{N} _-]*$/u;

/**
 * El nombre de usuario tal como se muestra: sin espacios de más. Null si no sirve (muy corto,
 * muy largo o con símbolos raros).
 */
export function cleanUsername(raw: string): string | null {
  const name = raw.normalize('NFC').trim().replace(/\s+/g, ' ');
  const length = [...name].length;
  if (length < ACCOUNT_LIMITS.usernameMin || length > ACCOUNT_LIMITS.usernameMax) return null;
  return USERNAME_PATTERN.test(name) ? name : null;
}

/**
 * La llave de un nombre para comparar: "Tomás", "tomas" y "TOMAS" son el mismo usuario. Sin
 * tildes ni mayúsculas, para que nadie se haga pasar por otro con una letra parecida.
 */
export function usernameKey(name: string): string {
  return name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[\s_-]+/g, '');
}

/** Si la contraseña tiene un largo aceptable. */
export function isValidPassword(password: string): boolean {
  const length = [...password].length;
  return length >= ACCOUNT_LIMITS.passwordMin && length <= ACCOUNT_LIMITS.passwordMax;
}

/** La sesión: un texto al azar que el celular guarda y manda en cada pedido. */
export const SESSION_TOKEN_LENGTH = 32;
