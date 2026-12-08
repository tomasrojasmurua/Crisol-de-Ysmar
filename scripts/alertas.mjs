// Alertas de fluidez: lee los informes de cada partida (y de la Sala) y dice qué se salió de lo
// normal, para no tener que leer cada resumen a mano. Lo usan `errores.mjs` (arriba de todo) y
// el flujo "Vigilar la fluidez", que abre un aviso si una partida del día tuvo alguna.
//
// Los umbrales son a propósito holgados: una alerta tiene que valer la pena de mirar.

/** Tirones (cuadros de más de 50 ms) por minuto desde los que se avisa. */
export const HITCHES_PER_MIN = 10;
/** Jalones (cuadros saltados, de menos de 50 ms) por minuto desde los que se avisa. */
export const JERKS_PER_MIN = 30;
/** Cambios de nitidez en una partida desde los que se avisa (cada uno rearma la imagen). */
export const RESOLUTION_CHANGES = 3;
/** Veces que se vació el colchón de red en una partida desde las que se avisa. */
export const BUFFER_EMPTIES = 10;
/** Un silencio de red así de largo (ms) se avisa siempre. */
export const LONG_SILENCE_MS = 1000;
/** Texturas subidas en plena pelea desde las que se avisa. */
export const MID_FIGHT_TEXTURES = 3;
/** Parte del tiempo bajo 50 fps (en %) desde la que se avisa. */
export const SLOW_SHARE = 10;
/** Una partida más corta que esto (s) no dice nada de tirones por minuto. */
const MIN_SECONDS = 30;

/** La línea del resumen que empieza así, sin el comienzo ('' si no está). */
export function lineOf(detail, start) {
  return (
    String(detail ?? '')
      .split('\n')
      .find((line) => line.startsWith(start))
      ?.slice(start.length)
      .trim() ?? ''
  );
}

const number = (text, pattern) => {
  const match = pattern.exec(text);
  return match ? Number(match[1]) : null;
};

/** Cuánto duró la partida (s), según "Duración 3:22 · …". */
function seconds(detail) {
  const match = /^(\d+):(\d+)/.exec(lineOf(detail, 'Duración'));
  return match ? Number(match[1]) * 60 + Number(match[2]) : 0;
}

/** Lo que se salió de lo normal en el informe de una partida (vacío si nada). */
export function matchAlerts(detail) {
  const alerts = [];
  const long = seconds(detail) >= MIN_SECONDS;
  // La caja negra (apps/client/src/platform/BlackBox.ts): la partida no terminó en ese celular.
  const cut = lineOf(detail, 'Corte:');
  if (cut.startsWith('la página se cayó')) alerts.push('la página se cayó en plena partida');
  else if (cut.startsWith('salió a mitad')) alerts.push('salió a mitad de partida');

  const hitches = number(
    lineOf(detail, 'Tirones (cuadros de más de 50 ms):'),
    /, (\d+) por minuto/,
  );
  if (long && hitches !== null && hitches >= HITCHES_PER_MIN) {
    alerts.push(`${hitches} tirones por minuto`);
  }
  const jerks = number(lineOf(detail, 'Jalones (cuadros saltados):'), /, (\d+) por minuto/);
  if (long && jerks !== null && jerks >= JERKS_PER_MIN) {
    alerts.push(`${jerks} jalones por minuto`);
  }
  // Una o dos texturas chicas (128 × 128) que se suben al usarse por primera vez no se notan;
  // un sombreador o un hechicero sí.
  const midFight = lineOf(detail, 'En plena pelea:');
  const programs = number(midFight, /(\d+) sombreadores/) ?? 0;
  const textures = number(midFight, /(\d+) texturas/) ?? 0;
  const models = number(midFight, /(\d+) hechiceros/) ?? 0;
  if (programs > 0 || models > 0 || textures >= MID_FIGHT_TEXTURES) {
    alerts.push(`en plena pelea: ${midFight}`);
  }

  const slow = number(lineOf(detail, 'Lento (menos de 50 fps):'), /^(\d+)%/);
  if (long && slow !== null && slow >= SLOW_SHARE) alerts.push(`lento el ${slow}% del tiempo`);
  if (lineOf(detail, 'Primer minuto').includes('se fue frenando')) {
    alerts.push('se fue frenando (¿celular caliente?)');
  }
  const resolution = lineOf(detail, 'Resolución:');
  if (resolution.startsWith('partió en')) {
    const changes = (resolution.match(/ en \d+:\d+/g) ?? []).length;
    const more = resolution.includes('…') ? '+' : '';
    if (changes >= RESOLUTION_CHANGES) alerts.push(`la nitidez cambió ${changes}${more} veces`);
  }
  if (lineOf(detail, 'Sonido:').startsWith('se cortó')) alerts.push('se cortó el sonido');

  // La red (solo en partidas en red).
  const fast = lineOf(detail, 'Canal rápido:');
  const server = lineOf(detail, 'Servidor de salas:');
  if (fast.startsWith('no abrió') && server.startsWith('Santiago')) {
    alerts.push(`canal rápido ${fast}`);
  }
  const empties = number(lineOf(detail, 'Colchón'), /vaciado (\d+) veces/);
  if (empties !== null && empties >= BUFFER_EMPTIES) {
    alerts.push(`el colchón de red se vació ${empties} veces`);
  }
  const silence = number(lineOf(detail, 'Silencios de más de 100 ms:'), /el más largo (\d+) ms/);
  if (silence !== null && silence >= LONG_SILENCE_MS) {
    alerts.push(`un silencio de red de ${(silence / 1000).toFixed(1)} s`);
  }
  return alerts;
}

/** Lo que se salió de lo normal en el informe de la Sala (vacío si nada). */
export function serverAlerts(message) {
  return String(message ?? '').startsWith('Sala: reloj atrasado') ? [message.slice(6)] : [];
}

/**
 * Todas las alertas de una lista de informes (`kind` 'rendimiento' o 'servidor', con `at`,
 * `room`, `device`, `message` y `detail`), de la más nueva a la más vieja.
 */
export function fluencyAlerts(reports) {
  return reports
    .map((r) => ({
      at: r.at,
      room: r.room ?? '',
      device: r.device ?? '',
      alerts: r.kind === 'servidor' ? serverAlerts(r.message) : matchAlerts(r.detail),
    }))
    .filter((r) => r.alerts.length > 0)
    .sort((a, b) => String(b.at).localeCompare(String(a.at)));
}
