import type { ElementId } from '@crisol/core';

/**
 * Los logros con niveles: cada uno sube de Madera a Diamante a medida que juegas. Premian la
 * decisión y no el volumen: explorar el libro, dominar lo que pide leer la pelea, ganar de
 * muchas maneras y jugar con otros. Los números son de balance y viven aquí.
 *
 * Decisiones de Tomás (16 de diciembre de 2026):
 * - El segundo nivel es Hierro (el acero sonaba más valioso que el bronce).
 * - Las victorias contra la IA Iniciado y Aprendiz suben "Victorias" solo hasta Bronce.
 * - Oro, Platino y Diamante son los que abren aspectos del Vestidor (ver `ACHIEVEMENT_ASPECTS`).
 */

export type TierId = 'wood' | 'iron' | 'bronze' | 'silver' | 'gold' | 'platinum' | 'diamond';

export interface TierData {
  readonly id: TierId;
  readonly name: string;
  /** El metal de la insignia. */
  readonly color: string;
}

export const TIERS: readonly TierData[] = [
  { id: 'wood', name: 'Madera', color: '#a8754a' },
  { id: 'iron', name: 'Hierro', color: '#9aa3ab' },
  { id: 'bronze', name: 'Bronce', color: '#c8834a' },
  { id: 'silver', name: 'Plata', color: '#d9dfe6' },
  { id: 'gold', name: 'Oro', color: '#f3cf6a' },
  { id: 'platinum', name: 'Platino', color: '#a9eadf' },
  { id: 'diamond', name: 'Diamante', color: '#bfe9ff' },
];

/** Los niveles que abren aspectos del Vestidor. */
export const ASPECT_TIERS: readonly TierId[] = ['gold', 'platinum', 'diamond'];

/** Hasta qué nivel suben "Victorias" las partidas ganadas a la IA Iniciado o Aprendiz. */
export const EASY_WINS_TIER: TierId = 'bronze';

export type AchievementGroup = 'explore' | 'master' | 'style' | 'win' | 'company';

export const ACHIEVEMENT_GROUPS: readonly {
  readonly id: AchievementGroup;
  readonly name: string;
}[] = [
  { id: 'explore', name: 'Explorar' },
  { id: 'master', name: 'Dominar' },
  { id: 'style', name: 'Estilo y maestría' },
  { id: 'win', name: 'Ganar' },
  { id: 'company', name: 'Compañía' },
];

/** Qué se cuenta para cada logro (el cliente lo arma con el historial y el Grimorio). */
export type AchievementCounter =
  | 'spells'
  | 'greatSpells'
  | 'combos'
  | 'reactions'
  | 'chains'
  | 'reads'
  | 'controlMinutes'
  | 'wonVariety'
  | `mastery.${ElementId}`
  | 'wins'
  | 'streak'
  | 'ladder'
  | 'online'
  | 'revives'
  | 'beasts';

export interface Achievement {
  readonly id: string;
  readonly group: AchievementGroup;
  readonly name: string;
  /** Qué cuenta, en pocas palabras. */
  readonly hint: string;
  readonly counter: AchievementCounter;
  /** Lo que pide cada nivel, de Madera a Diamante (siete cifras que suben). */
  readonly steps: readonly number[];
  /** Si el nivel no se dice con un número: lo que pide cada uno, en palabras ("Oro: …"). */
  readonly labels?: readonly string[];
}

/** Los cinco elementos, en el orden del juego, para la maestría de cada uno. */
const MASTERY: readonly { readonly element: ElementId; readonly name: string }[] = [
  { element: 'brasa', name: 'Brasa' },
  { element: 'tormenta', name: 'Tormenta' },
  { element: 'marea', name: 'Marea' },
  { element: 'raiz', name: 'Raíz' },
  { element: 'umbra', name: 'Umbra' },
];

export const ACHIEVEMENTS: readonly Achievement[] = [
  {
    id: 'grimoire',
    group: 'explore',
    name: 'Grimorio',
    hint: 'Hechizos descubiertos',
    counter: 'spells',
    steps: [5, 15, 25, 50, 90, 130, 155],
  },
  {
    id: 'great',
    group: 'explore',
    name: 'Grandes hechizos',
    hint: 'Grandes hechizos descubiertos',
    counter: 'greatSpells',
    steps: [1, 5, 20, 40, 70, 100, 125],
  },
  {
    id: 'combos',
    group: 'explore',
    name: 'Combos',
    hint: 'Combos descubiertos',
    counter: 'combos',
    steps: [1, 5, 10, 25, 45, 70, 90],
  },
  {
    id: 'alchemist',
    group: 'master',
    name: 'Alquimista',
    hint: 'Reacciones entre estados',
    counter: 'reactions',
    steps: [5, 15, 30, 80, 200, 450, 1000],
  },
  {
    id: 'chainer',
    group: 'master',
    name: 'Encadenador',
    hint: 'Combos acertados en partida',
    counter: 'chains',
    steps: [3, 10, 30, 75, 150, 300, 600],
  },
  {
    id: 'reader',
    group: 'master',
    name: 'Lector',
    hint: 'Choques ganados y tejidos cortados',
    counter: 'reads',
    steps: [1, 5, 15, 40, 100, 200, 400],
  },
  {
    id: 'anchor',
    group: 'master',
    name: 'Ancla',
    hint: 'Minutos atando rivales',
    counter: 'controlMinutes',
    steps: [1, 5, 15, 40, 90, 180, 360],
  },
  {
    id: 'paths',
    group: 'style',
    name: 'Muchos caminos',
    hint: 'Hechizos distintos en partidas ganadas',
    counter: 'wonVariety',
    steps: [5, 15, 30, 50, 80, 110, 140],
  },
  ...MASTERY.map(
    ({ element, name }): Achievement => ({
      id: `mastery-${element}`,
      group: 'style',
      name,
      hint: `Victorias con ${name} como tu elemento más tejido`,
      counter: `mastery.${element}`,
      steps: [1, 3, 8, 20, 40, 75, 150],
    }),
  ),
  {
    id: 'wins',
    group: 'win',
    name: 'Victorias',
    hint: 'Partidas ganadas',
    counter: 'wins',
    steps: [1, 5, 15, 40, 100, 250, 500],
  },
  {
    id: 'streak',
    group: 'win',
    name: 'Racha',
    hint: 'Tu mejor racha de victorias',
    counter: 'streak',
    steps: [2, 3, 4, 5, 7, 10, 15],
  },
  {
    id: 'ladder',
    group: 'win',
    name: 'Escalera',
    hint: 'Gánale a cada nivel de la IA',
    counter: 'ladder',
    steps: [1, 2, 3, 4, 5, 6, 7],
    labels: [
      'vence a la IA Iniciado',
      'vence a la IA Aprendiz',
      'vence a la IA Adepto',
      'vence a la IA Duelista',
      'vence a la IA Maestro',
      '10 victorias al Maestro',
      '3 seguidas al Maestro',
    ],
  },
  {
    id: 'online',
    group: 'company',
    name: 'En red',
    hint: 'Partidas en red',
    counter: 'online',
    steps: [1, 5, 10, 30, 80, 200, 500],
  },
  {
    id: 'support',
    group: 'company',
    name: 'Sostén',
    hint: 'Aliados que levantaste',
    counter: 'revives',
    steps: [1, 5, 15, 40, 100, 200, 400],
  },
  {
    id: 'hunter',
    group: 'company',
    name: 'Cazador',
    hint: 'Bestias rematadas',
    counter: 'beasts',
    steps: [5, 20, 50, 120, 250, 500, 1000],
  },
];

/**
 * Los aspectos del Vestidor que abre un logro al llegar a Oro, Platino o Diamante. Vacío por
 * ahora: Tomás los agrega cuando estén hechos (`{ achievement: 'alchemist', tier: 'gold',
 * aspect: '<id del aspecto>' }`).
 */
export const ACHIEVEMENT_ASPECTS: readonly {
  readonly achievement: string;
  readonly tier: TierId;
  readonly aspect: string;
}[] = [];
