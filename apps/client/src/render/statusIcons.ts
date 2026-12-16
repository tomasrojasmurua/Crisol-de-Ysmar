import type { StatusId } from '@crisol/core';

/**
 * Las señales de estado: un dibujo que se entiende sin leer (estrellas si está aturdido, "Z" si
 * duerme, gotas si está empapado). El mismo dibujo va sobre el mago, en el mundo
 * (`render/StatusSigns.ts`), y en la fila de tus estados bajo tu vida (`ui/Hud.ts`). Se dibujan
 * con el mismo lenguaje que los glifos de los elementos de los botones (`ui/icons.ts`): trazo de
 * 2,5 en un cuadro de 32, puntas redondas, un solo color. El color es el de la magia que lo causa
 * (la única cosa saturada del juego, ver `docs/estilo` en los archivos del proyecto).
 */
export type SignId =
  | 'stunned'
  | 'frozen'
  | 'asleep'
  | 'rooted'
  | 'silenced'
  | 'blind'
  | 'slow'
  | 'soaked'
  | 'burning'
  | 'cursed'
  | 'weak'
  | 'exposed'
  | 'warded'
  | 'empowered'
  | 'haste'
  | 'regen';

/** Cómo se mueve la señal alrededor del mago. */
export type SignMotion =
  /** Varias piezas que giran a una altura (estrellas, llamas). */
  | 'orbit'
  /** Piezas que suben y se achican al llegar (Z, flechas, cruces). */
  | 'rise'
  /** Piezas que caen (gotas, flechas hacia abajo). */
  | 'fall'
  /** Una sola pieza que flota quieta (sello, calavera, burbuja). */
  | 'float'
  /** Sin señal en el mundo: el mago ya se ve distinto (el bloque de hielo). */
  | 'none';

export interface SignDef {
  readonly id: SignId;
  /** Los estados que la encienden. */
  readonly statuses: readonly StatusId[];
  /** Te perjudica (borde carmesí en tu fila) o te ayuda (borde verde agua). */
  readonly harmful: boolean;
  readonly motion: SignMotion;
  /** Cuántas piezas. */
  readonly count: number;
  /** Altura en metros (en `rise` y `fall`, de dónde parte). */
  readonly height: number;
  /** En `rise` y `fall`, hasta dónde llega. */
  readonly to?: number;
  /** Distancia al centro del mago, en metros. */
  readonly radius: number;
  /** Tamaño de cada pieza, en metros. */
  readonly size: number;
  /** Vueltas (o ciclos) por segundo. */
  readonly speed: number;
  /** En `float`: corrimiento de lado, para que dos señales sobre la cabeza no se pisen. */
  readonly side?: number;
  /** Se ve a través del cuerpo (la mira del Expuesto va en el pecho). */
  readonly overlay?: boolean;
}

/**
 * De la más importante a la menos: si tienes muchos estados a la vez, tu fila muestra primero
 * el control duro, después el daño y al final los refuerzos.
 */
export const STATUS_SIGNS: readonly SignDef[] = [
  {
    id: 'stunned',
    statuses: ['stunned'],
    harmful: true,
    motion: 'orbit',
    count: 3,
    height: 2.35,
    radius: 0.42,
    size: 0.5,
    speed: 0.7,
  },
  {
    id: 'frozen',
    statuses: ['frozen'],
    harmful: true,
    motion: 'none',
    count: 0,
    height: 0,
    radius: 0,
    size: 0,
    speed: 0,
  },
  {
    id: 'asleep',
    statuses: ['asleep'],
    harmful: true,
    motion: 'rise',
    count: 3,
    height: 2.1,
    to: 3.0,
    radius: 0.3,
    size: 0.5,
    speed: 0.5,
  },
  {
    id: 'rooted',
    statuses: ['root', 'deepRooted'],
    harmful: true,
    motion: 'orbit',
    count: 4,
    height: 0.28,
    radius: 0.5,
    size: 0.62,
    speed: 0.08,
  },
  {
    id: 'silenced',
    statuses: ['silenced', 'muted'],
    harmful: true,
    motion: 'float',
    count: 1,
    height: 2.55,
    radius: 0,
    size: 0.6,
    speed: 1,
    side: -0.38,
  },
  {
    id: 'blind',
    statuses: ['blind', 'dazzled'],
    harmful: true,
    motion: 'orbit',
    count: 2,
    height: 1.95,
    radius: 0.28,
    size: 0.7,
    speed: 0.25,
  },
  {
    id: 'slow',
    statuses: ['slow', 'sluggish'],
    harmful: true,
    motion: 'orbit',
    count: 2,
    height: 0.22,
    radius: 0.62,
    size: 0.55,
    speed: 0.15,
  },
  {
    id: 'soaked',
    statuses: ['soaked'],
    harmful: true,
    motion: 'fall',
    count: 3,
    height: 2.5,
    to: 0.9,
    radius: 0.4,
    size: 0.36,
    speed: 0.9,
  },
  {
    id: 'burning',
    statuses: ['burn'],
    harmful: true,
    motion: 'orbit',
    count: 2,
    height: 1.7,
    radius: 0.36,
    size: 0.5,
    speed: 0.12,
  },
  {
    id: 'cursed',
    statuses: ['curse'],
    harmful: true,
    motion: 'float',
    count: 1,
    height: 2.55,
    radius: 0,
    size: 0.6,
    speed: 1,
    side: 0.38,
  },
  {
    id: 'weak',
    statuses: ['weak'],
    harmful: true,
    motion: 'fall',
    count: 2,
    height: 1.7,
    to: 0.9,
    radius: 0.45,
    size: 0.45,
    speed: 0.6,
  },
  {
    id: 'exposed',
    statuses: ['exposed'],
    harmful: true,
    motion: 'float',
    count: 1,
    height: 1.2,
    radius: 0,
    size: 0.9,
    speed: 0.6,
    overlay: true,
  },
  {
    id: 'warded',
    statuses: ['warded'],
    harmful: false,
    motion: 'float',
    count: 1,
    height: 1.1,
    radius: 0,
    size: 2.3,
    speed: 0.8,
  },
  {
    id: 'empowered',
    statuses: ['empowered'],
    harmful: false,
    motion: 'rise',
    count: 3,
    height: 0.4,
    to: 2.4,
    radius: 0.55,
    size: 0.42,
    speed: 0.6,
  },
  {
    id: 'haste',
    statuses: ['haste', 'quickened'],
    harmful: false,
    motion: 'orbit',
    count: 3,
    height: 0.3,
    radius: 0.6,
    size: 0.45,
    speed: 1.2,
  },
  {
    id: 'regen',
    statuses: ['regen'],
    harmful: false,
    motion: 'rise',
    count: 3,
    height: 0.6,
    to: 2.4,
    radius: 0.45,
    size: 0.38,
    speed: 0.45,
  },
];

/** El nombre de cada señal (para lectores de pantalla y para decir qué robó el Sifón). */
export const SIGN_NAMES: Readonly<Record<SignId, string>> = {
  stunned: 'Aturdido',
  frozen: 'Congelado',
  asleep: 'Dormido',
  rooted: 'Enraizado',
  silenced: 'Silenciado',
  blind: 'Ciego',
  slow: 'Lento',
  soaked: 'Empapado',
  burning: 'Quemándose',
  cursed: 'Maldito',
  weak: 'Débil',
  exposed: 'Expuesto',
  warded: 'Protegido',
  empowered: 'Fortalecido',
  haste: 'Rápido',
  regen: 'Regenerando',
};

/** Qué señal enciende cada estado (los que no están en la lista no tienen). */
export const SIGN_OF_STATUS: ReadonlyMap<StatusId, SignDef> = new Map(
  STATUS_SIGNS.flatMap((sign) => sign.statuses.map((status) => [status, sign] as const)),
);

/** Las señales que tiene encendidas un mago, en orden de importancia. */
export function activeSigns(statuses: Readonly<Partial<Record<StatusId, unknown>>>): SignDef[] {
  return STATUS_SIGNS.filter((sign) => sign.statuses.some((s) => statuses[s] !== undefined));
}

/**
 * El color de cada señal: el de la magia que la causa, aclarado para que el trazo fino se lea de
 * lejos. El aturdido va en oro viejo (el de los remates), como las estrellas de un golpe.
 */
export const SIGN_COLORS: Readonly<Record<SignId, string>> = {
  stunned: '#f3dfb0',
  frozen: '#bfe6ff',
  asleep: '#c9a6ff',
  rooted: '#7fe08a',
  silenced: '#c9a6ff',
  blind: '#c9a6ff',
  slow: '#8fc4ff',
  soaked: '#8fc4ff',
  burning: '#ff8a4a',
  cursed: '#c9a6ff',
  weak: '#c9a6ff',
  exposed: '#ff8a4a',
  warded: '#8fd3ff',
  empowered: '#ff9a5a',
  haste: '#8fd3ff',
  regen: '#7fe08a',
};

/** Una espiral de trazo, como un caracol. */
function spiral(): string {
  const points: string[] = [];
  for (let i = 0; i <= 40; i++) {
    const t = i / 40;
    const a = t * Math.PI * 4;
    const r = 1.5 + 10.5 * t;
    points.push(`${(16 + Math.cos(a) * r).toFixed(1)} ${(16 + Math.sin(a) * r).toFixed(1)}`);
  }
  return `M${points.join('L')}`;
}

/**
 * Los glifos, en el cuadro de 32 de los glifos de los elementos. Cada uno se traza con 2,5 de
 * ancho y puntas redondas.
 */
export const SIGN_GLYPHS: Readonly<Record<SignId, string>> = {
  stunned:
    'M16 4L18.6 13.4L28 16L18.6 18.6L16 28L13.4 18.6L4 16L13.4 13.4Z M25 4.5L25.8 6.2L27.5 7L25.8 7.8L25 9.5L24.2 7.8L22.5 7L24.2 6.2Z',
  frozen:
    'M16 4V28 M5.6 10L26.4 22 M5.6 22L26.4 10 M12.5 6L16 9L19.5 6 M12.5 26L16 23L19.5 26 M5 14.5L9 12.5L8 8.5 M27 17.5L23 19.5L24 23.5',
  asleep: 'M7 11H19L7 25H19 M21 4H28L21 12H28',
  rooted:
    'M16 4V18 M16 18C15.5 22.5 11.5 24.5 8 28 M16 18V28 M16 18C16.5 22.5 20.5 24.5 24 28 M16 11C12 11 9.5 8.5 9 5 M16 14C20 14 22.5 11.5 23 8',
  silenced: 'M16 4.5A11.5 11.5 0 1 1 15.99 4.5Z M7.9 24.1L24.1 7.9 M11.5 17.5H15',
  blind:
    'M4 16C8 10.5 12 8.5 16 8.5C20 8.5 24 10.5 28 16C24 21.5 20 23.5 16 23.5C12 23.5 8 21.5 4 16Z M6 27L26 5',
  slow: spiral(),
  soaked: 'M16 4C20 11 24 15 24 20A8 8 0 0 1 8 20C8 15 12 11 16 4Z M12 20A4 4 0 0 0 16 24',
  burning:
    'M18 3.5C20 8 17 11 18 15C20 18 22 16 23 13C28 19 27 25 22 28C19 29 13 29 10 27C4 23 5 17 9 13C9 17 12 19 14 20C12 14 17 11 18 3.5Z M15 24.5C13.2 22.8 14.6 20.8 17 19.5C17 22 19.8 23 18.5 24.5',
  cursed:
    'M16 4.5C10 4.5 6.5 8.5 6.5 13.5C6.5 17.5 8.5 19.5 11 20.5V26.5H21V20.5C23.5 19.5 25.5 17.5 25.5 13.5C25.5 8.5 22 4.5 16 4.5Z M11.5 13.5H13 M19 13.5H20.5 M14.5 26.5V23 M17.5 26.5V23',
  weak: 'M16 4V12 M16 16V27 M9 20L16 27L23 20 M12 13L20 15',
  exposed: 'M16 7A9 9 0 1 1 15.99 7Z M16 3V11 M16 21V29 M3 16H11 M21 16H29',
  warded: 'M16 4L26 8V15C26 21 21.5 25.5 16 28C10.5 25.5 6 21 6 15V8Z M16 9V22',
  empowered: 'M8 16L16 8L24 16 M8 25L16 17L24 25',
  haste: 'M4 10H16 M8 16H20 M4 22H16 M20 7L28 16L20 25',
  regen: 'M16 6V26 M6 16H26 M21 6C21 9 23 11 26 11',
};

/**
 * Dibuja la señal en un cuadrado de `s` píxeles (fondo transparente).
 * - `world`: sobre el mago, con un halo de su color, como brilla la magia en la arena. El trazo
 *   es más grueso, porque se ve chico y de lejos. El escudo, además, es una burbuja.
 * - `hud`: en tu fila, trazo limpio sobre el vidrio ahumado de la casilla (el CSS pone el borde
 *   de bronce).
 */
export function drawSign(
  ctx: CanvasRenderingContext2D,
  id: SignId,
  s: number,
  mode: 'world' | 'hud' = 'hud',
): void {
  ctx.clearRect(0, 0, s, s);
  const color = SIGN_COLORS[id];
  const world = mode === 'world';
  if (world && id === 'warded') {
    // Una burbuja que envuelve al mago: borde de luz y un brillo arriba.
    const c = s / 2;
    const gradient = ctx.createRadialGradient(c, c, s * 0.3, c, c, s * 0.48);
    gradient.addColorStop(0, 'rgba(143, 211, 255, 0)');
    gradient.addColorStop(0.8, 'rgba(143, 211, 255, 0.35)');
    gradient.addColorStop(1, 'rgba(143, 211, 255, 0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, s, s);
    ctx.beginPath();
    ctx.arc(c, c, s * 0.42, Math.PI * 1.15, Math.PI * 1.45);
    ctx.lineWidth = s * 0.03;
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.stroke();
    return;
  }
  // El glifo se dibuja en 32 y se escala, dejando margen para el halo.
  const pad = world ? s * 0.12 : s * 0.04;
  const scale = (s - pad * 2) / 32;
  const path = new Path2D(SIGN_GLYPHS[id]);
  ctx.save();
  ctx.translate(pad, pad);
  ctx.scale(scale, scale);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (world) {
    // Primero una sombra suave (que se lea sobre la piedra clara), después el halo y el trazo.
    ctx.strokeStyle = 'rgba(10, 9, 14, 0.55)';
    ctx.lineWidth = 6;
    ctx.stroke(path);
    ctx.shadowColor = color;
    ctx.shadowBlur = s * 0.12;
    ctx.strokeStyle = color;
    ctx.lineWidth = 3.4;
    ctx.stroke(path);
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 1.2;
    ctx.stroke(path);
  } else {
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.stroke(path);
  }
  ctx.restore();
}
