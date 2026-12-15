import type { StatusId } from '@crisol/core';

/**
 * Las señales de estado: un dibujo que se entiende sin leer (estrellas si está aturdido, "Z" si
 * duerme, gotas si está empapado). El mismo dibujo va sobre el mago, en el mundo
 * (`render/StatusSigns.ts`), y en la fila de tus estados bajo tu vida (`ui/Hud.ts`). Se dibujan
 * con código; si después llega arte de ChatGPT, basta cambiar `drawSign`.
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

/** Qué señal enciende cada estado (los que no están en la lista no tienen). */
export const SIGN_OF_STATUS: ReadonlyMap<StatusId, SignDef> = new Map(
  STATUS_SIGNS.flatMap((sign) => sign.statuses.map((status) => [status, sign] as const)),
);

/** Las señales que tiene encendidas un mago, en orden de importancia. */
export function activeSigns(statuses: Readonly<Partial<Record<StatusId, unknown>>>): SignDef[] {
  return STATUS_SIGNS.filter((sign) => sign.statuses.some((s) => statuses[s] !== undefined));
}

/** El color principal de cada señal. */
export const SIGN_COLORS: Readonly<Record<SignId, string>> = {
  stunned: '#ffd84a',
  frozen: '#bfe6ff',
  asleep: '#cbd6ff',
  rooted: '#8fd25a',
  silenced: '#c9b2ff',
  blind: '#3a3148',
  slow: '#7fb8ff',
  soaked: '#5fb4ff',
  burning: '#ff8a3a',
  cursed: '#b48cff',
  weak: '#c9a0a0',
  exposed: '#ff4a5a',
  warded: '#9fe8ff',
  empowered: '#ffb347',
  haste: '#e9f6ff',
  regen: '#7dffb0',
};

const OUTLINE = 'rgba(8, 6, 12, 0.85)';

/** Un camino cerrado con borde oscuro, para que se lea sobre cualquier fondo. */
function fillWithOutline(ctx: CanvasRenderingContext2D, color: string, line: number): void {
  ctx.lineJoin = 'round';
  ctx.lineWidth = line;
  ctx.strokeStyle = OUTLINE;
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.fill();
}

function star(ctx: CanvasRenderingContext2D, c: number, outer: number, inner: number): void {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    ctx.lineTo(c + Math.cos(a) * r, c + Math.sin(a) * r);
  }
  ctx.closePath();
}

function chevron(ctx: CanvasRenderingContext2D, s: number, y: number, up: boolean): void {
  const d = up ? -1 : 1;
  ctx.beginPath();
  ctx.moveTo(s * 0.18, y - d * s * 0.12);
  ctx.lineTo(s * 0.5, y + d * s * 0.2);
  ctx.lineTo(s * 0.82, y - d * s * 0.12);
  ctx.lineTo(s * 0.82, y - d * s * 0.32);
  ctx.lineTo(s * 0.5, y);
  ctx.lineTo(s * 0.18, y - d * s * 0.32);
  ctx.closePath();
}

function drop(ctx: CanvasRenderingContext2D, s: number): void {
  ctx.beginPath();
  ctx.moveTo(s * 0.5, s * 0.1);
  ctx.bezierCurveTo(s * 0.62, s * 0.36, s * 0.8, s * 0.5, s * 0.8, s * 0.64);
  ctx.arc(s * 0.5, s * 0.64, s * 0.3, 0, Math.PI);
  ctx.bezierCurveTo(s * 0.2, s * 0.5, s * 0.38, s * 0.36, s * 0.5, s * 0.1);
  ctx.closePath();
}

function flame(ctx: CanvasRenderingContext2D, s: number, scale: number): void {
  const w = s * 0.32 * scale;
  const top = s * (0.5 - 0.42 * scale);
  const base = s * 0.9;
  ctx.beginPath();
  ctx.moveTo(s * 0.5, top);
  ctx.bezierCurveTo(s * 0.5 + w, base - s * 0.35, s * 0.5 + w * 1.1, base, s * 0.5, base);
  ctx.bezierCurveTo(s * 0.5 - w * 1.1, base, s * 0.5 - w, base - s * 0.35, s * 0.5, top);
  ctx.closePath();
}

/** Dibuja la señal en un cuadrado de `s` píxeles (fondo transparente). */
export function drawSign(ctx: CanvasRenderingContext2D, id: SignId, s: number): void {
  const c = s / 2;
  const line = Math.max(2, s * 0.07);
  const color = SIGN_COLORS[id];
  ctx.clearRect(0, 0, s, s);
  switch (id) {
    case 'stunned':
      star(ctx, c, s * 0.44, s * 0.19);
      fillWithOutline(ctx, color, line);
      break;
    case 'frozen':
      // Un copo: tres barras cruzadas.
      ctx.lineCap = 'round';
      for (const pass of [OUTLINE, color]) {
        ctx.strokeStyle = pass;
        ctx.lineWidth = pass === OUTLINE ? line * 2.6 : line * 1.3;
        for (let i = 0; i < 3; i++) {
          const a = (i * Math.PI) / 3;
          ctx.beginPath();
          ctx.moveTo(c - Math.cos(a) * s * 0.38, c - Math.sin(a) * s * 0.38);
          ctx.lineTo(c + Math.cos(a) * s * 0.38, c + Math.sin(a) * s * 0.38);
          ctx.stroke();
        }
      }
      break;
    case 'asleep':
      ctx.beginPath();
      ctx.moveTo(s * 0.2, s * 0.18);
      ctx.lineTo(s * 0.8, s * 0.18);
      ctx.lineTo(s * 0.8, s * 0.32);
      ctx.lineTo(s * 0.42, s * 0.68);
      ctx.lineTo(s * 0.8, s * 0.68);
      ctx.lineTo(s * 0.8, s * 0.82);
      ctx.lineTo(s * 0.2, s * 0.82);
      ctx.lineTo(s * 0.2, s * 0.68);
      ctx.lineTo(s * 0.58, s * 0.32);
      ctx.lineTo(s * 0.2, s * 0.32);
      ctx.closePath();
      fillWithOutline(ctx, color, line);
      break;
    case 'rooted':
      // Una raíz que sale del suelo, curva, con una espina.
      ctx.beginPath();
      ctx.moveTo(s * 0.3, s * 0.95);
      ctx.bezierCurveTo(s * 0.3, s * 0.55, s * 0.62, s * 0.5, s * 0.55, s * 0.08);
      ctx.bezierCurveTo(s * 0.82, s * 0.45, s * 0.6, s * 0.62, s * 0.66, s * 0.95);
      ctx.closePath();
      fillWithOutline(ctx, '#6b4a2a', line);
      ctx.beginPath();
      ctx.moveTo(s * 0.5, s * 0.6);
      ctx.quadraticCurveTo(s * 0.3, s * 0.45, s * 0.18, s * 0.5);
      ctx.quadraticCurveTo(s * 0.32, s * 0.58, s * 0.5, s * 0.7);
      ctx.closePath();
      fillWithOutline(ctx, color, line * 0.7);
      break;
    case 'silenced':
      // Un sello redondo con una barra que lo cruza.
      ctx.beginPath();
      ctx.arc(c, c, s * 0.38, 0, Math.PI * 2);
      fillWithOutline(ctx, '#2a1f3a', line);
      ctx.lineWidth = line * 1.3;
      ctx.strokeStyle = color;
      ctx.stroke();
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(c - s * 0.26, c + s * 0.26);
      ctx.lineTo(c + s * 0.26, c - s * 0.26);
      ctx.stroke();
      // La boca callada: una raya corta.
      ctx.beginPath();
      ctx.moveTo(c - s * 0.12, c + s * 0.02);
      ctx.lineTo(c + s * 0.12, c + s * 0.02);
      ctx.lineWidth = line;
      ctx.stroke();
      break;
    case 'blind': {
      // Una nube oscura de tres bolas, con un ojo cerrado claro.
      ctx.beginPath();
      ctx.arc(s * 0.32, s * 0.56, s * 0.2, 0, Math.PI * 2);
      ctx.arc(s * 0.52, s * 0.42, s * 0.24, 0, Math.PI * 2);
      ctx.arc(s * 0.7, s * 0.58, s * 0.19, 0, Math.PI * 2);
      ctx.lineWidth = line * 1.6;
      ctx.strokeStyle = 'rgba(200, 180, 255, 0.5)';
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(s * 0.52, s * 0.5, s * 0.13, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.lineWidth = line * 0.8;
      ctx.strokeStyle = '#e6dcff';
      ctx.stroke();
      break;
    }
    case 'slow':
      // Un espiral, como un caracol.
      ctx.beginPath();
      for (let i = 0; i <= 60; i++) {
        const t = i / 60;
        const a = t * Math.PI * 4.2;
        const r = s * (0.05 + 0.33 * t);
        ctx.lineTo(c + Math.cos(a) * r, c + Math.sin(a) * r);
      }
      ctx.lineCap = 'round';
      ctx.lineWidth = line * 2.4;
      ctx.strokeStyle = OUTLINE;
      ctx.stroke();
      ctx.lineWidth = line * 1.1;
      ctx.strokeStyle = color;
      ctx.stroke();
      break;
    case 'soaked':
      drop(ctx, s);
      fillWithOutline(ctx, color, line);
      break;
    case 'burning':
      flame(ctx, s, 1);
      fillWithOutline(ctx, color, line);
      flame(ctx, s, 0.55);
      ctx.fillStyle = '#ffe08a';
      ctx.fill();
      break;
    case 'cursed':
      // Una calavera chica.
      ctx.beginPath();
      ctx.arc(c, s * 0.42, s * 0.3, Math.PI * 0.85, Math.PI * 0.15);
      ctx.lineTo(s * 0.66, s * 0.82);
      ctx.lineTo(s * 0.34, s * 0.82);
      ctx.closePath();
      fillWithOutline(ctx, color, line);
      ctx.fillStyle = '#1a1024';
      ctx.beginPath();
      ctx.arc(s * 0.38, s * 0.46, s * 0.08, 0, Math.PI * 2);
      ctx.arc(s * 0.62, s * 0.46, s * 0.08, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'weak':
      chevron(ctx, s, s * 0.55, false);
      fillWithOutline(ctx, color, line);
      break;
    case 'exposed':
      // Una mira: anillo con cuatro marcas.
      ctx.lineCap = 'round';
      for (const pass of [OUTLINE, color]) {
        ctx.strokeStyle = pass;
        ctx.lineWidth = pass === OUTLINE ? line * 2.2 : line;
        ctx.beginPath();
        ctx.arc(c, c, s * 0.3, 0, Math.PI * 2);
        ctx.stroke();
        for (let i = 0; i < 4; i++) {
          const a = (i * Math.PI) / 2;
          ctx.beginPath();
          ctx.moveTo(c + Math.cos(a) * s * 0.18, c + Math.sin(a) * s * 0.18);
          ctx.lineTo(c + Math.cos(a) * s * 0.44, c + Math.sin(a) * s * 0.44);
          ctx.stroke();
        }
      }
      break;
    case 'warded': {
      // Una burbuja: borde claro y un brillo arriba.
      const gradient = ctx.createRadialGradient(c, c, s * 0.3, c, c, s * 0.48);
      gradient.addColorStop(0, 'rgba(159, 232, 255, 0)');
      gradient.addColorStop(0.8, 'rgba(159, 232, 255, 0.35)');
      gradient.addColorStop(1, 'rgba(159, 232, 255, 0)');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, s, s);
      ctx.beginPath();
      ctx.arc(c, c, s * 0.42, Math.PI * 1.15, Math.PI * 1.45);
      ctx.lineWidth = line;
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
      ctx.stroke();
      break;
    }
    case 'empowered':
      chevron(ctx, s, s * 0.48, true);
      fillWithOutline(ctx, color, line);
      break;
    case 'haste':
      // Tres rayas de velocidad.
      ctx.lineCap = 'round';
      for (const pass of [OUTLINE, color]) {
        ctx.strokeStyle = pass;
        ctx.lineWidth = pass === OUTLINE ? line * 2.4 : line * 1.1;
        for (const [y, from] of [
          [0.3, 0.3],
          [0.5, 0.15],
          [0.7, 0.35],
        ] as const) {
          ctx.beginPath();
          ctx.moveTo(s * from, s * y);
          ctx.lineTo(s * 0.85, s * y);
          ctx.stroke();
        }
      }
      break;
    case 'regen':
      // Una cruz de un solo trazo, para que el borde no la corte por dentro.
      ctx.beginPath();
      for (const [x, y] of [
        [0.38, 0.14],
        [0.62, 0.14],
        [0.62, 0.38],
        [0.86, 0.38],
        [0.86, 0.62],
        [0.62, 0.62],
        [0.62, 0.86],
        [0.38, 0.86],
        [0.38, 0.62],
        [0.14, 0.62],
        [0.14, 0.38],
        [0.38, 0.38],
      ] as const) {
        ctx.lineTo(s * x, s * y);
      }
      ctx.closePath();
      fillWithOutline(ctx, color, line);
      break;
  }
}
