/**
 * Los sellos de partida: al final, bajo el nombre de quien más se lució en algo que pide leer la
 * pelea. Los ven todos (Tomás, 16 de diciembre de 2026), para conversar la partida. Cada sello va
 * a quien tuvo la cifra más alta (los empatados lo comparten) y solo si llegó al mínimo: un sello
 * que se regala no vale. No premian el volumen (lanzar más), sino responder y variar.
 */
export type SealId = 'reader' | 'alchemist' | 'weaver' | 'anchor' | 'hunter';

export interface SealData {
  readonly id: SealId;
  readonly name: string;
  /** Qué premia, para el título del sello. */
  readonly hint: string;
  /** Lo mínimo para ganarlo. */
  readonly min: number;
}

export const SEALS: readonly SealData[] = [
  { id: 'reader', name: 'Lector', hint: 'Más tejidos rivales cortados', min: 1 },
  { id: 'alchemist', name: 'Alquimista', hint: 'Más reacciones entre estados', min: 2 },
  { id: 'weaver', name: 'Tejedor', hint: 'Más hechizos distintos', min: 6 },
  { id: 'anchor', name: 'Ancla', hint: 'Más tiempo atando rivales', min: 6 },
  { id: 'hunter', name: 'Cazador', hint: 'Más bestias rematadas', min: 3 },
];
