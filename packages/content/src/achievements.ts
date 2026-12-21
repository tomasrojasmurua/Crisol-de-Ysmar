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
  /** Cómo se avanza, para la ficha que abre al tocar el logro en el Perfil. */
  readonly howTo: string;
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
    howTo:
      'Cada hechizo que lanzas por primera vez queda en tu Grimorio. Prueba tejidos nuevos combinando los cinco elementos: Diamante es tener el libro completo.',
    steps: [5, 15, 25, 50, 90, 130, 155],
  },
  {
    id: 'great',
    group: 'explore',
    name: 'Grandes hechizos',
    hint: 'Grandes hechizos descubiertos',
    counter: 'greatSpells',
    howTo:
      'Los Grandes hechizos son los tejidos de tres elementos. Cuenta cada uno que lanzas por primera vez: Diamante es tenerlos todos.',
    steps: [1, 5, 20, 40, 70, 100, 125],
  },
  {
    id: 'combos',
    group: 'explore',
    name: 'Combos',
    hint: 'Combos descubiertos',
    counter: 'combos',
    howTo:
      'Un combo es una seguidilla de hechizos que se potencian. Cuenta cada uno que descubres en partida; los ves en la pestaña Combos del Grimorio.',
    steps: [1, 5, 10, 25, 45, 70, 90],
  },
  {
    id: 'alchemist',
    group: 'master',
    name: 'Alquimista',
    hint: 'Reacciones entre estados',
    counter: 'reactions',
    howTo:
      'Golpea a un rival que ya tiene un estado con un hechizo de otro elemento: Tormenta sobre Empapado, Brasa sobre Enraizado, Marea sobre Quemándose… Cada reacción que provocas suma una.',
    steps: [5, 15, 30, 80, 200, 450, 1000],
  },
  {
    id: 'chainer',
    group: 'master',
    name: 'Encadenador',
    hint: 'Combos acertados en partida',
    counter: 'chains',
    howTo:
      'Cuenta cada combo que aciertas en una partida, aunque ya lo conozcas. Arma en tu tríada los hechizos que se encadenan y lánzalos seguidos.',
    steps: [3, 10, 30, 75, 150, 300, 600],
  },
  {
    id: 'reader',
    group: 'master',
    name: 'Lector',
    hint: 'Choques ganados y tejidos cortados',
    counter: 'reads',
    howTo:
      'Suma cuando desarmas un proyectil rival con un hechizo de elemento opuesto (un choque de tejidos) y cuando cortas con un control a un rival que estaba tejiendo.',
    steps: [1, 5, 15, 40, 100, 200, 400],
  },
  {
    id: 'anchor',
    group: 'master',
    name: 'Ancla',
    hint: 'Minutos atando rivales',
    counter: 'controlMinutes',
    howTo:
      'Cuenta el tiempo que tus rivales pasan atados por tus hechizos: aturdidos, congelados, enraizados, ralentizados o cegados. Cada minuto sumado sube uno.',
    steps: [1, 5, 15, 40, 90, 180, 360],
  },
  {
    id: 'paths',
    group: 'style',
    name: 'Muchos caminos',
    hint: 'Hechizos distintos en partidas ganadas',
    counter: 'wonVariety',
    howTo:
      'Cuenta los hechizos distintos que lanzaste en partidas que ganaste. Gana usando hechizos que todavía no te dieron una victoria.',
    steps: [5, 15, 30, 50, 80, 110, 140],
  },
  ...MASTERY.map(
    ({ element, name }): Achievement => ({
      id: `mastery-${element}`,
      group: 'style',
      name,
      hint: `Victorias con ${name} como tu elemento más tejido`,
      counter: `mastery.${element}`,
      howTo: `Gana partidas en las que ${name} sea el elemento que más tejiste. Cuenta el elemento de tus hechizos lanzados, no el de tu linaje.`,
      steps: [1, 3, 8, 20, 40, 75, 150],
    }),
  ),
  {
    id: 'wins',
    group: 'win',
    name: 'Victorias',
    hint: 'Partidas ganadas',
    counter: 'wins',
    howTo:
      'Cada partida que ganas suma una. Las victorias contra la IA Iniciado o Aprendiz solo te llevan hasta Bronce: para seguir, gana a rivales más fuertes.',
    steps: [1, 5, 15, 40, 100, 250, 500],
  },
  {
    id: 'streak',
    group: 'win',
    name: 'Racha',
    hint: 'Tu mejor racha de victorias',
    counter: 'streak',
    howTo:
      'Cuenta tu mejor racha de victorias seguidas. Una derrota la corta, pero tu mejor racha queda guardada.',
    steps: [2, 3, 4, 5, 7, 10, 15],
  },
  {
    id: 'ladder',
    group: 'win',
    name: 'Escalera',
    hint: 'Gánale a cada nivel de la IA',
    counter: 'ladder',
    howTo:
      'Sube un escalón cada vez que vences por primera vez a un nivel más alto de la IA. Los dos últimos piden 10 victorias contra el Maestro y 3 seguidas.',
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
    howTo:
      'Cada partida en red, ganes o pierdas, suma una. Crea una sala y comparte el código con tus amigos.',
    steps: [1, 5, 10, 30, 80, 200, 500],
  },
  {
    id: 'support',
    group: 'company',
    name: 'Sostén',
    hint: 'Aliados que levantaste',
    counter: 'revives',
    howTo:
      'En partidas por equipos, quédate junto a un aliado caído hasta levantarlo. Cada aliado que pones de pie suma uno.',
    steps: [1, 5, 15, 40, 100, 200, 400],
  },
  {
    id: 'hunter',
    group: 'company',
    name: 'Cazador',
    hint: 'Bestias rematadas',
    counter: 'beasts',
    howTo:
      'Cuenta cada bestia de la jungla que rematas tú (o tus invocaciones). Las bestias están en los campamentos de los mapas con jungla.',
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
